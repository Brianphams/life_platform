import { randomBytes } from "node:crypto";
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Patch,
  Post,
  Query,
  Req,
  Res,
  ForbiddenException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { actor, bearerToken } from "./access.js";
import { Identity, email, type Session } from "./identity.js";
import { extractClientIp, isAllowedOrigin } from "./security.js";
import { resolveMailConfig } from "./mailer.js";
import { issueEmailOtp, verifyAndConsumeEmailOtp, type OtpPurpose } from "./otp.js";
import {
  buildGoogleAuthorizeUrl,
  createPkcePair,
  decodeOAuthTxCookie,
  encodeOAuthTxCookie,
  exchangeGoogleCodeForProfile,
  resolveGoogleOAuthConfig,
  sanitizePostLoginRedirect,
} from "./google-oauth.js";

type Request = {
  headers: Record<string, string | string[] | undefined>;
  socket: { remoteAddress?: string };
};
type Response = {
  cookie(name: string, value: string, options: Row): void;
  redirect(statusOrUrl: number | string, url?: string): void;
};
export function cookies(request: Request): Record<string, string> {
  const source = request.headers.cookie;
  if (typeof source !== "string") return {};
  return Object.fromEntries(
    source.split(";").map((part) => {
      const index = part.indexOf("=");
      return [part.slice(0, index).trim(), part.slice(index + 1)];
    }),
  );
}

