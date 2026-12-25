import { randomUUID } from "node:crypto";
import type { Database } from "./database.js";
import { scrubPii } from "./ai-guardrails.js";
import { decryptSecret, encryptSecret } from "./security.js";

export type LangfuseRuntimeConfig = {
  enabled: boolean;
  publicKey: string;
  secretKey: string;
  baseUrl: string;
  environment: string;
  sampleCacheHits: boolean;
  source: "admin-db" | "env" | "unconfigured";
};

export type LangfusePublicConfig = {
  enabled: boolean;
  configured: boolean;
  baseUrl: string;
  environment: string;
  sampleCacheHits: boolean;
  publicKeyMasked: string | null;
  hasSecretKey: boolean;
  source: "admin-db" | "env" | "unconfigured";
  stats: {
    enqueued: number;
    flushed: number;
    dropped: number;
    lastFlushAt: string | null;
    lastError: string | null;
  };
};

type StoredLangfuseSlot = {
  enabled?: boolean;
  publicKey?: string;
  secretKey?: string;
  baseUrl?: string;
  environment?: string;
  sampleCacheHits?: boolean;
  updatedAt?: string;
};

type LangfuseEventEnvelope = {
  id: string;
  type: "trace-create" | "generation-create" | "event-create";
  timestamp: string;
  body: Record<string, unknown>;
};

const ALLOWED_BASE_URL_RE = /^https?:\/\/[a-z0-9.-]+(?::\d{2,5})?(?:\/[^\s]*)?$/i;
const DEFAULT_LANGFUSE_BASE_URL = "https://cloud.langfuse.com";

