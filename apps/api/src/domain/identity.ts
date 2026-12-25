import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { compare, hash } from "bcryptjs";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} from "@nestjs/common";
import {
  isValidHandle,
  normalizeHandle,
  suggestHandlesFromName,
} from "@talentflow/contracts";
import {
  evaluateContentSafety,
  getSafetyFilterConfig,
  logSafetyEvent,
  stripInvisible,
  validateSmartHandle,
} from "./content-safety.js";
import { Database, type Row } from "./database.js";
import { hasAnyAdminPermission, isRootAdmin, isSuperAdmin, resolveUserPermissions } from "./rbac.js";
import {
  resolveEffectiveStarTier,
  resolveEffectiveVerificationStatus,
} from "./user-tiers.js";
import { encryptSecret } from "./security.js";
import { renderHmbLifeEmailHtml, sendRealEmail } from "./mailer.js";
import {
  ensureOAuthAccountsTable,
  type GoogleVerifiedProfile,
} from "./google-oauth.js";

export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const randomToken = () => randomBytes(32).toString("hex");
const date = (ms: number) =>
  new Date(Date.now() + ms).toISOString().slice(0, 23).replace("T", " ");
const live = (value: unknown) =>
  typeof value === "string" &&
  Date.parse(value.includes("T") ? value : value.replace(" ", "T") + "Z") >
    Date.now();
export function equal(a: string, b: string) {
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
export function password(value: unknown): string {
  if (
    typeof value !== "string" ||
    Array.from(value).length < 8 ||
    Array.from(value).length > 30 ||
    Buffer.byteLength(value) > 72 ||
    !/\p{Lu}/u.test(value) ||
    !/[\p{P}\p{S}]/u.test(value)
  )
    throw new BadRequestException(
      "Mật khẩu cần 8–30 ký tự, gồm ít nhất một chữ hoa và một ký tự đặc biệt (tối đa 72 byte).",
    );
  return value;
}
export function email(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
  )
    throw new BadRequestException("Email không hợp lệ.");
  return value.trim().toLowerCase();
}
export const safeUser = (user: Row) => {
  const verificationStatus = resolveEffectiveVerificationStatus(user);
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    roleLabel: user.roleLabel || null,
    adminPermissions: resolveUserPermissions(user),
    hasAdminAccess: hasAnyAdminPermission(user),
    isSuperAdmin: isSuperAdmin(user),
    isRootAdmin: isRootAdmin(user),
    isVerified: verificationStatus === "FULL_VERIFIED",
    verificationStatus,
    starTier: resolveEffectiveStarTier(user),
    starTierMode: String(user.starTierMode || "AUTO").toUpperCase(),
    canCreateCompany: Boolean(user.canCreateCompany) || user.role === "ADMIN",
    createdAt: user.createdAt || null,
    falseReportStrikes: Number(user.falseReportStrikes || 0),
    reportMutedUntil: user.reportMutedUntil || null,
  };
};
export interface Session {
  access: string;
  refresh: string;
  user: Row;
}

