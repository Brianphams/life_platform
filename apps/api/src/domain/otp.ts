import { createHash, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { BadRequestException, HttpException, ServiceUnavailableException } from "@nestjs/common";
import { Database } from "./database.js";
import { renderHmbLifeEmailHtml, sendRealEmail } from "./mailer.js";

export type OtpPurpose =
  | "REGISTER_VERIFY"
  | "LOGIN_OTP"
  | "RESET_PASSWORD"
  | "ADMIN_2FA";

const OTP_TTL_MS = 10 * 60_000;
const OTP_COOLDOWN_MS = 45_000;
const OTP_MAX_ATTEMPTS = 5;

let otpTableEnsured = false;

export async function ensureOtpTable(db: Database): Promise<void> {
  if (otpTableEnsured) return;
  await db
    .run(
      `CREATE TABLE IF NOT EXISTS \`auth_otp_codes\` (
        \`id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
        \`target_email\` VARCHAR(255) NOT NULL,
        \`purpose\` VARCHAR(32) NOT NULL,
        \`code_hash\` CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`attempts\` INT NOT NULL DEFAULT 0,
        \`max_attempts\` INT NOT NULL DEFAULT 5,
        \`ip_address\` VARCHAR(64) NULL,
        \`expires_at\` DATETIME(3) NOT NULL,
        \`consumed_at\` DATETIME(3) NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`auth_otp_lookup_idx\` (\`target_email\`, \`purpose\`, \`consumed_at\`, \`expires_at\`),
        KEY \`auth_otp_user_idx\` (\`user_id\`, \`purpose\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    )
    .catch(() => {});
  otpTableEnsured = true;
}

export function hashOtpCode(
  purpose: OtpPurpose,
  targetEmail: string,
  code: string,
  secret = process.env.AUTH_SECRET || "hmb-life-otp-salt",
): string {
  return createHash("sha256")
    .update(`hmblife-otp-v1:${secret}:${purpose}:${targetEmail.trim().toLowerCase()}:${code.trim()}`)
    .digest("hex");
}

function safeHashEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function toSqlUtc(msFromNow = 0): string {
  return new Date(Date.now() + msFromNow).toISOString().slice(0, 23).replace("T", " ");
}

function maskEmailDisplay(email: string): string {
  const clean = email.trim().toLowerCase();
  const [local, domain] = clean.split("@");
  if (!domain) return "***";
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

const PURPOSE_META: Record<
  OtpPurpose,
  { eyebrow: string; subject: string; heading: string; intro: string }
> = {
  REGISTER_VERIFY: {
    eyebrow: "Xác thực tài khoản",
    subject: "[HMB Life] Mã OTP 6 số xác thực email của bạn",
    heading: "Xác thực địa chỉ email trên HMB Life",
    intro:
      "Nhập mã OTP 6 số bên dưới để hoàn tất xác thực email, bảo vệ tài khoản và mở khóa đầy đủ tính năng luyện phỏng vấn AI.",
  },
  LOGIN_OTP: {
    eyebrow: "Đăng nhập nhanh 1 chạm",
    subject: "[HMB Life] Mã OTP đăng nhập tài khoản",
    heading: "Mã đăng nhập HMB Life của bạn",
    intro:
      "Sử dụng mã OTP 6 số dưới đây để đăng nhập an toàn vào tài khoản HMB Life của bạn mà không cần mật khẩu.",
  },
  RESET_PASSWORD: {
    eyebrow: "Khôi phục mật khẩu",
    subject: "[HMB Life] Mã OTP đặt lại mật khẩu",
    heading: "Yêu cầu đặt lại mật khẩu HMB Life",
    intro:
      "Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn. Nhập mã OTP 6 số dưới đây cùng mật khẩu mới để hoàn tất.",
  },
  ADMIN_2FA: {
    eyebrow: "Bảo mật Kho Khóa 2FA",
    subject: "[HMB Life Admin] Mã xác thực 2FA xoay khóa bảo mật",
    heading: "Xác thực 2FA cho thao tác Kho Khóa Admin",
    intro:
      "Bạn đang thực hiện thao tác nhạy cảm trên Kho Khóa API / Cấu hình Bảo mật HMB Life. Nhập mã 2FA 6 số dưới đây để xác nhận.",
  },
};

export async function issueEmailOtp(
  db: Database,
  params: {
    email: string;
    purpose: OtpPurpose;
    userId?: string | null;
    ipAddress?: string;
    ctaUrl?: string;
    ctaLabel?: string;
  },
) {
  await ensureOtpTable(db);
  const cleanEmail = params.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new BadRequestException("Địa chỉ email không hợp lệ.");
  }

  // Enforce 45s resend cooldown per (email, purpose)
  const latest = await db.one(
    `SELECT created_at AS createdAt
     FROM auth_otp_codes
     WHERE target_email=? AND purpose=?
     ORDER BY created_at DESC LIMIT 1`,
    [cleanEmail, params.purpose],
  );
  if (latest?.createdAt) {
    const raw = String(latest.createdAt);
    const createdMs = Date.parse(raw.includes("T") ? raw : raw.replace(" ", "T") + "Z");
    if (Number.isFinite(createdMs) && Date.now() - createdMs < OTP_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_COOLDOWN_MS - (Date.now() - createdMs)) / 1000);
      throw new HttpException(
        `Vui lòng chờ ${waitSec} giây trước khi yêu cầu gửi lại mã OTP mới.`,
        429,
      );
    }
  }

  // Enforce max 5 OTP sends per 15 minutes per email
  const recentCount = await db.one(
    `SELECT COUNT(*) AS cnt
     FROM auth_otp_codes
     WHERE target_email=? AND purpose=? AND created_at > ?`,
    [cleanEmail, params.purpose, toSqlUtc(-15 * 60_000)],
  );
  if (Number(recentCount?.cnt || 0) >= 5) {
    throw new HttpException(
      "Bạn đã yêu cầu gửi mã OTP quá nhiều lần. Vui lòng thử lại sau 15 phút.",
      429,
    );
  }

  const otpCode = String(randomInt(100000, 1000000));
  const codeHash = hashOtpCode(params.purpose, cleanEmail, otpCode);
  const otpId = randomUUID();

  // Invalidate any previous unconsumed OTPs for the same (email, purpose)
  await db.run(
    `UPDATE auth_otp_codes
     SET consumed_at = UTC_TIMESTAMP(3)
     WHERE target_email=? AND purpose=? AND consumed_at IS NULL`,
    [cleanEmail, params.purpose],
  );

  await db.run(
    `INSERT INTO auth_otp_codes
     (id, user_id, target_email, purpose, code_hash, attempts, max_attempts, ip_address, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [
      otpId,
      params.userId || null,
      cleanEmail,
      params.purpose,
      codeHash,
      OTP_MAX_ATTEMPTS,
      (params.ipAddress || "").slice(0, 64) || null,
      toSqlUtc(OTP_TTL_MS),
    ],
  );

  const meta = PURPOSE_META[params.purpose];
  const rendered = renderHmbLifeEmailHtml({
    eyebrow: meta.eyebrow,
    heading: meta.heading,
    intro: meta.intro,
    otpCode,
    expiryMinutes: 10,
    ctaUrl: params.ctaUrl,
    ctaLabel: params.ctaLabel,
  });

  const delivery = await sendRealEmail(db, {
    to: cleanEmail,
    subject: meta.subject,
    html: rendered.html,
    text: rendered.text,
    template: params.purpose,
    meta: { otpId, purpose: params.purpose },
  });

  if (!delivery.delivered) {
    // Roll back un-delivered OTP so user isn't penalized on cooldown once SMTP is configured
    await db.run("DELETE FROM auth_otp_codes WHERE id=?", [otpId]).catch(() => {});
    throw new ServiceUnavailableException(
      delivery.error || "Không thể gửi email OTP lúc này. Vui lòng kiểm tra cấu hình SMTP/Resend.",
    );
  }

  return {
    ok: true,
    maskedEmail: maskEmailDisplay(cleanEmail),
    expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
    resendAfterSeconds: Math.round(OTP_COOLDOWN_MS / 1000),
    provider: delivery.provider,
  };
}

export async function verifyAndConsumeEmailOtp(
  db: Database,
  params: {
    email: string;
    purpose: OtpPurpose;
    code: unknown;
  },
): Promise<{ otpId: string; userId: string | null; email: string }> {
  await ensureOtpTable(db);
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanCode = String(params.code || "").replace(/\s+/g, "").trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new BadRequestException("Mã OTP phải gồm đúng 6 chữ số.");
  }

  return db.transaction(async (tx) => {
    const row = await tx.one(
      `SELECT id, user_id AS userId, code_hash AS codeHash, attempts, max_attempts AS maxAttempts,
              expires_at AS expiresAt, consumed_at AS consumedAt
       FROM auth_otp_codes
       WHERE target_email=? AND purpose=? AND consumed_at IS NULL
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [cleanEmail, params.purpose],
    );
    if (!row) {
      throw new BadRequestException("Mã OTP không tồn tại hoặc đã được sử dụng. Vui lòng yêu cầu mã mới.");
    }
    const expRaw = String(row.expiresAt || "");
    const expMs = Date.parse(expRaw.includes("T") ? expRaw : expRaw.replace(" ", "T") + "Z");
    if (!Number.isFinite(expMs) || expMs <= Date.now()) {
      await tx.run("UPDATE auth_otp_codes SET consumed_at=UTC_TIMESTAMP(3) WHERE id=?", [row.id]);
      throw new BadRequestException("Mã OTP đã hết hạn (10 phút). Vui lòng gửi lại mã mới.");
    }
    const attempts = Number(row.attempts || 0);
    const maxAttempts = Number(row.maxAttempts || OTP_MAX_ATTEMPTS);
    if (attempts >= maxAttempts) {
      await tx.run("UPDATE auth_otp_codes SET consumed_at=UTC_TIMESTAMP(3) WHERE id=?", [row.id]);
      throw new BadRequestException("Bạn đã nhập sai OTP quá 5 lần. Vui lòng gửi lại mã mới.");
    }

    const expected = hashOtpCode(params.purpose, cleanEmail, cleanCode);
    if (!safeHashEqual(expected, String(row.codeHash || ""))) {
      const nextAttempts = attempts + 1;
      await tx.run(
        "UPDATE auth_otp_codes SET attempts=?, consumed_at=IF(?>=?, UTC_TIMESTAMP(3), NULL) WHERE id=?",
        [nextAttempts, nextAttempts, maxAttempts, row.id],
      );
      const remaining = Math.max(0, maxAttempts - nextAttempts);
      throw new BadRequestException(
        remaining > 0
          ? `Mã OTP chưa chính xác (còn ${remaining} lần thử).`
          : "Bạn đã nhập sai quá 5 lần. Mã OTP đã bị hủy, vui lòng gửi mã mới.",
      );
    }

    await tx.run("UPDATE auth_otp_codes SET consumed_at=UTC_TIMESTAMP(3) WHERE id=?", [row.id]);
    return {
      otpId: String(row.id),
      userId: row.userId ? String(row.userId) : null,
      email: cleanEmail,
    };
  });
}