let cachedDbSlot: { loadedAt: number; data: StoredLangfuseSlot } | null = null;
const eventQueue: LangfuseEventEnvelope[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushInFlight = false;

const telemetry = {
  enqueued: 0,
  flushed: 0,
  dropped: 0,
  lastFlushAt: null as string | null,
  lastError: null as string | null,
};

function maskKey(val: string): string | null {
  const clean = String(val || "").trim();
  if (!clean) return null;
  if (clean.length <= 12) return "••••••••";
  return `${clean.slice(0, 8)}••••••••${clean.slice(-4)}`;
}

export function sanitizeLangfuseBaseUrl(raw: unknown): string {
  const val = String(raw || "").trim().replace(/\/+$/, "");
  if (!val) return DEFAULT_LANGFUSE_BASE_URL;
  if (!ALLOWED_BASE_URL_RE.test(val)) return DEFAULT_LANGFUSE_BASE_URL;
  try {
    const parsed = new URL(val);
    if (!["https:", "http:"].includes(parsed.protocol)) return DEFAULT_LANGFUSE_BASE_URL;
    // Block cloud metadata IP SSRF even from admin input
    if (parsed.hostname === "169.254.169.254" || parsed.hostname === "metadata.google.internal") {
      return DEFAULT_LANGFUSE_BASE_URL;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, "");
  } catch {
    return DEFAULT_LANGFUSE_BASE_URL;
  }
}

function decodeSlot(raw: StoredLangfuseSlot): StoredLangfuseSlot {
  const out: StoredLangfuseSlot = { ...raw };
  if (typeof out.secretKey === "string" && out.secretKey) {
    out.secretKey = decryptSecret(out.secretKey);
  }
  return out;
}

function encodeSlot(slot: StoredLangfuseSlot): StoredLangfuseSlot {
  const out: StoredLangfuseSlot = { ...slot };
  const canEncrypt = (process.env.AUTH_SECRET || "").length >= 32;
  if (out.secretKey && canEncrypt) {
    out.secretKey = encryptSecret(out.secretKey);
  }
  return out;
}

export async function hydrateLangfuseConfigFromDb(db: Database): Promise<void> {
  try {
    const row = await db.one(
      "SELECT setting_value FROM platform_settings WHERE setting_key='langfuse_runtime_config' LIMIT 1",
    );
    if (!row?.setting_value) return;
    const parsed =
      typeof row.setting_value === "string"
        ? JSON.parse(row.setting_value)
        : row.setting_value;
    if (parsed && typeof parsed === "object") {
      cachedDbSlot = {
        loadedAt: Date.now(),
        data: decodeSlot(parsed as StoredLangfuseSlot),
      };
    }
  } catch {
    // Non-fatal fallback to env vars
  }
}

export function getActiveLangfuseConfig(): LangfuseRuntimeConfig {
  const slot = cachedDbSlot?.data || {};
  const hasSlotKeys = Boolean(slot.publicKey?.trim() && slot.secretKey?.trim());
  const envPk = process.env.LANGFUSE_PUBLIC_KEY?.trim() || "";
  const envSk = process.env.LANGFUSE_SECRET_KEY?.trim() || "";
  const hasEnvKeys = Boolean(envPk && envSk);

  const publicKey = slot.publicKey?.trim() || envPk;
  const secretKey = slot.secretKey?.trim() || envSk;
  const baseUrl = sanitizeLangfuseBaseUrl(
    slot.baseUrl || process.env.LANGFUSE_BASE_URL || DEFAULT_LANGFUSE_BASE_URL,
  );
  const environment =
    String(slot.environment || process.env.LANGFUSE_ENV || process.env.NODE_ENV || "production")
      .trim()
      .slice(0, 40) || "production";
  const sampleCacheHits =
    slot.sampleCacheHits !== undefined
      ? Boolean(slot.sampleCacheHits)
      : process.env.LANGFUSE_TRACE_CACHE_HITS !== "false";

  const explicitlyDisabled =
    slot.enabled === false || process.env.LANGFUSE_ENABLED === "false";
  const enabled = !explicitlyDisabled && Boolean(publicKey && secretKey);

  const source: LangfuseRuntimeConfig["source"] = hasSlotKeys
    ? "admin-db"
    : hasEnvKeys
      ? "env"
      : "unconfigured";

  return {
    enabled,
    publicKey,
    secretKey,
    baseUrl,
    environment,
    sampleCacheHits,
    source,
  };
}

export function getPublicLangfuseConfig(): LangfusePublicConfig {
  const active = getActiveLangfuseConfig();
  return {
    enabled: active.enabled,
    configured: Boolean(active.publicKey && active.secretKey),
    baseUrl: active.baseUrl,
    environment: active.environment,
    sampleCacheHits: active.sampleCacheHits,
    publicKeyMasked: maskKey(active.publicKey),
    hasSecretKey: Boolean(active.secretKey),
    source: active.source,
    stats: { ...telemetry },
  };
}

export async function updateLangfuseConfig(
  db: Database,
  input: {
    enabled?: boolean;
    publicKey?: string;
    secretKey?: string;
    clearSecretKey?: boolean;
    baseUrl?: string;
    environment?: string;
    sampleCacheHits?: boolean;
  },
  updatedBy?: string | null,
): Promise<LangfusePublicConfig> {
  await hydrateLangfuseConfigFromDb(db);
  const prev = cachedDbSlot?.data || {};
  const next: StoredLangfuseSlot = {
    ...prev,
    ...(input.enabled !== undefined ? { enabled: Boolean(input.enabled) } : {}),
    ...(typeof input.publicKey === "string" && input.publicKey.trim()
      ? { publicKey: input.publicKey.trim().slice(0, 200) }
      : {}),
    ...(input.clearSecretKey
      ? { secretKey: "" }
      : typeof input.secretKey === "string" && input.secretKey.trim()
        ? { secretKey: input.secretKey.trim().slice(0, 300) }
        : {}),
    ...(typeof input.baseUrl === "string" && input.baseUrl.trim()
      ? { baseUrl: sanitizeLangfuseBaseUrl(input.baseUrl) }
      : {}),
    ...(typeof input.environment === "string" && input.environment.trim()
      ? { environment: input.environment.trim().slice(0, 40) }
      : {}),
    ...(input.sampleCacheHits !== undefined
      ? { sampleCacheHits: Boolean(input.sampleCacheHits) }
      : {}),
    updatedAt: new Date().toISOString(),
  };

  cachedDbSlot = { loadedAt: Date.now(), data: next };
  const encoded = encodeSlot(next);
  await db.run(
    `INSERT INTO platform_settings (setting_key, setting_value, updated_by, updated_at)
     VALUES ('langfuse_runtime_config', ?, ?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value), updated_by=VALUES(updated_by), updated_at=UTC_TIMESTAMP(3)`,
    [JSON.stringify(encoded), updatedBy || null],
  );
  return getPublicLangfuseConfig();
}

export function sanitizeTraceText(text: unknown, maxLen = 2000): string {
  if (typeof text !== "string" || !text.trim()) return "";
  return scrubPii(text).scrubbed.slice(0, maxLen);
}

function estimateCostUsd(model: string, tokensIn: number, tokensOut: number): number {
  const m = model.toLowerCase();
  let inRate = 0.15;
  let outRate = 0.6;
  if (m.includes("flash-lite")) {
    inRate = 0.1;
    outRate = 0.4;
  } else if (m.includes("gpt-5.6-luna")) {
    inRate = 0.2;
    outRate = 0.8;
  } else if (m.includes("gpt-5.4-mini")) {
    inRate = 0.3;
    outRate = 1.2;
  } else if (m.includes("gpt-5.4") || m.includes("claude")) {
    inRate = 1.5;
    outRate = 6.0;
  }
  return Math.round(((tokensIn * inRate + tokensOut * outRate) / 1_000_000) * 1e7) / 1e7;
}

function scheduleFlush(): void {
  if (flushTimer || eventQueue.length === 0) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushLangfuseQueue();
  }, 2500);
  if (typeof (flushTimer as any)?.unref === "function") {
    (flushTimer as any).unref();
  }
}

