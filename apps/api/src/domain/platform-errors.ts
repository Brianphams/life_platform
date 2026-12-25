import { createHash, randomUUID } from "node:crypto";
import type { Database, Row } from "./database.js";
import { hasAnyAdminPermission } from "./rbac.js";
import { sanitizeLogMessage } from "./security.js";

/**
 * Polite, professional message shown to regular (non-admin) users whenever
 * an LLM / AI / TTS / STT call encounters an upstream error, timeout, or maintenance state.
 */
export const LLM_USER_MAINTENANCE_MESSAGE =
  "Hiện tại chức năng AI đang được bảo trì và nâng cấp để phục vụ bạn tốt hơn. Mong bạn thông cảm và thử lại sau ít phút.";

export type PlatformErrorSource =
  | "API_ERROR"
  | "LLM_ERROR"
  | "CLIENT_ERROR"
  | "USER_REPORT";

export type PlatformErrorSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

export type PlatformErrorStatus =
  | "OPEN"
  | "INVESTIGATING"
  | "RESOLVED"
  | "IGNORED";

export interface PlatformErrorInput {
  source: PlatformErrorSource;
  severity?: PlatformErrorSeverity;
  errorCode: string;
  title: string;
  message: string;
  routePath?: string | null;
  httpMethod?: string | null;
  httpStatus?: number | null;
  provider?: string | null;
  model?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  context?: Record<string, unknown> | null;
}

export interface PlatformErrorRecord {
  id: string;
  referenceCode: string;
  fingerprint: string;
  source: PlatformErrorSource;
  severity: PlatformErrorSeverity;
  status: PlatformErrorStatus;
  errorCode: string;
  title: string;
  message: string;
  routePath: string | null;
  httpMethod: string | null;
  httpStatus: number | null;
  provider: string | null;
  model: string | null;
  context: Record<string, unknown> | null;
  occurrenceCount: number;
  lastUserId: string | null;
  lastUserEmail: string | null;
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
}

const LLM_ROUTE_PATTERNS = [
  /^\/api\/v1\/interview\//i,
  /^\/api\/v1\/career-edu\//i,
  /^\/api\/v1\/cv-studio\//i,
  /^\/api\/v1\/ai\//i,
  /^\/api\/v1\/companies\/[^/]+\/ask/i,
  /^\/api\/v1\/applications\/[^/]+\/(?:ai-screen|rescreen)/i,
  /^\/api\/v1\/jobs\/[^/]+\/ai-screen-batch/i,
  /^\/api\/v1\/onboarding\/[^/]+\/ask/i,
];

const LLM_MESSAGE_RE =
  /\b(?:openai|gemini|anthropic|llm|tts|stt|gpt-|langfuse|no_api_key|no_audio_provider|model_not_found|rate_limit_exceeded)\b/i;

export function isAdminActorLike(user: Row | null | undefined): boolean {
  if (!user) return false;
  if (String(user.role || "").toUpperCase() === "ADMIN") return true;
  return hasAnyAdminPermission(user);
}

/**
 * Returns technical diagnostic message ONLY for Admins;
 * regular users always receive the polite maintenance quote.
 */
export function formatLlmMessageForActor(
  user: Row | null | undefined,
  adminDiagnosticMessage: string,
  politeFallback = LLM_USER_MAINTENANCE_MESSAGE,
): string {
  if (isAdminActorLike(user)) {
    return sanitizeLogMessage(adminDiagnosticMessage || politeFallback);
  }
  return politeFallback;
}

export function isLlmRelatedRoute(routePath?: string | null): boolean {
  if (!routePath) return false;
  return LLM_ROUTE_PATTERNS.some((re) => re.test(routePath));
}

export function isLlmRelatedError(
  message: string,
  routePath?: string | null,
): boolean {
  return isLlmRelatedRoute(routePath) || LLM_MESSAGE_RE.test(message || "");
}

function cleanShort(raw: unknown, maxLen: number): string | null {
  if (raw == null) return null;
  const s = sanitizeLogMessage(String(raw)).replace(/[\r\n\t]+/g, " ").trim();
  return s ? s.slice(0, maxLen) : null;
}