export class Identity {
  constructor(
    readonly db: Database,
    private readonly csrfSecret: string,
  ) {
    if (csrfSecret.length < 32)
      throw new Error("AUTH_SECRET must contain at least 32 characters");
  }
  csrf() {
    const nonce = randomToken();
    return (
      nonce +
      "." +
      createHmac("sha256", this.csrfSecret).update(nonce).digest("hex")
    );
  }
  checkCsrf(cookie: string, header: string) {
    const [nonce, signature, extra] = cookie.split(".");
    if (
      extra ||
      !nonce ||
      !signature ||
      !equal(cookie, header) ||
      !equal(
        signature,
        createHmac("sha256", this.csrfSecret).update(nonce).digest("hex"),
      )
    )
      throw new ForbiddenException("Phiên biểu mẫu hết hạn. Vui lòng tải lại.");
  }
  async limit(key: string, maximum = 12) {
    const bucket = digest(key);
    await this.db.run(
      "INSERT INTO auth_rate_limits(bucket,window_started,requests) VALUES(?,UTC_TIMESTAMP(3),1) ON DUPLICATE KEY UPDATE requests=IF(window_started<UTC_TIMESTAMP(3)-INTERVAL 15 MINUTE,1,requests+1),window_started=IF(window_started<UTC_TIMESTAMP(3)-INTERVAL 15 MINUTE,UTC_TIMESTAMP(3),window_started)",
      [bucket],
    );
    const row = await this.db.one(
      "SELECT requests FROM auth_rate_limits WHERE bucket=?",
      [bucket],
    );
    if (Number(row?.requests) > maximum)
      throw new HttpException(
        "Đã thử quá nhiều lần. Vui lòng thử lại sau.",
        429,
      );
  }
  private async issue(db: Database, user: Row): Promise<Session> {
    const id = randomUUID(),
      access = randomToken(),
      refresh = randomToken();
    await db.run(
      "INSERT INTO auth_sessions(id,user_id,refresh_hash,expires_at,access_hash,access_expires_at) VALUES(?,?,?,?,?,?)",
      [
        id,
        user.id,
        digest(refresh),
        date(30 * 86400000),
        digest(access),
        date(3600000),
      ],
    );
    return {
      access: id + "." + access,
      refresh: id + "." + refresh,
      user: { ...safeUser(user), email: user.email },
    };
  }
  async checkHandleAvailability(
    rawHandle: unknown,
    fullName = "",
    emailHint = "",
    excludeUserId?: string,
  ) {
    const safetyConfig = await getSafetyFilterConfig(this.db);
    const check = validateSmartHandle(rawHandle, safetyConfig);
    const normalized = check.normalized;
    const valid = check.allowed;
    let available = false;
    if (valid) {
      const existing = await this.db.one(
        excludeUserId
          ? "SELECT id FROM users WHERE username=? AND id<>? LIMIT 1"
          : "SELECT id FROM users WHERE username=? LIMIT 1",
        excludeUserId ? [normalized, excludeUserId] : [normalized],
      );
      const slugClash = await this.db.one(
        excludeUserId
          ? "SELECT user_id FROM user_profiles WHERE public_slug=? AND user_id<>? LIMIT 1"
          : "SELECT user_id FROM user_profiles WHERE public_slug=? LIMIT 1",
        excludeUserId ? [normalized, excludeUserId] : [normalized],
      );
      available = !existing && !slugClash;
    }
    const baseCandidates = suggestHandlesFromName(
      fullName || normalized,
      emailHint,
    ).filter((cand) => validateSmartHandle(cand, safetyConfig).allowed);
    const suggestions: string[] = [];
    for (const candidate of baseCandidates) {
      const taken = await this.db.one(
        "SELECT id FROM users WHERE username=? LIMIT 1",
        [candidate],
      );
      if (!taken) suggestions.push(candidate);
      if (suggestions.length >= 3) break;
    }
    if (suggestions.length === 0 && baseCandidates[0]) {
      const seed = baseCandidates[0].slice(0, 22);
      const suffix = Math.floor(10 + Math.random() * 89);
      suggestions.push(`${seed}.${suffix}`);
    }
    return {
      normalized,
      valid,
      available,
      reason: valid ? null : check.reason,
      suggestions,
    };
  }
  private async allocateUniqueHandle(
    db: Database,
    preferred: unknown,
    fullName: string,
    address: string,
  ): Promise<string> {
    const safetyConfig = await getSafetyFilterConfig(this.db);
    if (preferred != null && String(preferred).trim() !== "") {
      const check = validateSmartHandle(preferred, safetyConfig);
      if (!check.allowed) {
        await logSafetyEvent(this.db, {
          scope: "HANDLE",
          result: check,
          rawText: String(preferred),
        });
        throw new BadRequestException(check.reason);
      }
      const normalized = check.normalized;
      const clash = await db.one(
        "SELECT id FROM users WHERE username=? LIMIT 1",
        [normalized],
      );
      if (clash) {
        throw new ConflictException(
          `Tên người dùng @${normalized} đã được sử dụng.`,
        );
      }
      return normalized;
    }
    const seeds = suggestHandlesFromName(fullName, address).filter(
      (cand) => validateSmartHandle(cand, safetyConfig).allowed,
    );
    const base = seeds[0] || "member";
    const existingRows = await db.all(
      "SELECT username FROM users WHERE username LIKE ? LIMIT 80",
      [`${base.slice(0, 20)}%`],
    );
    const taken = new Set(existingRows.map((r) => String(r.username)));
    for (const candidate of seeds) {
      if (!taken.has(candidate)) return candidate;
    }
    for (let i = 2; i < 999; i++) {
      const next = `${base.slice(0, 24)}.${i}`;
      if (isValidHandle(next) && !taken.has(next)) return next;
    }
    return `life.${randomUUID().slice(0, 8)}`;
  }
  async register(input: Row) {
    const address = email(input.email),
      secret = password(input.password);
    const requestedRole =
      input.role === undefined || input.role === null || input.role === ""
        ? "USER"
        : String(input.role);
    if (!["USER", "CANDIDATE", "RECRUITER"].includes(requestedRole))
      throw new BadRequestException("Vai trò tài khoản không hợp lệ.");
    if (
      typeof input.fullName !== "string" ||
      !input.fullName.trim() ||
      input.fullName.length > 120
    )
      throw new BadRequestException("Họ tên không hợp lệ.");
    const cleanFullName = stripInvisible(input.fullName).replace(/\s+/g, " ").trim();
    const nameSafety = await evaluateContentSafety({
      scope: "FULL_NAME",
      text: input.fullName,
      db: this.db,
    });
    if (!nameSafety.allowed) {
      await logSafetyEvent(this.db, {
        scope: "FULL_NAME",
        result: nameSafety,
        rawText: input.fullName,
      });
      throw new BadRequestException(nameSafety.reason);
    }
    await this.limit("register:" + address, 5);
    const passwordHash = await hash(secret, 12);
    try {
      const session = await this.db.transaction(async (db) => {
        const handle = await this.allocateUniqueHandle(
          db,
          input.username ?? input.handle,
          cleanFullName,
          address,
        );
        const user = await db.write("users", {
          email: address,
          passwordHash,
          username: handle,
          role: requestedRole,
        });
        await db.write("user_profiles", {
          userId: user.id,
          fullName: cleanFullName,
          publicSlug: handle,
        });
        return this.issue(db, user);
      });
      if (nameSafety.action === "FLAG" || nameSafety.action === "HOLD") {
        await logSafetyEvent(this.db, {
          userId: session.user.id,
          scope: "FULL_NAME",
          result: nameSafety,
          rawText: cleanFullName,
          targetId: session.user.id,
        });
        await this.db
          .write("moderation_reports", {
            reporterId: session.user.id,
            targetType: "PROFILE",
            targetId: session.user.id,
            category: nameSafety.categories[0] || "SPAM",
            severity: nameSafety.severity,
            source: nameSafety.tier === "TIER2" ? "AI_FLAG" : "AUTO_FILTER",
            reason: `Họ tên có dấu hiệu vi phạm: "${cleanFullName}"`,
            details: nameSafety.aiExplanation || nameSafety.reason,
            aiTriage: nameSafety.calledAi
              ? {
                  tier: nameSafety.tier,
                  model: nameSafety.aiModel,
                  riskScore: nameSafety.riskScore,
                  explanation: nameSafety.aiExplanation,
                }
              : null,
          })
          .catch(() => {});
      }
      return session;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if ((error as { code?: string }).code === "ER_DUP_ENTRY")
        throw new ConflictException(
          "Email hoặc tên người dùng này đã được đăng ký.",
        );
      throw error;
    }
  }
  async login(input: Row) {
    const rawId =
      typeof input.identifier === "string" && input.identifier.trim()
        ? input.identifier
        : typeof input.email === "string"
          ? input.email
          : "";
    const trimmed = rawId.trim().toLowerCase();
    const lookupHandle = trimmed.startsWith("@") ? trimmed.slice(1) : trimmed;
    if (
      !lookupHandle ||
      trimmed.length > 254 ||
      typeof input.password !== "string" ||
      Buffer.byteLength(input.password) > 72
    )
      throw new UnauthorizedException("Thông tin đăng nhập không đúng.");
    await this.limit("login:" + lookupHandle);
    let raw = await this.db.one(
      "SELECT * FROM users WHERE (email=? OR username=?) AND deleted_at IS NULL AND suspended_at IS NULL LIMIT 1",
      [trimmed, lookupHandle],
    );
    if (!raw && !trimmed.includes("@")) {
      const redirected = await this.db.one(
        "SELECT u.* FROM username_redirects r JOIN users u ON u.id=r.user_id WHERE r.old_username=? AND r.expires_at>UTC_TIMESTAMP(3) AND u.deleted_at IS NULL AND u.suspended_at IS NULL LIMIT 1",
        [lookupHandle],
      );
      if (redirected) raw = redirected;
    }
    // A fixed valid bcrypt hash keeps unknown-user checks on the same slow path.
    const encoded =
      raw?.password_hash?.replace(/^\$2y\$/, "$2b$") ||
      "$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxPzc8mCiJmb5fCbP8tNH2w5Gmu";
    if (!(await compare(input.password, encoded)) || !raw)
      throw new UnauthorizedException("Thông tin đăng nhập không đúng.");
    return this.issue(this.db, this.db.map("users", raw));
  }
  async updateHandle(userId: string, rawHandle: unknown) {
    const safetyConfig = await getSafetyFilterConfig(this.db);
    const actorRow = await this.db.one("SELECT role FROM users WHERE id=? LIMIT 1", [userId]);
    const check = validateSmartHandle(rawHandle, safetyConfig, {
      isAdmin: actorRow?.role === "ADMIN",
    });
    if (!check.allowed) {
      await logSafetyEvent(this.db, {
        userId,
        scope: "HANDLE",
        result: check,
        rawText: String(rawHandle || ""),
      });
      throw new BadRequestException(check.reason);
    }
    const normalized = check.normalized;
    return this.db.transaction(async (db) => {
      const user = await db.record("users", { id: userId }, true);
      if (!user || user.deletedAt) throw new UnauthorizedException();
      if (user.username === normalized) {
        await db.write(
          "user_profiles",
          { publicSlug: normalized },
          { userId },
        );
        return { username: normalized };
      }
      const clash = await db.one(
        "SELECT id FROM users WHERE username=? AND id<>? LIMIT 1",
        [normalized, userId],
      );
      const slugClash = await db.one(
        "SELECT user_id FROM user_profiles WHERE public_slug=? AND user_id<>? LIMIT 1",
        [normalized, userId],
      );
      if (clash || slugClash) {
        throw new ConflictException(`Tên người dùng @${normalized} đã được sử dụng.`);
      }
      if (user.username) {
        await db.run(
          "INSERT INTO username_redirects(old_username,user_id,expires_at) VALUES(?,?,?) ON DUPLICATE KEY UPDATE user_id=VALUES(user_id),expires_at=VALUES(expires_at)",
          [user.username, userId, date(30 * 86400000)],
        );
      }
      await db.run("DELETE FROM username_redirects WHERE old_username=?", [
        normalized,
      ]);
      await db.write("users", { username: normalized }, { id: userId });
      await db.write("user_profiles", { publicSlug: normalized }, { userId });
      return { username: normalized };
    });
  }
  async current(token: string) {
    const [id, raw, extra] = token.split(".");
    if (extra || !id || !raw || raw.length !== 64)
      throw new UnauthorizedException("Vui lòng đăng nhập.");
    const session = await this.db.one(
      "SELECT * FROM auth_sessions WHERE id=? AND revoked_at IS NULL",
      [id],
    );
    if (
      !session ||
      !live(session.expires_at) ||
      !live(session.access_expires_at) ||
      !equal(session.access_hash || "", digest(raw))
    )
      throw new UnauthorizedException("Phiên đăng nhập hết hạn.");
    const user = await this.db.record("users", { id: session.user_id });
    if (!user || user.deletedAt || user.suspendedAt)
      throw new UnauthorizedException("Tài khoản không khả dụng.");
    return { ...safeUser(user), email: user.email, sessionId: id };
  }
  async refresh(token: string) {
    const [id, raw, extra] = token.split(".");
    if (extra || !id || !raw || raw.length !== 64)
      throw new UnauthorizedException();
    return this.db.transaction(async (db) => {
      const session = await db.one(
        "SELECT * FROM auth_sessions WHERE id=? FOR UPDATE",
        [id],
      );
      if (
        !session ||
        session.revoked_at ||
        !live(session.expires_at) ||
        !equal(session.refresh_hash, digest(raw))
      )
        throw new UnauthorizedException();
      const user = await db.record("users", { id: session.user_id });
      if (!user || user.deletedAt || user.suspendedAt)
        throw new UnauthorizedException();
      await db.run(
        "UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE id=?",
        [id],
      );
      return this.issue(db, user);
    });
  }
  async logout(token: string) {
    try {
      const user = await this.current(token);
      await this.db.run(
        "UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE id=?",
        [user.sessionId],
      );
    } catch (error) {
      if (!(error instanceof UnauthorizedException)) throw error;
    }
  }
  async changePassword(
    token: string,
    currentPassword: unknown,
    nextPassword: unknown,
  ) {
    const session = await this.current(token);
    const nextHash = await hash(password(nextPassword), 12);
    if (typeof currentPassword !== "string")
      throw new UnauthorizedException("Mật khẩu hiện tại không đúng.");
    await this.db.transaction(async (db) => {
      const user = await db.one(
        "SELECT password_hash FROM users WHERE id=? FOR UPDATE",
        [session.id],
      );
      const encoded = user?.password_hash?.replace(/^\$2y\$/, "$2b$") || "";
      if (!encoded || !(await compare(currentPassword, encoded)))
        throw new UnauthorizedException("Mật khẩu hiện tại không đúng.");
      await db.run("UPDATE users SET password_hash=? WHERE id=?", [
        nextHash,
        session.id,
      ]);
      await db.run(
        "UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE user_id=? AND revoked_at IS NULL",
        [session.id],
      );
    });
  }
  async requestToken(address: string, purpose: "VERIFY" | "RESET") {
    await this.limit(purpose + ":" + address, 5);
    const user = await this.db.one(
      "SELECT id,is_verified FROM users WHERE email=? AND deleted_at IS NULL",
      [address],
    );
    if (!user || (purpose === "VERIFY" && user.is_verified)) return;
    const token = randomToken();
    await this.db.transaction(async (db) => {
      await db.run(
        "INSERT INTO identity_tokens(token_hash,user_id,purpose,expires_at) VALUES(?,?,?,?)",
        [digest(token), user.id, purpose, date(3600000)],
      );
      await db.run(
        "INSERT INTO mail_outbox(id,recipient,template,payload) VALUES(?,?,?,?)",
        [
          randomUUID(),
          address,
          purpose,
          JSON.stringify({
            tokenEncrypted: encryptSecret(token, this.csrfSecret),
          }),
        ],
      );
    });
    const origin = new URL(process.env.APP_URL || "http://localhost:3000").origin;
    const ctaUrl =
      purpose === "VERIFY"
        ? `${origin}/auth/verify-email?token=${encodeURIComponent(token)}`
        : `${origin}/auth/reset-password?token=${encodeURIComponent(token)}`;
    const rendered = renderHmbLifeEmailHtml({
      eyebrow: purpose === "VERIFY" ? "Xác thực tài khoản" : "Khôi phục mật khẩu",
      heading:
        purpose === "VERIFY"
          ? "Xác nhận địa chỉ email trên HMB Life"
          : "Đặt lại mật khẩu HMB Life",
      intro:
        purpose === "VERIFY"
          ? "Nhấn nút bên dưới để hoàn tất xác minh địa chỉ email của bạn trên HMB Life."
          : "Nhấn nút bên dưới để tạo mật khẩu mới cho tài khoản HMB Life của bạn (liên kết có hiệu lực trong 60 phút).",
      ctaLabel: purpose === "VERIFY" ? "Xác minh email ngay" : "Đặt lại mật khẩu",
      ctaUrl,
    });
    await sendRealEmail(this.db, {
      to: address,
      subject:
        purpose === "VERIFY"
          ? "[HMB Life] Xác minh địa chỉ email của bạn"
          : "[HMB Life] Hướng dẫn đặt lại mật khẩu",
      html: rendered.html,
      text: rendered.text,
      template: purpose,
    }).catch(() => {});
  }
  async markEmailVerified(address: string) {
    const clean = email(address);
    const user = await this.db.record("users", { email: clean });
    if (!user || user.deletedAt || user.suspendedAt) {
      throw new BadRequestException("Tài khoản không tồn tại hoặc đang bị tạm khóa.");
    }
    const nextStatus =
      resolveEffectiveVerificationStatus(user) === "FULL_VERIFIED"
        ? "FULL_VERIFIED"
        : "EMAIL_VERIFIED";
    await this.db.write(
      "users",
      {
        verificationStatus: nextStatus,
        isVerified: nextStatus === "FULL_VERIFIED",
      },
      { id: user.id },
    );
    return { ok: true, verificationStatus: nextStatus };
  }
  async loginByVerifiedEmail(address: string): Promise<Session> {
    const clean = email(address);
    const user = await this.db.record("users", { email: clean });
    if (!user || user.deletedAt || user.suspendedAt) {
      throw new UnauthorizedException("Tài khoản không tồn tại hoặc đang bị tạm khóa.");
    }
    if (resolveEffectiveVerificationStatus(user) === "UNVERIFIED") {
      await this.db
        .write("users", { verificationStatus: "EMAIL_VERIFIED" }, { id: user.id })
        .catch(() => {});
      user.verificationStatus = "EMAIL_VERIFIED";
    }
    return this.issue(this.db, user);
  }
  async resetPasswordByVerifiedEmail(address: string, nextPassword: unknown) {
    const clean = email(address);
    const nextHash = await hash(password(nextPassword), 12);
    await this.db.transaction(async (db) => {
      const user = await db.record("users", { email: clean }, true);
      if (!user || user.deletedAt) {
        throw new BadRequestException("Không tìm thấy tài khoản tương ứng.");
      }
      await db.write("users", { passwordHash: nextHash }, { id: user.id });
      await db.run(
        "UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE user_id=? AND revoked_at IS NULL",
        [user.id],
      );
    });
  }
  async loginWithGoogle(profile: GoogleVerifiedProfile): Promise<Session> {
    await ensureOAuthAccountsTable(this.db);
    const cleanEmail = email(profile.email);
    const cleanName = stripInvisible(profile.name || cleanEmail.split("@")[0])
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "Thành viên HMB Life";

    return this.db.transaction(async (db) => {
      // 1. Existing linked Google account
      const linked = await db.one(
        "SELECT user_id AS userId FROM oauth_accounts WHERE provider='google' AND provider_account_id=? LIMIT 1",
        [profile.sub],
      );
      if (linked?.userId) {
        const existingUser = await db.record("users", { id: linked.userId });
        if (!existingUser || existingUser.deletedAt || existingUser.suspendedAt) {
          throw new UnauthorizedException("Tài khoản không khả dụng hoặc đang bị tạm khóa.");
        }
        await db
          .run(
            "UPDATE oauth_accounts SET email=?, avatar_url=?, updated_at=UTC_TIMESTAMP(3) WHERE provider='google' AND provider_account_id=?",
            [cleanEmail, profile.picture, profile.sub],
          )
          .catch(() => {});
        return this.issue(db, existingUser);
      }

      // 2. Existing user matching verified Google email -> safe auto-link
      const byEmail = await db.record("users", { email: cleanEmail });
      if (byEmail) {
        if (byEmail.deletedAt || byEmail.suspendedAt) {
          throw new UnauthorizedException("Tài khoản không khả dụng hoặc đang bị tạm khóa.");
        }
        await db.run(
          `INSERT IGNORE INTO oauth_accounts (id, user_id, provider, provider_account_id, email, avatar_url, created_at, updated_at)
           VALUES (?, ?, 'google', ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
          [randomUUID(), byEmail.id, profile.sub, cleanEmail, profile.picture],
        );
        if (resolveEffectiveVerificationStatus(byEmail) === "UNVERIFIED") {
          await db.write("users", { verificationStatus: "EMAIL_VERIFIED" }, { id: byEmail.id });
          byEmail.verificationStatus = "EMAIL_VERIFIED";
        }
        return this.issue(db, byEmail);
      }

      // 3. First-time Google user -> provision account + profile + verified email
      const handle = await this.allocateUniqueHandle(db, undefined, cleanName, cleanEmail);
      const randomSecretHash = await hash(`G!${randomBytes(24).toString("base64url")}9A`, 10);
      const created = await db.write("users", {
        email: cleanEmail,
        passwordHash: randomSecretHash,
        username: handle,
        role: "USER",
        verificationStatus: "EMAIL_VERIFIED",
      });
      await db.write("user_profiles", {
        userId: created.id,
        fullName: cleanName,
        avatarUrl: profile.picture,
        publicSlug: handle,
      });
      await db
        .run(
          "INSERT IGNORE INTO privacy_settings(user_id, profile_visibility, allow_messages, show_connections) VALUES(?, 'PUBLIC', 'EVERYONE', 1)",
          [created.id],
        )
        .catch(() => {});
      await db.run(
        `INSERT INTO oauth_accounts (id, user_id, provider, provider_account_id, email, avatar_url, created_at, updated_at)
         VALUES (?, ?, 'google', ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [randomUUID(), created.id, profile.sub, cleanEmail, profile.picture],
      );
      return this.issue(db, created);
    });
  }
  async consumeToken(
    token: unknown,
    purpose: "VERIFY" | "RESET",
    nextPassword?: unknown,
  ) {
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token))
      throw new BadRequestException("Liên kết không hợp lệ hoặc đã hết hạn.");
    const nextHash =
      purpose === "RESET" ? await hash(password(nextPassword), 12) : null;
    await this.db.transaction(async (db) => {
      const row = await db.one(
        "SELECT * FROM identity_tokens WHERE token_hash=? FOR UPDATE",
        [digest(token)],
      );
      if (
        !row ||
        row.purpose !== purpose ||
        row.consumed_at ||
        !live(row.expires_at)
      )
        throw new BadRequestException("Liên kết không hợp lệ hoặc đã hết hạn.");
      const user = await db.record("users", { id: row.user_id }, true);
      if (!user || user.deletedAt)
        throw new BadRequestException("Liên kết không hợp lệ hoặc đã hết hạn.");
      await db.run(
        "UPDATE identity_tokens SET consumed_at=UTC_TIMESTAMP(3) WHERE token_hash=?",
        [digest(token)],
      );
      if (purpose === "VERIFY") {
        const nextStatus =
          resolveEffectiveVerificationStatus(user) === "FULL_VERIFIED"
            ? "FULL_VERIFIED"
            : "EMAIL_VERIFIED";
        await db.write(
          "users",
          {
            verificationStatus: nextStatus,
            isVerified: nextStatus === "FULL_VERIFIED",
          },
          { id: row.user_id },
        );
      } else {
        await db.write(
          "users",
          { passwordHash: nextHash },
          { id: row.user_id },
        );
        await db.run(
          "UPDATE auth_sessions SET revoked_at=UTC_TIMESTAMP(3) WHERE user_id=?",
          [row.user_id],
        );
        await db.run(
          "UPDATE identity_tokens SET consumed_at=UTC_TIMESTAMP(3) WHERE user_id=? AND purpose='RESET'",
          [row.user_id],
        );
      }
    });
  }
}
