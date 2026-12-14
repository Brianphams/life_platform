import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import {
  Catch,
  HttpException,
  HttpStatus,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common";

const ENC_PREFIX = "enc:v1:";

function deriveAtRestKey(secretOverride?: string): Buffer {
  const secret = secretOverride || process.env.AUTH_SECRET || "";
  if (secret.length < 32) {
    throw new Error("AUTH_SECRET (>= 32 chars) is required for secret encryption.");
  }
  return Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(secret, "utf8"),
      Buffer.from("hmb-life-at-rest-salt-v1", "utf8"),
      Buffer.from("hmb-life-ai-config-aes-256-gcm", "utf8"),
      32,
    ),
  );
}

/**
 * Authenticated AES-256-GCM encryption for storing sensitive keys (Gemini/OpenAI)
 * safely on disk or inside platform_settings without ever writing plaintext secrets.
 */
export function encryptSecret(plaintext: string, secretOverride?: string): string {
  const clean = String(plaintext || "").trim();
  if (!clean) return "";
  if (clean.startsWith(ENC_PREFIX)) return clean;
  const key = deriveAtRestKey(secretOverride);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(clean, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptSecret(
  stored: string | undefined | null,
  secretOverride?: string,
): string {
  const raw = String(stored || "").trim();
  if (!raw) return "";
  if (!raw.startsWith(ENC_PREFIX)) {
    // Seamless migration fallback for pre-existing local plaintext configs
    return raw;
  }
  try {
    const parts = raw.slice(ENC_PREFIX.length).split(".");
    if (parts.length !== 3) return "";
    const iv = Buffer.from(parts[0], "base64url");
    const tag = Buffer.from(parts[1], "base64url");
    const data = Buffer.from(parts[2], "base64url");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      deriveAtRestKey(secretOverride),
      iv,
    );
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, "").trim().toLowerCase();
  if (!clean) return false;
  if (clean === "::1" || clean === "127.0.0.1" || clean.startsWith("127.")) return true;
  if (clean.startsWith("10.") || clean.startsWith("192.168.") || clean.startsWith("169.254.")) return true;
  const m172 = /^172\.(\d+)\./.exec(clean);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  if (clean.startsWith("fc") || clean.startsWith("fd") || clean.startsWith("fe80:")) return true;
  return false;
}

/**
 * Extracts real client IP behind Hostinger / Cloudflare / Nginx / Next.js reverse proxies
 * while resisting header spoofing on direct public connections.
 */
export function extractClientIp(request: {
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}): string {
  const h = request.headers || {};
  const isValidIp = (v: string) => /^[0-9a-fA-F:.]{3,64}$/.test(v);
  const normalizeIp = (v: string) => v.replace(/^::ffff:/i, "").trim();
  const firstHeader = (name: string): string => {
    const v = h[name];
    if (Array.isArray(v)) return String(v[0] || "").trim();
    return typeof v === "string" ? v.trim() : "";
  };

  const remoteIp = normalizeIp(request.socket?.remoteAddress || "");
  const trustProxy =
    process.env.TRUST_PROXY === "false"
      ? false
      : process.env.TRUST_PROXY === "true" || !remoteIp || isPrivateOrLoopbackIp(remoteIp);

  if (!trustProxy && remoteIp && isValidIp(remoteIp)) {
    return remoteIp;
  }

  const cfIp = normalizeIp(firstHeader("cf-connecting-ip"));
  if (cfIp && isValidIp(cfIp)) return cfIp;

  const realIp = normalizeIp(firstHeader("x-real-ip"));
  if (realIp && isValidIp(realIp)) return realIp;

  // Walk X-Forwarded-For from right to left to select the closest non-private hop
  // appended by our reverse proxy, preventing client-prepended spoofed IPs.
  const xffParts = firstHeader("x-forwarded-for")
    .split(",")
    .map((p) => normalizeIp(p))
    .filter((p) => p && isValidIp(p));
  for (let i = xffParts.length - 1; i >= 0; i--) {
    if (!isPrivateOrLoopbackIp(xffParts[i])) {
      return xffParts[i];
    }
  }
  if (xffParts.length > 0) return xffParts[xffParts.length - 1];

  if (remoteIp && isValidIp(remoteIp)) return remoteIp;
  return "unknown";
}

/**
 * Returns the set of trusted browser origins (APP_URL + optional comma-separated ALLOWED_ORIGINS).
 */
export function allowedOrigins(): Set<string> {
  const set = new Set<string>();
  const addOrigin = (raw?: string) => {
    if (!raw) return;
    try {
      set.add(new URL(raw.trim()).origin);
    } catch {
      // ignore malformed entries
    }
  };
  addOrigin(process.env.APP_URL || "http://localhost:3000");
  addOrigin(process.env.SITE_URL);
  addOrigin(process.env.LIFE_PUBLIC_URL);
  const extra = process.env.ALLOWED_ORIGINS || "";
  for (const part of extra.split(",")) {
    addOrigin(part);
  }
  return set;
}

export function isAllowedOrigin(originHeader: unknown): boolean {
  if (typeof originHeader !== "string" || !originHeader.trim()) return false;
  try {
    const normalized = new URL(originHeader.trim()).origin;
    return allowedOrigins().has(normalized);
  } catch {
    return false;
  }
}

/**
 * Redacts API keys, database URLs, and bearer tokens from any diagnostic string.
 */
export function sanitizeLogMessage(input: unknown): string {
  const text = String(input || "");
  return text
    .replace(/mysqls?:\/\/[^\s"'`]+/gi, "mysql://[REDACTED]")
    .replace(/\b(sk-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{16,}|ghp_[A-Za-z0-9]{16,})\b/g, "[REDACTED_KEY]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .slice(0, 300);
}

/**
 * Global NestJS exception filter guaranteeing that internal SQL errors,
 * filesystem paths, environment details, and stack traces never leak to clients.
 */
@Catch()
export class SanitizedExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<{
      headersSent?: boolean;
      status(code: number): { json(body: unknown): void };
    }>();

    if (response?.headersSent) return;

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();
      if (status >= 500) {
        const msg =
          typeof payload === "object" &&
          payload !== null &&
          typeof (payload as { message?: unknown }).message === "string"
            ? (payload as { message: string }).message
            : "Hệ thống đang tạm gián đoạn. Vui lòng thử lại sau.";
        // Never leak raw SQL or internal error details even in 5xx HttpExceptions
        const safeMsg = /select |insert |update |delete |table |column |sql|enoent|econn|stack|\/home\/|c:\\/i.test(
          msg,
        )
          ? "Hệ thống đang tạm gián đoạn. Vui lòng thử lại sau."
          : msg;
        response.status(status).json({ statusCode: status, message: safeMsg });
        return;
      }
      if (typeof payload === "string") {
        response.status(status).json({ statusCode: status, message: payload });
      } else {
        response.status(status).json(payload);
      }
      return;
    }

    const code = (exception as { code?: unknown } | null)?.code;
    const safeCode =
      typeof code === "string" && /^[A-Z0-9_]{1,48}$/.test(code)
        ? code
        : "INTERNAL_ERROR";
    console.error(`[API_ERROR] ${safeCode}`);

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: "Đã xảy ra lỗi xử lý tạm thời. Vui lòng thử lại sau.",
    });
  }
}