@Controller("api/v1/auth")
export class IdentityController {
  constructor(@Inject(Database) private readonly db: Database) {}
  private service() {
    if ((process.env.AUTH_SECRET || "").length < 32)
      throw new ServiceUnavailableException(
        "Dịch vụ tài khoản chưa được cấu hình.",
      );
    return new Identity(this.db, process.env.AUTH_SECRET!);
  }
  private origin() {
    return new URL(process.env.APP_URL || "http://localhost:3000").origin;
  }
  private cookie(
    response: Response,
    name: string,
    value: string,
    maxAge: number,
    httpOnly = true,
  ) {
    response.cookie(name, value, {
      httpOnly,
      secure: this.origin().startsWith("https:"),
      sameSite: "lax",
      path: "/",
      maxAge,
    });
  }
  private isNativeMobileClient(
    request: Request,
    allowMobileClient = false,
  ): boolean {
    if (!allowMobileClient) return false;
    if (request.headers["x-client-platform"] !== "mobile") return false;
    // Browsers always attach Origin on cross-site/same-site POSTs or hold session cookies;
    // never allow browser requests to bypass CSRF or read raw tokens from JSON.
    const hasOrigin =
      typeof request.headers.origin === "string" &&
      request.headers.origin.trim().length > 0;
    const reqCookies = cookies(request);
    const hasBrowserCookies = Boolean(
      reqCookies.csrf_token || reqCookies.access_token || reqCookies.refresh_token,
    );
    return !hasOrigin && !hasBrowserCookies;
  }
  private async mutation(request: Request, allowMobileClient = false) {
    const isMobileHeader = this.isNativeMobileClient(request, allowMobileClient);
    const clientIp = extractClientIp(request);
    if (!isMobileHeader) {
      if (!isAllowedOrigin(request.headers.origin))
        throw new ForbiddenException("Nguồn yêu cầu không hợp lệ.");
      const service = this.service();
      service.checkCsrf(
        cookies(request).csrf_token || "",
        typeof request.headers["x-csrf-token"] === "string"
          ? request.headers["x-csrf-token"]
          : "",
      );
      await service.limit("auth-peer:" + clientIp, 300);
      return service;
    }
    const service = this.service();
    await service.limit("auth-mobile-peer:" + clientIp, 120);
    return service;
  }
  private session(response: Response, value: Session, includeTokens = false) {
    this.cookie(response, "access_token", value.access, 3600000);
    this.cookie(response, "refresh_token", value.refresh, 30 * 86400000);
    if (includeTokens) {
      return {
        user: value.user,
        expiresIn: 3600,
        accessToken: value.access,
        refreshToken: value.refresh,
      };
    }
    return { user: value.user, expiresIn: 3600 };
  }
  @Get("csrf") csrf(@Res({ passthrough: true }) response: Response) {
    const token = this.service().csrf();
    this.cookie(response, "csrf_token", token, 3600000, false);
    return { csrfToken: token };
  }
  @Get("providers") async providers() {
    const [googleCfg, mailCfg] = await Promise.all([
      resolveGoogleOAuthConfig(this.db),
      resolveMailConfig(this.db),
    ]);
    return {
      google: googleCfg.configured,
      emailOtp: mailCfg.provider !== "none",
      mailProvider: mailCfg.provider,
    };
  }
  @Post("otp/request") async requestOtp(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const service = await this.mutation(request, true);
    const rawPurpose = String(input.purpose || "REGISTER_VERIFY").trim().toUpperCase();
    if (!["REGISTER_VERIFY", "LOGIN_OTP", "RESET_PASSWORD"].includes(rawPurpose)) {
      throw new BadRequestException("Mục đích OTP không hợp lệ.");
    }
    const purpose = rawPurpose as OtpPurpose;
    const token = bearerToken(request) || cookies(request).access_token || "";
    let targetEmail = "";
    let userId: string | null = null;

    if (purpose === "REGISTER_VERIFY" && token && !input.email) {
      const current = await service.current(token);
      targetEmail = email(current.email);
      userId = String(current.id);
    } else {
      targetEmail = email(input.email);
      const user = await this.db.one(
        "SELECT id, deleted_at AS deletedAt, suspended_at AS suspendedAt FROM users WHERE email=? LIMIT 1",
        [targetEmail],
      );
      if (purpose === "LOGIN_OTP") {
        if (!user || user.deletedAt || user.suspendedAt) {
          throw new BadRequestException("Email này chưa đăng ký tài khoản trên HMB Life.");
        }
        userId = String(user.id);
      } else if (purpose === "REGISTER_VERIFY") {
        if (!user || user.deletedAt) {
          throw new BadRequestException("Không tìm thấy tài khoản gắn với email này.");
        }
        userId = String(user.id);
      } else if (purpose === "RESET_PASSWORD") {
        if (!user || user.deletedAt) {
          // Do not reveal account existence on forgot-password
          return {
            ok: true,
            maskedEmail: targetEmail.replace(/(^..).*(@.*$)/, "$1***$2"),
            expiresInSeconds: 600,
            resendAfterSeconds: 45,
            message: "Nếu tài khoản tồn tại, mã OTP 6 số đã được gửi tới email của bạn.",
          };
        }
        userId = String(user.id);
      }
    }

    const res = await issueEmailOtp(this.db, {
      email: targetEmail,
      purpose,
      userId,
      ipAddress: extractClientIp(request),
    });
    return {
      ...res,
      message: `Đã gửi mã OTP 6 số tới ${res.maskedEmail}. Vui lòng kiểm tra hộp thư đến hoặc thư mục Spam.`,
    };
  }
  @Post("otp/verify") async verifyOtp(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() input: Row,
  ) {
    const isMobile = this.isNativeMobileClient(request, true);
    const service = await this.mutation(request, true);
    const rawPurpose = String(input.purpose || "REGISTER_VERIFY").trim().toUpperCase();
    if (!["REGISTER_VERIFY", "LOGIN_OTP", "RESET_PASSWORD"].includes(rawPurpose)) {
      throw new BadRequestException("Mục đích OTP không hợp lệ.");
    }
    const purpose = rawPurpose as OtpPurpose;
    const token = bearerToken(request) || cookies(request).access_token || "";
    let targetEmail = "";
    if (purpose === "REGISTER_VERIFY" && token && !input.email) {
      targetEmail = email((await service.current(token)).email);
    } else {
      targetEmail = email(input.email);
    }

    const verified = await verifyAndConsumeEmailOtp(this.db, {
      email: targetEmail,
      purpose,
      code: input.code ?? input.otp,
    });

    if (purpose === "REGISTER_VERIFY") {
      return service.markEmailVerified(verified.email);
    }
    if (purpose === "LOGIN_OTP") {
      return this.session(
        response,
        await service.loginByVerifiedEmail(verified.email),
        isMobile,
      );
    }
    await service.resetPasswordByVerifiedEmail(verified.email, input.password);
    for (const name of ["access_token", "refresh_token"]) {
      this.cookie(response, name, "", 0);
    }
    return { ok: true, message: "Đã đặt lại mật khẩu thành công. Bạn có thể đăng nhập ngay." };
  }
  @Get("google/start") async googleStart(
    @Query("next") nextPath = "/feed",
    @Res() response: Response,
  ) {
    const cfg = await resolveGoogleOAuthConfig(this.db);
    if (!cfg.configured) {
      response.redirect(302, "/auth/sign-in?oauthError=google_not_configured");
      return;
    }
    const state = randomBytes(24).toString("base64url");
    const nonce = randomBytes(24).toString("base64url");
    const { verifier, challenge } = createPkcePair();
    const safeNext = sanitizePostLoginRedirect(nextPath);
    const txCookie = encodeOAuthTxCookie({
      state,
      nonce,
      verifier,
      next: safeNext,
      exp: Date.now() + 10 * 60_000,
    });
    this.cookie(response, "oauth_tx", txCookie, 10 * 60_000, true);
    const authorizeUrl = buildGoogleAuthorizeUrl({
      clientId: cfg.clientId,
      callbackUrl: cfg.callbackUrl,
      state,
      nonce,
      codeChallenge: challenge,
    });
    response.redirect(302, authorizeUrl);
  }
  @Get("google/callback") async googleCallback(
    @Req() request: Request,
    @Query("code") code = "",
    @Query("state") state = "",
    @Query("error") oauthError = "",
    @Res() response: Response,
  ) {
    // Always clear one-time OAuth transaction cookie immediately
    const rawTx = cookies(request).oauth_tx;
    this.cookie(response, "oauth_tx", "", 0, true);

    if (oauthError) {
      response.redirect(302, "/auth/sign-in?oauthError=google_cancelled");
      return;
    }
    const tx = decodeOAuthTxCookie(rawTx);
    if (!tx || !code || !state || tx.state !== state) {
      response.redirect(302, "/auth/sign-in?oauthError=google_state_invalid");
      return;
    }
    const cfg = await resolveGoogleOAuthConfig(this.db);
    if (!cfg.configured) {
      response.redirect(302, "/auth/sign-in?oauthError=google_not_configured");
      return;
    }
    try {
      const profile = await exchangeGoogleCodeForProfile({
        code,
        codeVerifier: tx.verifier,
        expectedNonce: tx.nonce,
        config: cfg,
      });
      const session = await this.service().loginWithGoogle(profile);
      this.session(response, session, false);
      response.redirect(302, tx.next || "/feed");
    } catch (err) {
      console.error(
        `[OAUTH_GOOGLE_ERROR] ${err instanceof Error ? err.message.slice(0, 140) : "unknown"}`,
      );
      response.redirect(302, "/auth/sign-in?oauthError=google_failed");
    }
  }
  @Get("handle-check") async handleCheck(
    @Query("handle") handle = "",
    @Query("fullName") fullName = "",
    @Query("email") emailHint = "",
    @Req() request: Request,
  ) {
    const token = bearerToken(request) || cookies(request).access_token || "";
    let currentUserId: string | undefined;
    if (token) {
      try {
        currentUserId = (await this.service().current(token)).id;
      } catch {
        currentUserId = undefined;
      }
    }
    return this.service().checkHandleAvailability(
      handle,
      fullName,
      emailHint,
      currentUserId,
    );
  }
  @Patch("handle") async updateHandle(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    return this.service().updateHandle(user.id, input.username ?? input.handle);
  }
  @Post("devices") async registerDevice(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const user = await actor(this.db, request, true);
    const platform = String(input.platform || "ANDROID").toUpperCase();
    const pushToken = String(input.pushToken || "").trim();
    if (!["IOS", "ANDROID", "WEB"].includes(platform) || pushToken.length < 12 || pushToken.length > 512) {
      throw new BadRequestException("Thông tin thiết bị không hợp lệ.");
    }
    const deviceName =
      typeof input.deviceName === "string" ? input.deviceName.slice(0, 120) : null;
    const existing = await this.db.one(
      "SELECT id FROM user_devices WHERE push_token=? LIMIT 1",
      [pushToken],
    );
    if (existing) {
      return this.db.write(
        "user_devices",
        { userId: user.id, platform, deviceName },
        { id: existing.id },
      );
    }
    return this.db.write("user_devices", {
      userId: user.id,
      platform,
      pushToken,
      deviceName,
    });
  }
  @Post("register") async register(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() input: Row,
  ) {
    const isMobile = this.isNativeMobileClient(request, true);
    const service = await this.mutation(request, true);
    return this.session(response, await service.register(input), isMobile);
  }
  @Post("login") async login(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() input: Row,
  ) {
    const isMobile = this.isNativeMobileClient(request, true);
    const service = await this.mutation(request, true);
    return this.session(response, await service.login(input), isMobile);
  }
  @Get("me") async me(@Req() request: Request) {
    const token = bearerToken(request) || cookies(request).access_token || "";
    const { sessionId: _session, ...user } = await this.service().current(token);
    const memberships = await this.db.all(
      "SELECT cm.company_id AS companyId, cm.role, cm.department, c.name AS companyName, c.slug AS companySlug FROM company_members cm JOIN companies c ON c.id = cm.company_id WHERE cm.user_id = ?",
      [user.id],
    );
    const pendingInvites = await this.db.one(
      "SELECT COUNT(*) AS total FROM company_invitations WHERE status='PENDING' AND expires_at>UTC_TIMESTAMP(3) AND (invitee_user_id=? OR invitee_email=?)",
      [user.id, user.email],
    );
    return {
      ...user,
      companies: memberships,
      pendingInviteCount: Number(pendingInvites?.total || 0),
    };
  }
  @Post("refresh") async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() input?: Row,
  ) {
    const isMobile = this.isNativeMobileClient(request, true);
    const service = await this.mutation(request, true);
    const refreshToken =
      isMobile && typeof input?.refreshToken === "string"
        ? input.refreshToken
        : cookies(request).refresh_token || "";
    return this.session(response, await service.refresh(refreshToken), isMobile);
  }
  @Post("logout") async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const service = await this.mutation(request, true);
    const token = bearerToken(request) || cookies(request).access_token || "";
    await service.logout(token);
    for (const name of ["access_token", "refresh_token"])
      this.cookie(response, name, "", 0);
    return { ok: true };
  }
  @Post("forgot-password") async forgot(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const service = await this.mutation(request);
    await service.requestToken(email(input.email), "RESET");
    return {
      message: "Nếu tài khoản tồn tại, hướng dẫn sẽ được gửi qua email.",
    };
  }
  @Post("change-password") async changePassword(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Body() input: Row,
  ) {
    const service = await this.mutation(request);
    const token = bearerToken(request) || cookies(request).access_token || "";
    await service.changePassword(
      token,
      input.currentPassword,
      input.newPassword,
    );
    for (const name of ["access_token", "refresh_token"])
      this.cookie(response, name, "", 0);
    return { ok: true };
  }
  @Post("request-verification") async verification(@Req() request: Request) {
    const service = await this.mutation(request);
    const token = bearerToken(request) || cookies(request).access_token || "";
    const user = await service.current(token);
    await service.requestToken(user.email, "VERIFY");
    return { message: "Yêu cầu xác minh đã được tiếp nhận." };
  }
  @Post("verify-email") async verify(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const service = await this.mutation(request);
    await service.consumeToken(input.token, "VERIFY");
    return { ok: true };
  }
  @Post("reset-password") async reset(
    @Req() request: Request,
    @Body() input: Row,
  ) {
    const service = await this.mutation(request);
    await service.consumeToken(input.token, "RESET", input.password);
    return { ok: true };
  }
}
