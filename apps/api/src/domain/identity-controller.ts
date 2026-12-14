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

type Request = {
  headers: Record<string, string | string[] | undefined>;
  socket: { remoteAddress?: string };
};
type Response = { cookie(name: string, value: string, options: Row): void };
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