export async function flushLangfuseQueue(): Promise<boolean> {
  if (flushInFlight || eventQueue.length === 0) return true;
  const cfg = getActiveLangfuseConfig();
  if (!cfg.enabled) {
    eventQueue.length = 0;
    return false;
  }
  flushInFlight = true;
  const batch = eventQueue.splice(0, 25);
  try {
    const auth = Buffer.from(`${cfg.publicKey}:${cfg.secretKey}`).toString("base64");
    const res = await fetch(`${cfg.baseUrl}/api/public/ingestion`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${auth}`,
      },
      body: JSON.stringify({ batch }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      telemetry.dropped += batch.length;
      telemetry.lastError = `HTTP ${res.status}`;
      return false;
    }
    telemetry.flushed += batch.length;
    telemetry.lastFlushAt = new Date().toISOString();
    telemetry.lastError = null;
    return true;
  } catch (err) {
    telemetry.dropped += batch.length;
    telemetry.lastError = err instanceof Error ? err.message.slice(0, 120) : "Network error";
    return false;
  } finally {
    flushInFlight = false;
    if (eventQueue.length > 0) scheduleFlush();
  }
}

/**
 * Records a PII-scrubbed LLM Generation or Cache-Hit Trace into Langfuse asynchronously.
 * Safe no-op when Langfuse is disabled or unconfigured.
 */
export function recordLangfuseGeneration(params: {
  traceName: string;
  provider: string;
  model: string;
  inputPreview?: string;
  outputPreview?: string;
  tokensIn?: number;
  tokensOut?: number;
  startedAtMs: number;
  endedAtMs?: number;
  userId?: string | null;
  sessionId?: string | null;
  cached?: boolean;
  cacheLayer?: string;
  level?: "DEBUG" | "DEFAULT" | "WARNING" | "ERROR";
  statusMessage?: string;
  tags?: string[];
  metadata?: Record<string, unknown>;
}): void {
  const cfg = getActiveLangfuseConfig();
  if (!cfg.enabled) return;
  if (params.cached && !cfg.sampleCacheHits) return;
  if (eventQueue.length > 300) {
    telemetry.dropped += 1;
    return;
  }

  const traceId = randomUUID();
  const genId = randomUUID();
  const endMs = params.endedAtMs || Date.now();
  const startIso = new Date(params.startedAtMs).toISOString();
  const endIso = new Date(endMs).toISOString();
  const tokensIn = Math.max(0, Number(params.tokensIn || 0));
  const tokensOut = Math.max(0, Number(params.tokensOut || 0));
  const tags = [
    "hmb-life",
    cfg.environment,
    params.provider,
    params.cached ? `cache:${params.cacheLayer || "hit"}` : "live-llm",
    ...(params.tags || []),
  ].slice(0, 12);

  const safeInput = sanitizeTraceText(params.inputPreview, 1600);
  const safeOutput = sanitizeTraceText(params.outputPreview, 1600);

  eventQueue.push(
    {
      id: randomUUID(),
      type: "trace-create",
      timestamp: startIso,
      body: {
        id: traceId,
        name: params.traceName.slice(0, 100),
        timestamp: startIso,
        userId: params.userId ? String(params.userId).slice(0, 64) : undefined,
        sessionId: params.sessionId ? String(params.sessionId).slice(0, 80) : undefined,
        tags,
        environment: cfg.environment,
        input: safeInput || undefined,
        output: safeOutput || undefined,
        metadata: {
          ...(params.metadata || {}),
          provider: params.provider,
          cached: Boolean(params.cached),
          cacheLayer: params.cacheLayer || null,
          latencyMs: Math.max(0, endMs - params.startedAtMs),
        },
      },
    },
    {
      id: randomUUID(),
      type: "generation-create",
      timestamp: endIso,
      body: {
        id: genId,
        traceId,
        name: `${params.traceName}:generation`.slice(0, 100),
        startTime: startIso,
        endTime: endIso,
        model: params.model,
        input: safeInput || undefined,
        output: safeOutput || undefined,
        level: params.level || "DEFAULT",
        statusMessage: params.statusMessage?.slice(0, 200),
        usage: {
          input: tokensIn,
          output: tokensOut,
          total: tokensIn + tokensOut,
          unit: "TOKENS",
          totalCost: params.cached ? 0 : estimateCostUsd(params.model, tokensIn, tokensOut),
        },
        metadata: {
          provider: params.provider,
          cached: Boolean(params.cached),
          cacheLayer: params.cacheLayer || null,
        },
      },
    },
  );
  telemetry.enqueued += 2;
  if (eventQueue.length >= 16) {
    void flushLangfuseQueue();
  } else {
    scheduleFlush();
  }
}

/**
 * Sends a single lightweight diagnostic trace to Langfuse so Admin can verify keys in 1 click.
 */
export async function testLangfuseConnection(
  db: Database,
  adminUserId?: string,
): Promise<{ ok: boolean; status: number; message: string; baseUrl: string }> {
  await hydrateLangfuseConfigFromDb(db);
  const cfg = getActiveLangfuseConfig();
  if (!cfg.publicKey || !cfg.secretKey) {
    return {
      ok: false,
      status: 400,
      baseUrl: cfg.baseUrl,
      message: "Chưa nhập Public Key hoặc Secret Key của Langfuse.",
    };
  }

  const nowIso = new Date().toISOString();
  const traceId = randomUUID();
  const payload = {
    batch: [
      {
        id: randomUUID(),
        type: "trace-create",
        timestamp: nowIso,
        body: {
          id: traceId,
          name: "hmb-life-connection-check",
          timestamp: nowIso,
          userId: adminUserId || "admin",
          environment: cfg.environment,
          tags: ["hmb-life", "healthcheck"],
          input: "Admin 1-click Langfuse verification ping",
          output: "OK",
          metadata: { source: "admin-panel" },
        },
      },
    ],
  };

  try {
    const auth = Buffer.from(`${cfg.publicKey}:${cfg.secretKey}`).toString("base64");
    const res = await fetch(`${cfg.baseUrl}/api/public/ingestion`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${auth}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok || res.status === 207) {
      telemetry.flushed += 1;
      telemetry.lastFlushAt = nowIso;
      telemetry.lastError = null;
      return {
        ok: true,
        status: res.status,
        baseUrl: cfg.baseUrl,
        message: `Kết nối Langfuse thành công! Đã ghi trace kiểm thử (${traceId.slice(0, 8)}…) tại ${cfg.baseUrl}.`,
      };
    }
    const text = await res.text().catch(() => "");
    telemetry.lastError = `HTTP ${res.status}`;
    return {
      ok: false,
      status: res.status,
      baseUrl: cfg.baseUrl,
      message: `Langfuse từ chối kết nối (HTTP ${res.status}). Hãy kiểm tra lại Public Key / Secret Key và Region (${text.slice(0, 100)}).`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Lỗi mạng";
    telemetry.lastError = msg.slice(0, 120);
    return {
      ok: false,
      status: 0,
      baseUrl: cfg.baseUrl,
      message: `Không thể kết nối tới ${cfg.baseUrl}: ${msg}`,
    };
  }
}