function sanitizeContext(
  ctx: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!ctx || typeof ctx !== "object") return null;
  const out: Record<string, unknown> = {};
  const SENSITIVE_KEY_RE =
    /(password|secret|token|cookie|authorization|apikey|api_key|private_key)/i;
  let count = 0;
  for (const [k, v] of Object.entries(ctx)) {
    if (count >= 16) break;
    const key = String(k).replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 48);
    if (!key || SENSITIVE_KEY_RE.test(key)) continue;
    if (v == null) continue;
    if (typeof v === "number" || typeof v === "boolean") {
      out[key] = v;
      count++;
    } else if (typeof v === "string") {
      out[key] = sanitizeLogMessage(v).slice(0, 500);
      count++;
    } else if (Array.isArray(v)) {
      out[key] = v
        .slice(0, 8)
        .map((item) => sanitizeLogMessage(String(item ?? "")).slice(0, 120));
      count++;
    }
  }
  return Object.keys(out).length ? out : null;
}

export function computeErrorFingerprint(input: {
  source: PlatformErrorSource;
  errorCode: string;
  routePath?: string | null;
  provider?: string | null;
  title?: string;
}): string {
  // USER_REPORT entries stay distinct per submission so user reports don't overwrite each other
  if (input.source === "USER_REPORT") {
    return createHash("sha256")
      .update(`USER_REPORT|${randomUUID()}`)
      .digest("hex");
  }
  const normalizedRoute = String(input.routePath || "")
    .split("?")[0]
    .replace(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/gi, ":id")
    .replace(/\/\d+/g, "/:n")
    .slice(0, 140);
  const rawKey = [
    input.source,
    String(input.errorCode || "ERR").toUpperCase().slice(0, 64),
    normalizedRoute,
    String(input.provider || "").toLowerCase().slice(0, 32),
    String(input.title || "").slice(0, 80),
  ].join("|");
  return createHash("sha256").update(rawKey).digest("hex");
}

