import {
  createHash,
  createPublicKey,
  randomBytes,
  verify as cryptoVerify,
  type JsonWebKey as CryptoJsonWebKey,
} from "node:crypto";
import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import { Database, type Row } from "./database.js";
import { decryptSecret, encryptSecret } from "./security.js";

const GOOGLE_OAUTH_SETTING_KEY = "google_oauth_config";
const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_JWKS_ENDPOINT = "https://www.googleapis.com/oauth2/v3/certs";

type StoredGoogleOAuth = {
  enabled: boolean;
  clientId: string;
  clientSecretEncrypted?: string;
  updatedAt?: string;
};

export type ResolvedGoogleOAuthConfig = {
  enabled: boolean;
  configured: boolean;
  source: "env" | "db" | "none";
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
};

export type GoogleVerifiedProfile = {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture: string | null;
};

let oauthTableEnsured = false;
let jwksCache: { fetchedAt: number; keys: Array<Record<string, unknown>> } | null = null;

export async function ensureOAuthAccountsTable(db: Database): Promise<void> {
  if (oauthTableEnsured) return;
  await db
    .run(
      `CREATE TABLE IF NOT EXISTS \`oauth_accounts\` (
        \`id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`user_id\` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`provider\` VARCHAR(32) NOT NULL,
        \`provider_account_id\` VARCHAR(191) NOT NULL,
        \`email\` VARCHAR(255) NULL,
        \`avatar_url\` VARCHAR(512) NULL,
        \`created_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`oauth_accounts_provider_sub_uq\` (\`provider\`, \`provider_account_id\`),
        KEY \`oauth_accounts_user_idx\` (\`user_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    )
    .catch(() => {});
  oauthTableEnsured = true;
}

function maskSecret(val: string): string {
  const clean = String(val || "").trim();
  if (!clean) return "";
  if (clean.length <= 10) return "••••••••";
  return `${clean.slice(0, 6)}••••••••${clean.slice(-4)}`;
}

export function resolveGoogleCallbackUrl(): string {
  const override = (process.env.GOOGLE_CALLBACK_URL || "").trim();
  if (override) return override;
  const origin = new URL(process.env.APP_URL || "http://localhost:3000").origin;
  return `${origin}/api/v1/auth/google/callback`;
}

async function loadGoogleOAuthFromDb(db: Database): Promise<Partial<StoredGoogleOAuth>> {
  try {
    const row = await db.one(
      "SELECT setting_value AS val FROM platform_settings WHERE setting_key=? LIMIT 1",
      [GOOGLE_OAUTH_SETTING_KEY],
    );
    if (!row?.val) return {};
    const parsed = typeof row.val === "string" ? JSON.parse(row.val) : (row.val as Row);
    return parsed && typeof parsed === "object" ? (parsed as Partial<StoredGoogleOAuth>) : {};
  } catch {
    return {};
  }
}

export async function resolveGoogleOAuthConfig(
  db: Database,
): Promise<ResolvedGoogleOAuthConfig> {
  const dbCfg = await loadGoogleOAuthFromDb(db);
  const envClientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const envSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();

  const dbClientId = String(dbCfg.clientId || "").trim();
  const dbSecret = decryptSecret(dbCfg.clientSecretEncrypted || "");

  const useEnv = Boolean(envClientId && envSecret);
  const clientId = useEnv ? envClientId : dbClientId;
  const clientSecret = useEnv ? envSecret : dbSecret;
  const enabled = useEnv ? true : dbCfg.enabled !== false;
  const configured = Boolean(enabled && clientId && clientSecret);

  return {
    enabled,
    configured,
    source: useEnv ? "env" : configured ? "db" : "none",
    clientId,
    clientSecret,
    callbackUrl: resolveGoogleCallbackUrl(),
  };
}

export async function getPublicGoogleOAuthConfig(db: Database) {
  const dbCfg = await loadGoogleOAuthFromDb(db);
  const resolved = await resolveGoogleOAuthConfig(db);
  return {
    enabled: resolved.enabled,
    configured: resolved.configured,
    source: resolved.source,
    clientId: resolved.clientId,
    hasClientSecret: Boolean(resolved.clientSecret),
    clientSecretMasked: resolved.clientSecret ? maskSecret(resolved.clientSecret) : "",
    callbackUrl: resolved.callbackUrl,
    updatedAt: dbCfg.updatedAt || null,
  };
}

export async function saveGoogleOAuthConfig(
  db: Database,
  input: {
    enabled?: boolean;
    clientId?: string;
    clientSecret?: string;
    clearClientSecret?: boolean;
  },
  actorId: string,
) {
  const existing = await loadGoogleOAuthFromDb(db);
  const next: StoredGoogleOAuth = {
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : existing.enabled !== false,
    clientId: String(input.clientId ?? existing.clientId ?? "").trim().slice(0, 240),
    clientSecretEncrypted: input.clearClientSecret
      ? ""
      : input.clientSecret && input.clientSecret.trim()
        ? encryptSecret(input.clientSecret.trim())
        : existing.clientSecretEncrypted || "",
    updatedAt: new Date().toISOString(),
  };
  await db.run(
    `INSERT INTO platform_settings (setting_key, setting_value, updated_by, updated_at)
     VALUES (?, ?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value), updated_by=VALUES(updated_by), updated_at=UTC_TIMESTAMP(3)`,
    [GOOGLE_OAUTH_SETTING_KEY, JSON.stringify(next), actorId],
  );
  return getPublicGoogleOAuthConfig(db);
}

export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function sanitizePostLoginRedirect(rawNext: unknown): string {
  if (typeof rawNext !== "string") return "/feed";
  const trimmed = rawNext.trim();
  if (
    !trimmed ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    trimmed.startsWith("/auth/")
  ) {
    return "/feed";
  }
  return trimmed.slice(0, 240);
}

export function buildGoogleAuthorizeUrl(params: {
  clientId: string;
  callbackUrl: string;
  state: string;
  nonce: string;
  codeChallenge: string;
}): string {
  const url = new URL(GOOGLE_AUTH_ENDPOINT);
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.callbackUrl);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", params.state);
  url.searchParams.set("nonce", params.nonce);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export function encodeOAuthTxCookie(payload: {
  state: string;
  nonce: string;
  verifier: string;
  next: string;
  exp: number;
}): string {
  return encryptSecret(JSON.stringify(payload));
}

export function decodeOAuthTxCookie(raw: string | undefined): {
  state: string;
  nonce: string;
  verifier: string;
  next: string;
  exp: number;
} | null {
  if (!raw) return null;
  try {
    const plain = decryptSecret(raw);
    if (!plain) return null;
    const parsed = JSON.parse(plain) as Record<string, unknown>;
    if (
      typeof parsed.state !== "string" ||
      typeof parsed.nonce !== "string" ||
      typeof parsed.verifier !== "string" ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return {
      state: parsed.state,
      nonce: parsed.nonce,
      verifier: parsed.verifier,
      next: sanitizePostLoginRedirect(parsed.next),
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

async function fetchGoogleJwks(forceRefresh = false): Promise<Array<Record<string, unknown>>> {
  if (!forceRefresh && jwksCache && Date.now() - jwksCache.fetchedAt < 3_600_000) {
    return jwksCache.keys;
  }
  const res = await fetch(GOOGLE_JWKS_ENDPOINT, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new ServiceUnavailableException("Không thể tải khóa công khai xác thực Google.");
  }
  const body = (await res.json()) as { keys?: Array<Record<string, unknown>> };
  const keys = Array.isArray(body.keys) ? body.keys : [];
  jwksCache = { fetchedAt: Date.now(), keys };
  return keys;
}

/**
 * Cryptographically verifies a Google OIDC RS256 ID token against Google JWKS
 * (or injected JWKS for deterministic unit testing).
 */
export async function verifyGoogleIdToken(
  idToken: string,
  expectedClientId: string,
  expectedNonce: string,
  jwksOverride?: Array<Record<string, unknown>>,
): Promise<GoogleVerifiedProfile> {
  const parts = String(idToken || "").split(".");
  if (parts.length !== 3) {
    throw new BadRequestException("Google ID Token không đúng định dạng.");
  }
  const [headerB64, payloadB64, sigB64] = parts;
  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8"));
    payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    throw new BadRequestException("Không thể giải mã Google ID Token.");
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string") {
    throw new BadRequestException("Thuật toán chữ ký Google không được hỗ trợ.");
  }

  let keys = jwksOverride || (await fetchGoogleJwks(false));
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk && !jwksOverride) {
    keys = await fetchGoogleJwks(true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) {
    throw new BadRequestException("Không tìm thấy khóa công khai Google phù hợp.");
  }

  const publicKey = createPublicKey({
    key: jwk as CryptoJsonWebKey,
    format: "jwk",
  });
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, "utf8");
  const signature = Buffer.from(sigB64, "base64url");
  const signatureValid = cryptoVerify("RSA-SHA256", signingInput, publicKey, signature);
  if (!signatureValid) {
    throw new BadRequestException("Chữ ký Google ID Token không hợp lệ.");
  }

  const iss = String(payload.iss || "");
  if (iss !== "https://accounts.google.com" && iss !== "accounts.google.com") {
    throw new BadRequestException("Nhà phát hành Google ID Token không hợp lệ.");
  }
  if (String(payload.aud || "") !== expectedClientId) {
    throw new BadRequestException("Google Client ID không khớp.");
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp <= nowSec - 30) {
    throw new BadRequestException("Phiên đăng nhập Google đã hết hạn.");
  }
  if (expectedNonce && String(payload.nonce || "") !== expectedNonce) {
    throw new BadRequestException("Mã bảo vệ nonce Google không khớp.");
  }

  const sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const emailVerified = payload.email_verified === true || payload.email_verified === "true";
  if (!sub || !email || !emailVerified) {
    throw new BadRequestException("Tài khoản Google chưa xác minh địa chỉ email.");
  }

  const picture =
    typeof payload.picture === "string" && /^https:\/\//i.test(payload.picture)
      ? payload.picture.slice(0, 500)
      : null;

  return {
    sub,
    email,
    emailVerified,
    name:
      typeof payload.name === "string" && payload.name.trim()
        ? payload.name.trim().slice(0, 80)
        : email.split("@")[0],
    picture,
  };
}

export async function exchangeGoogleCodeForProfile(params: {
  code: string;
  codeVerifier: string;
  expectedNonce: string;
  config: ResolvedGoogleOAuthConfig;
}): Promise<GoogleVerifiedProfile> {
  const form = new URLSearchParams({
    code: params.code,
    client_id: params.config.clientId,
    client_secret: params.config.clientSecret,
    redirect_uri: params.config.callbackUrl,
    grant_type: "authorization_code",
    code_verifier: params.codeVerifier,
  });

  const tokenRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
    signal: AbortSignal.timeout(12_000),
  });
  const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
    id_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!tokenRes.ok || !tokenJson.id_token) {
    throw new BadRequestException(
      tokenJson.error_description || "Không thể xác thực mã đăng nhập từ Google.",
    );
  }

  return verifyGoogleIdToken(
    tokenJson.id_token,
    params.config.clientId,
    params.expectedNonce,
  );
}