function makeReferenceCode(id: string): string {
  return `ERR-${id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

let boundDb: Database | null = null;
const memoryRing: PlatformErrorRecord[] = [];

export function bindPlatformErrorDb(db: Database): void {
  boundDb = db;
}

function pushMemoryRing(rec: PlatformErrorRecord) {
  const existingIdx = memoryRing.findIndex((r) => r.fingerprint === rec.fingerprint);
  if (existingIdx >= 0) {
    const prev = memoryRing[existingIdx];
    memoryRing.splice(existingIdx, 1);
    memoryRing.unshift({
      ...prev,
      ...rec,
      id: prev.id,
      referenceCode: prev.referenceCode,
      occurrenceCount: prev.occurrenceCount + 1,
      firstSeenAt: prev.firstSeenAt,
      status: prev.status === "RESOLVED" ? "OPEN" : prev.status,
    });
  } else {
    memoryRing.unshift(rec);
    if (memoryRing.length > 100) memoryRing.length = 100;
  }
}

export function getMemoryErrorRing(): PlatformErrorRecord[] {
  return [...memoryRing];
}

/**
 * Records any backend, LLM, client JS, or user-reported error into `platform_error_logs`
 * with Sentry-style fingerprint deduplication and secret/PII scrubbing. Never throws.
 */
export async function recordPlatformError(
  input: PlatformErrorInput,
  dbOverride?: Database | null,
): Promise<{ id: string; referenceCode: string }> {
  const id = randomUUID();
  const referenceCode = makeReferenceCode(id);
  const nowIso = new Date().toISOString();
  const errorCode =
    String(input.errorCode || "UNKNOWN_ERROR")
      .replace(/[^A-Za-z0-9_.:-]/g, "_")
      .slice(0, 80) || "UNKNOWN_ERROR";
  const title = cleanShort(input.title || errorCode, 220) || errorCode;
  const message = sanitizeLogMessage(input.message || title).slice(0, 2000);
  const routePath = cleanShort(input.routePath, 220);
  const httpMethod = cleanShort(input.httpMethod, 12)?.toUpperCase() || null;
  const httpStatus =
    typeof input.httpStatus === "number" &&
    Number.isFinite(input.httpStatus) &&
    input.httpStatus >= 100 &&
    input.httpStatus <= 599
      ? Math.round(input.httpStatus)
      : null;
  const provider = cleanShort(input.provider, 64);
  const model = cleanShort(input.model, 80);
  const severity: PlatformErrorSeverity =
    input.severity ||
    (input.source === "API_ERROR"
      ? "HIGH"
      : input.source === "LLM_ERROR"
        ? "HIGH"
        : input.source === "USER_REPORT"
          ? "MEDIUM"
          : "MEDIUM");
  const context = sanitizeContext(input.context);
  const fingerprint = computeErrorFingerprint({
    source: input.source,
    errorCode,
    routePath,
    provider,
    title,
  });

  const memRec: PlatformErrorRecord = {
    id,
    referenceCode,
    fingerprint,
    source: input.source,
    severity,
    status: "OPEN",
    errorCode,
    title,
    message,
    routePath,
    httpMethod,
    httpStatus,
    provider,
    model,
    context,
    occurrenceCount: 1,
    lastUserId: cleanShort(input.userId, 36),
    lastUserEmail: cleanShort(input.userEmail, 255),
    resolutionNote: null,
    resolvedBy: null,
    resolvedAt: null,
    firstSeenAt: nowIso,
    lastSeenAt: nowIso,
  };
  pushMemoryRing(memRec);

  const db = dbOverride ?? boundDb;
  if (!db) return { id, referenceCode };

  try {
    await db.run(
      `INSERT INTO platform_error_logs
       (id, fingerprint, source, severity, status, error_code, title, message,
        route_path, http_method, http_status, provider, model, context_json,
        occurrence_count, last_user_id, last_user_email, first_seen_at, last_seen_at)
       VALUES (?, ?, ?, ?, 'OPEN', ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE
         occurrence_count = occurrence_count + 1,
         last_seen_at = UTC_TIMESTAMP(3),
         message = VALUES(message),
         http_status = COALESCE(VALUES(http_status), http_status),
         provider = COALESCE(VALUES(provider), provider),
         model = COALESCE(VALUES(model), model),
         context_json = COALESCE(VALUES(context_json), context_json),
         last_user_id = COALESCE(VALUES(last_user_id), last_user_id),
         last_user_email = COALESCE(VALUES(last_user_email), last_user_email),
         status = CASE WHEN status = 'RESOLVED' THEN 'OPEN' ELSE status END`,
      [
        id,
        fingerprint,
        input.source,
        severity,
        errorCode,
        title,
        message,
        routePath,
        httpMethod,
        httpStatus,
        provider,
        model,
        context ? JSON.stringify(context) : null,
        memRec.lastUserId,
        memRec.lastUserEmail,
      ],
    );
    const existing = await db
      .one("SELECT id FROM platform_error_logs WHERE fingerprint=? LIMIT 1", [fingerprint])
      .catch(() => null);
    const persistedId = String(existing?.id || id);
    return { id: persistedId, referenceCode: makeReferenceCode(persistedId) };
  } catch {
    return { id, referenceCode };
  }
}

export function mapErrorRow(row: Row): PlatformErrorRecord {
  let ctx: Record<string, unknown> | null = null;
  if (row.context_json != null) {
    if (typeof row.context_json === "string") {
      try {
        ctx = JSON.parse(row.context_json) as Record<string, unknown>;
      } catch {
        ctx = null;
      }
    } else if (typeof row.context_json === "object") {
      ctx = row.context_json as Record<string, unknown>;
    }
  }
  const toIso = (v: unknown) => {
    if (!v) return null;
    if (v instanceof Date) return v.toISOString();
    const s = String(v);
    return s.includes("T") ? s : s.replace(" ", "T") + "Z";
  };
  const id = String(row.id || "");
  return {
    id,
    referenceCode: makeReferenceCode(id),
    fingerprint: String(row.fingerprint || ""),
    source: (row.source || "API_ERROR") as PlatformErrorSource,
    severity: (row.severity || "MEDIUM") as PlatformErrorSeverity,
    status: (row.status || "OPEN") as PlatformErrorStatus,
    errorCode: String(row.error_code || "UNKNOWN_ERROR"),
    title: String(row.title || ""),
    message: String(row.message || ""),
    routePath: row.route_path ? String(row.route_path) : null,
    httpMethod: row.http_method ? String(row.http_method) : null,
    httpStatus: row.http_status != null ? Number(row.http_status) : null,
    provider: row.provider ? String(row.provider) : null,
    model: row.model ? String(row.model) : null,
    context: ctx,
    occurrenceCount: Number(row.occurrence_count || 1),
    lastUserId: row.last_user_id ? String(row.last_user_id) : null,
    lastUserEmail: row.last_user_email ? String(row.last_user_email) : null,
    resolutionNote: row.resolution_note ? String(row.resolution_note) : null,
    resolvedBy: row.resolved_by ? String(row.resolved_by) : null,
    resolvedAt: toIso(row.resolved_at),
    firstSeenAt: toIso(row.first_seen_at) || new Date().toISOString(),
    lastSeenAt: toIso(row.last_seen_at) || new Date().toISOString(),
  };
}
