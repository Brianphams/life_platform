import { createHash, randomUUID } from "node:crypto";
import type { Database, Row } from "./database.js";
import { activeLlmConfig } from "./ai-gateway.js";
import { stripDiacritics } from "./knowledge-pipeline.js";

export type AiCacheTaskType =
  | "STUDY_SOURCE_EXTRACT"
  | "STUDY_DECK_GEN"
  | "EDU_HIGHLIGHT_STREAM"
  | "EDU_HIGHLIGHT_ASK"
  | "EDU_DIG_DEEPER"
  | "INTERVIEW_EVAL"
  | "MICRO_LESSON"
  | "COMPANY_QA"
  | "SAFETY_AI"
  | "HR_CV_SCREEN";

export type AiCacheHit<T = unknown> = {
  hit: true;
  layer: "MEMORY_EXACT" | "DB_EXACT" | "DB_SEMANTIC";
  similarity: number;
  cacheKey: string;
  provider: string;
  model: string;
  responseText: string | null;
  responseJson: T | null;
  tokensIn: number;
  tokensOut: number;
};

type MemoryCacheEntry = {
  cacheKey: string;
  taskType: AiCacheTaskType;
  scopeKey: string;
  provider: string;
  model: string;
  responseText: string | null;
  responseJson: unknown;
  tokensIn: number;
  tokensOut: number;
  expiresAtMs: number;
};

const MAX_MEMORY_CACHE_ENTRIES = 600;
const memoryCache = new Map<string, MemoryCacheEntry>();
const inFlightMap = new Map<string, Promise<unknown>>();
const courseEmbedMemCache = new Map<
  string,
  {
    loadedAt: number;
    items: Array<{
      slideId: string;
      slideOrder: number;
      title: string;
      plainText: string;
      vector: number[];
      model: string;
    }>;
  }
>();
// 1-time whole-deck embedding fast-path guard (skips redundant DB scans/re-embeds)
const deckEmbedVerifiedMap = new Map<string, { deckHash: string; totalSlides: number; model: string }>();

const EMBED_DIM = 256;

export function normalizeCacheText(input: string): string {
  return stripDiacritics(String(input || "").toLowerCase())
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function computeCacheKey(parts: Array<string | number | boolean | null | undefined>): string {
  const joined = parts
    .map((p) => (p === null || p === undefined ? "" : String(p)))
    .join("\u001f");
  return createHash("sha256").update(joined).digest("hex");
}

/**
 * Deterministic 256-dim L2-normalized signed-hash embedding combining word unigrams,
 * word bigrams, and character 3-grams (works great for Vietnamese + English with 0ms cost).
 */
export function computeLocalEmbedding(text: string, dim = EMBED_DIM): number[] {
  const vec = new Float64Array(dim);
  const norm = normalizeCacheText(text);
  if (!norm) return Array.from(vec);

  const tokens = norm.split(" ").filter((t) => t.length >= 2);
  const addFeature = (feat: string, weight: number) => {
    const digest = createHash("sha256").update(feat).digest();
    const bucket = digest.readUInt16BE(0) % dim;
    const sign = (digest[2] & 1) === 0 ? 1 : -1;
    vec[bucket] += sign * weight;
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    addFeature(`w:${tok}`, 2.0);
    if (i + 1 < tokens.length) {
      addFeature(`b:${tok}_${tokens[i + 1]}`, 1.5);
    }
    if (tok.length >= 3) {
      const padded = `^${tok}$`;
      for (let j = 0; j <= padded.length - 3; j++) {
        addFeature(`c:${padded.slice(j, j + 3)}`, 0.45);
      }
    }
  }

  let magSq = 0;
  for (let i = 0; i < dim; i++) magSq += vec[i] * vec[i];
  const mag = Math.sqrt(magSq);
  if (mag > 1e-9) {
    for (let i = 0; i < dim; i++) {
      vec[i] = Math.round((vec[i] / mag) * 10_000) / 10_000;
    }
  }
  return Array.from(vec);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const x = Number(a[i]) || 0;
    const y = Number(b[i]) || 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom <= 1e-9) return 0;
  return dot / denom;
}

function normalizeVector(raw: number[]): number[] {
  let magSq = 0;
  for (let i = 0; i < raw.length; i++) magSq += raw[i] * raw[i];
  const mag = Math.sqrt(magSq);
  if (mag <= 1e-9) return raw.map(() => 0);
  return raw.map((v) => Math.round((v / mag) * 10_000) / 10_000);
}

/**
 * Computes embeddings for a batch of texts in a single API request when a remote
 * provider key is active (OpenAI text-embedding-3-small 256d or Gemini batchEmbedContents),
 * falling back cleanly to deterministic 256-dim local Vietnamese/English embeddings.
 */
export async function computeBatchEmbeddings(
  texts: string[],
  opts?: { allowRemote?: boolean },
): Promise<{ model: string; dim: number; vectors: number[][] }> {
  const cleaned = texts.map((t) => String(t || "").trim().slice(0, 6000));
  if (cleaned.length === 0) {
    return { model: "local-trigram-256", dim: EMBED_DIM, vectors: [] };
  }

  const allowRemote = opts?.allowRemote !== false && process.env.AI_OFFLINE_MODE !== "1";
  if (allowRemote) {
    const cfg = activeLlmConfig("fast");
    try {
      if (cfg.provider === "openai" && cfg.apiKey) {
        const res = await fetch("https://api.openai.com/v1/embeddings", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${cfg.apiKey}`,
          },
          body: JSON.stringify({
            model: "text-embedding-3-small",
            dimensions: EMBED_DIM,
            input: cleaned.map((c) => c || "empty"),
          }),
          signal: AbortSignal.timeout(12_000),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            data?: Array<{ index: number; embedding: number[] }>;
          };
          if (Array.isArray(json?.data) && json.data.length === cleaned.length) {
            const ordered = [...json.data].sort((a, b) => a.index - b.index);
            const vectors = ordered.map((d) => normalizeVector(d.embedding));
            return {
              model: "openai/text-embedding-3-small-256",
              dim: vectors[0]?.length || EMBED_DIM,
              vectors,
            };
          }
        }
      } else if (cfg.provider === "gemini" && cfg.apiKey) {
        const modelName = "models/text-embedding-004";
        const url = `https://generativelanguage.googleapis.com/v1beta/${modelName}:batchEmbedContents?key=${encodeURIComponent(cfg.apiKey)}`;
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            requests: cleaned.map((c) => ({
              model: modelName,
              outputDimensionality: EMBED_DIM,
              content: { parts: [{ text: c || "empty" }] },
            })),
          }),
          signal: AbortSignal.timeout(12_000),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            embeddings?: Array<{ values?: number[] }>;
          };
          if (Array.isArray(json?.embeddings) && json.embeddings.length === cleaned.length) {
            const vectors = json.embeddings.map((e) =>
              normalizeVector(Array.isArray(e.values) ? e.values : []),
            );
            if (vectors.every((v) => v.length >= 64)) {
              return {
                model: "gemini/text-embedding-004-256",
                dim: vectors[0].length,
                vectors,
              };
            }
          }
        }
      }
    } catch {
      // Graceful fallback to local deterministic embeddings below
    }
  }

  return {
    model: "local-trigram-256",
    dim: EMBED_DIM,
    vectors: cleaned.map((c) => computeLocalEmbedding(c, EMBED_DIM)),
  };
}

function setMemoryCacheEntry(entry: MemoryCacheEntry) {
  if (memoryCache.has(entry.cacheKey)) {
    memoryCache.delete(entry.cacheKey);
  }
  memoryCache.set(entry.cacheKey, entry);
  while (memoryCache.size > MAX_MEMORY_CACHE_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (!oldestKey) break;
    memoryCache.delete(oldestKey);
  }
}

/**
 * Singleflight deduplication: coalesces concurrent identical AI calls into a single
 * outbound execution so double-clicks or parallel requests never burn duplicate quota.
 */
export async function withSingleflight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inFlightMap.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = (async () => {
    try {
      return await fn();
    } finally {
      inFlightMap.delete(key);
    }
  })();
  inFlightMap.set(key, promise);
  return promise;
}

function parseJsonSafe<T = unknown>(raw: unknown): T | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "object") return raw as T;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * 3-Layer AI Cache Lookup:
 *   L1: Hot In-Memory LRU (<1ms)
 *   L2: Persistent MariaDB Exact SHA-256 Cache
 *   L3: Persistent MariaDB Semantic Cosine Cache (optional, scoped by taskType + scopeKey)
 */
export async function getCachedAiResponse<T = unknown>(
  db: Database | null | undefined,
  opts: {
    cacheKey: string;
    taskType: AiCacheTaskType;
    scopeKey?: string;
    semanticQuery?: string;
    semanticThreshold?: number;
  },
): Promise<AiCacheHit<T> | null> {
  const nowMs = Date.now();
  const mem = memoryCache.get(opts.cacheKey);
  if (mem && mem.expiresAtMs > nowMs) {
    // Bump LRU recency
    memoryCache.delete(opts.cacheKey);
    memoryCache.set(opts.cacheKey, mem);
    if (db) {
      void db
        .run(
          `UPDATE ai_response_cache
           SET hit_count = hit_count + 1,
               tokens_in_saved = tokens_in_saved + tokens_in,
               tokens_out_saved = tokens_out_saved + tokens_out,
               last_hit_at = UTC_TIMESTAMP(3)
           WHERE cache_key = ?`,
          [opts.cacheKey],
        )
        .catch(() => {});
    }
    return {
      hit: true,
      layer: "MEMORY_EXACT",
      similarity: 1,
      cacheKey: mem.cacheKey,
      provider: mem.provider,
      model: mem.model,
      responseText: mem.responseText,
      responseJson: (mem.responseJson as T) ?? null,
      tokensIn: mem.tokensIn,
      tokensOut: mem.tokensOut,
    };
  }
  if (mem && mem.expiresAtMs <= nowMs) {
    memoryCache.delete(opts.cacheKey);
  }

  if (!db) return null;

  try {
    const exact = await db.one(
      `SELECT cache_key, task_type, scope_key, provider, model, response_text, response_json,
              tokens_in, tokens_out, expires_at
       FROM ai_response_cache
       WHERE cache_key = ? AND expires_at > UTC_TIMESTAMP(3)
       LIMIT 1`,
      [opts.cacheKey],
    );
    if (exact) {
      const parsedJson = parseJsonSafe<T>(exact.response_json);
      const tokensIn = Number(exact.tokens_in || 0);
      const tokensOut = Number(exact.tokens_out || 0);
      setMemoryCacheEntry({
        cacheKey: String(exact.cache_key),
        taskType: opts.taskType,
        scopeKey: String(exact.scope_key || "global"),
        provider: String(exact.provider || ""),
        model: String(exact.model || ""),
        responseText: exact.response_text != null ? String(exact.response_text) : null,
        responseJson: parsedJson,
        tokensIn,
        tokensOut,
        expiresAtMs: new Date(exact.expires_at).getTime(),
      });
      void db
        .run(
          `UPDATE ai_response_cache
           SET hit_count = hit_count + 1,
               tokens_in_saved = tokens_in_saved + tokens_in,
               tokens_out_saved = tokens_out_saved + tokens_out,
               last_hit_at = UTC_TIMESTAMP(3)
           WHERE cache_key = ?`,
          [opts.cacheKey],
        )
        .catch(() => {});
      return {
        hit: true,
        layer: "DB_EXACT",
        similarity: 1,
        cacheKey: String(exact.cache_key),
        provider: String(exact.provider || ""),
        model: String(exact.model || ""),
        responseText: exact.response_text != null ? String(exact.response_text) : null,
        responseJson: parsedJson,
        tokensIn,
        tokensOut,
      };
    }

    // Layer 3: Scoped Semantic Similarity Cache (only when semanticQuery & scopeKey provided)
    const semanticText = String(opts.semanticQuery || "").trim();
    if (semanticText.length >= 8 && opts.scopeKey) {
      const threshold = opts.semanticThreshold ?? 0.92;
      const queryVec = computeLocalEmbedding(semanticText, EMBED_DIM);
      const candidates = await db.all(
        `SELECT cache_key, provider, model, embedding_json, response_text, response_json,
                tokens_in, tokens_out, expires_at
         FROM ai_response_cache
         WHERE task_type = ? AND scope_key = ? AND expires_at > UTC_TIMESTAMP(3)
           AND embedding_json IS NOT NULL
         ORDER BY last_hit_at DESC, created_at DESC
         LIMIT 40`,
        [opts.taskType, opts.scopeKey],
      );
      let bestRow: Row | null = null;
      let bestSim = 0;
      for (const row of candidates) {
        const vec = parseJsonSafe<number[]>(row.embedding_json);
        if (!Array.isArray(vec) || vec.length !== queryVec.length) continue;
        const sim = cosineSimilarity(queryVec, vec);
        if (sim >= threshold && sim > bestSim) {
          bestSim = sim;
          bestRow = row;
        }
      }
      if (bestRow) {
        const parsedJson = parseJsonSafe<T>(bestRow.response_json);
        const tokensIn = Number(bestRow.tokens_in || 0);
        const tokensOut = Number(bestRow.tokens_out || 0);
        const hitKey = String(bestRow.cache_key);
        void db
          .run(
            `UPDATE ai_response_cache
             SET hit_count = hit_count + 1,
                 tokens_in_saved = tokens_in_saved + tokens_in,
                 tokens_out_saved = tokens_out_saved + tokens_out,
                 last_hit_at = UTC_TIMESTAMP(3)
             WHERE cache_key = ?`,
            [hitKey],
          )
          .catch(() => {});
        return {
          hit: true,
          layer: "DB_SEMANTIC",
          similarity: Math.round(bestSim * 1000) / 1000,
          cacheKey: hitKey,
          provider: String(bestRow.provider || ""),
          model: String(bestRow.model || ""),
          responseText: bestRow.response_text != null ? String(bestRow.response_text) : null,
          responseJson: parsedJson,
          tokensIn,
          tokensOut,
        };
      }
    }
  } catch {
    // Non-fatal: cache misses silently fall back to live AI call
  }
  return null;
}

export async function setCachedAiResponse(
  db: Database | null | undefined,
  entry: {
    cacheKey: string;
    taskType: AiCacheTaskType;
    scopeKey?: string;
    provider: string;
    model: string;
    queryText?: string;
    responseText?: string | null;
    responseJson?: unknown;
    tokensIn?: number;
    tokensOut?: number;
    ttlSeconds: number;
    enableSemantic?: boolean;
  },
): Promise<void> {
  const scopeKey = (entry.scopeKey || "global").slice(0, 160);
  const ttlMs = Math.max(60, entry.ttlSeconds) * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);
  const tokensIn = Math.max(0, Math.round(Number(entry.tokensIn || 0)));
  const tokensOut = Math.max(0, Math.round(Number(entry.tokensOut || 0)));

  setMemoryCacheEntry({
    cacheKey: entry.cacheKey,
    taskType: entry.taskType,
    scopeKey,
    provider: entry.provider,
    model: entry.model,
    responseText: entry.responseText ?? null,
    responseJson: entry.responseJson ?? null,
    tokensIn,
    tokensOut,
    expiresAtMs: expiresAt.getTime(),
  });

  if (!db) return;

  const queryText = entry.queryText ? entry.queryText.slice(0, 1500) : null;
  const embeddingJson =
    entry.enableSemantic && queryText && queryText.length >= 8
      ? JSON.stringify(computeLocalEmbedding(queryText, EMBED_DIM))
      : null;

  try {
    await db.run(
      `INSERT INTO ai_response_cache
        (id, cache_key, task_type, scope_key, provider, model, query_text, embedding_json,
         response_text, response_json, tokens_in, tokens_out, hit_count,
         tokens_in_saved, tokens_out_saved, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE
         provider = VALUES(provider),
         model = VALUES(model),
         query_text = VALUES(query_text),
         embedding_json = COALESCE(VALUES(embedding_json), embedding_json),
         response_text = VALUES(response_text),
         response_json = VALUES(response_json),
         tokens_in = VALUES(tokens_in),
         tokens_out = VALUES(tokens_out),
         expires_at = VALUES(expires_at)`,
      [
        randomUUID(),
        entry.cacheKey,
        entry.taskType,
        scopeKey,
        entry.provider.slice(0, 32),
        entry.model.slice(0, 80),
        queryText,
        embeddingJson,
        entry.responseText ?? null,
        entry.responseJson !== undefined && entry.responseJson !== null
          ? JSON.stringify(entry.responseJson)
          : null,
        tokensIn,
        tokensOut,
        expiresAt,
      ],
    );
  } catch {
    // Non-fatal: memory cache already populated
  }
}

export type SlideEmbedInput = {
  id: string;
  order: number;
  title: string;
  summary: string;
  bullets: string[];
  speakerNotes?: string;
  sourceRef?: string;
  visualAsset?: {
    textBoxes?: Array<{ text: string }>;
    fullPageText?: string;
  };
};

export function buildSlidePlainText(slide: SlideEmbedInput): string {
  const visualLines = Array.isArray(slide.visualAsset?.textBoxes)
    ? slide.visualAsset!.textBoxes.map((b) => b.text).filter(Boolean)
    : [];
  const fullPage = slide.visualAsset?.fullPageText || "";
  return [
    slide.title,
    slide.summary,
    ...(Array.isArray(slide.bullets) ? slide.bullets : []),
    slide.speakerNotes || "",
    fullPage,
    visualLines.join(" "),
  ]
    .filter(Boolean)
    .join("\n")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 4500);
}

/**
 * Generates and persists per-slide vector embeddings right after slide deck creation
 * (or backfills existing courses on first open). Unchanged slides are skipped via content_hash.
 */
export async function indexCourseSlideEmbeddings(
  db: Database,
  courseId: string,
  slides: SlideEmbedInput[],
  opts?: { allowRemote?: boolean },
): Promise<{ indexedCount: number; totalSlides: number; model: string }> {
  if (!slides.length) {
    return { indexedCount: 0, totalSlides: 0, model: "local-trigram-256" };
  }

  // Compute single deck-level fingerprint so unchanged decks embed strictly ONCE
  const slideEntries = slides.map((sl, i) => {
    const plainText = buildSlidePlainText(sl);
    const contentHash = createHash("sha256")
      .update(`${sl.id}|${sl.order}|${plainText}`)
      .digest("hex");
    return { sl, idx: i, plainText, contentHash };
  });
  const deckHash = createHash("sha256")
    .update(slideEntries.map((e) => `${e.sl.id}:${e.contentHash}`).join("|"))
    .digest("hex");
  const verified = deckEmbedVerifiedMap.get(courseId);
  if (verified && verified.deckHash === deckHash && verified.totalSlides === slides.length) {
    return {
      indexedCount: slides.length,
      totalSlides: slides.length,
      model: verified.model,
    };
  }

  const existingRows = await db
    .all(
      "SELECT slide_id, content_hash, embedding_model FROM study_slide_embeddings WHERE course_id = ?",
      [courseId],
    )
    .catch(() => []);
  const existingMap = new Map<string, { hash: string; model: string }>();
  for (const r of existingRows) {
    existingMap.set(String(r.slide_id), {
      hash: String(r.content_hash || ""),
      model: String(r.embedding_model || "local-trigram-256"),
    });
  }

  const toEmbed: Array<{
    slideId: string;
    slideOrder: number;
    title: string;
    plainText: string;
    contentHash: string;
  }> = [];

  for (const { sl, idx: i, plainText, contentHash } of slideEntries) {
    const prev = existingMap.get(sl.id);
    if (prev && prev.hash === contentHash) continue;
    toEmbed.push({
      slideId: sl.id,
      slideOrder: Number(sl.order || i + 1),
      title: String(sl.title || `Slide ${i + 1}`).slice(0, 250),
      plainText: plainText || String(sl.title || `Slide ${i + 1}`),
      contentHash,
    });
  }

  let usedModel = existingRows[0]?.embedding_model
    ? String(existingRows[0].embedding_model)
    : "local-trigram-256";

  if (toEmbed.length > 0) {
    const batch = await computeBatchEmbeddings(
      toEmbed.map((t) => `${t.title}\n${t.plainText}`),
      { allowRemote: opts?.allowRemote },
    );
    usedModel = batch.model;

    for (let i = 0; i < toEmbed.length; i++) {
      const item = toEmbed[i];
      const vec = batch.vectors[i] || computeLocalEmbedding(item.plainText, EMBED_DIM);
      await db
        .run(
          `INSERT INTO study_slide_embeddings
            (id, course_id, slide_id, slide_order, title, plain_text, content_hash,
             embedding_model, embedding_dim, embedding_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))
           ON DUPLICATE KEY UPDATE
             slide_order = VALUES(slide_order),
             title = VALUES(title),
             plain_text = VALUES(plain_text),
             content_hash = VALUES(content_hash),
             embedding_model = VALUES(embedding_model),
             embedding_dim = VALUES(embedding_dim),
             embedding_json = VALUES(embedding_json),
             updated_at = UTC_TIMESTAMP(3)`,
          [
            randomUUID(),
            courseId,
            item.slideId,
            item.slideOrder,
            item.title,
            item.plainText,
            item.contentHash,
            batch.model,
            vec.length,
            JSON.stringify(vec),
          ],
        )
        .catch(() => {});
    }
    courseEmbedMemCache.delete(courseId);
  }

  const totalIndexedRow = await db
    .one("SELECT COUNT(*) AS cnt FROM study_slide_embeddings WHERE course_id = ?", [courseId])
    .catch(() => null);
  const indexedCount = Number(totalIndexedRow?.cnt ?? slides.length);
  if (indexedCount >= slides.length) {
    deckEmbedVerifiedMap.set(courseId, {
      deckHash,
      totalSlides: slides.length,
      model: usedModel,
    });
  }
  return {
    indexedCount,
    totalSlides: slides.length,
    model: usedModel,
  };
}

export async function getCourseEmbeddingSummary(
  db: Database,
  courseId: string,
  totalSlides: number,
): Promise<{ indexedCount: number; totalSlides: number; model: string }> {
  const row = await db
    .one(
      `SELECT COUNT(*) AS cnt, MAX(embedding_model) AS model
       FROM study_slide_embeddings WHERE course_id = ?`,
      [courseId],
    )
    .catch(() => null);
  return {
    indexedCount: Number(row?.cnt || 0),
    totalSlides,
    model: row?.model ? String(row.model) : "local-trigram-256",
  };
}

/**
 * Retrieves the top-K semantically closest slides from persisted `study_slide_embeddings`
 * so Edu Highlight/Ask AI stays laser-focused and token-efficient without sending the entire deck.
 */
export async function retrieveRelatedSlidesByEmbedding(
  db: Database | null | undefined,
  courseId: string,
  queryText: string,
  excludeSlideId?: string,
  topK = 2,
): Promise<Array<{ slideId: string; slideOrder: number; title: string; snippet: string; score: number }>> {
  if (!db || !courseId || !queryText.trim()) return [];
  const now = Date.now();
  let cached = courseEmbedMemCache.get(courseId);
  if (!cached || now - cached.loadedAt > 5 * 60_000) {
    const rows = await db
      .all(
        `SELECT slide_id, slide_order, title, plain_text, embedding_json, embedding_model
         FROM study_slide_embeddings
         WHERE course_id = ?
         ORDER BY slide_order ASC`,
        [courseId],
      )
      .catch(() => []);
    const items = rows
      .map((r) => ({
        slideId: String(r.slide_id),
        slideOrder: Number(r.slide_order || 1),
        title: String(r.title || ""),
        plainText: String(r.plain_text || ""),
        vector: parseJsonSafe<number[]>(r.embedding_json) || [],
        model: String(r.embedding_model || "local-trigram-256"),
      }))
      .filter((x) => x.vector.length > 0);
    cached = { loadedAt: now, items };
    courseEmbedMemCache.set(courseId, cached);
  }

  const pool = cached.items.filter((x) => x.slideId !== excludeSlideId);
  if (pool.length === 0) return [];

  // Use local embedding if pool uses local vectors, otherwise match dimension cleanly
  const usesRemote = pool[0].model !== "local-trigram-256";
  let qVec: number[];
  if (usesRemote) {
    const res = await computeBatchEmbeddings([queryText], { allowRemote: true });
    qVec =
      res.vectors[0] && res.vectors[0].length === pool[0].vector.length
        ? res.vectors[0]
        : computeLocalEmbedding(queryText, pool[0].vector.length);
  } else {
    qVec = computeLocalEmbedding(queryText, pool[0].vector.length);
  }

  return pool
    .map((item) => ({
      slideId: item.slideId,
      slideOrder: item.slideOrder,
      title: item.title,
      snippet: item.plainText.slice(0, 420),
      score: cosineSimilarity(qVec, item.vector),
    }))
    .filter((x) => x.score >= 0.14)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export async function getAiCacheStats(db: Database) {
  const [summaryRow, byTaskRows, embedSummaryRow, assetSummaryRow] = await Promise.all([
    db
      .one(
        `SELECT COUNT(*) AS totalEntries,
                SUM(CASE WHEN expires_at > UTC_TIMESTAMP(3) THEN 1 ELSE 0 END) AS activeEntries,
                COALESCE(SUM(hit_count), 0) AS totalHits,
                COALESCE(SUM(tokens_in_saved), 0) AS tokensInSaved,
                COALESCE(SUM(tokens_out_saved), 0) AS tokensOutSaved
         FROM ai_response_cache`,
      )
      .catch(() => null),
    db
      .all(
        `SELECT task_type AS taskType,
                COUNT(*) AS entries,
                COALESCE(SUM(hit_count), 0) AS hits,
                COALESCE(SUM(tokens_in_saved + tokens_out_saved), 0) AS tokensSaved
         FROM ai_response_cache
         WHERE expires_at > UTC_TIMESTAMP(3)
         GROUP BY task_type
         ORDER BY hits DESC, entries DESC`,
      )
      .catch(() => []),
    db
      .one(
        `SELECT COUNT(*) AS totalSlideEmbeddings,
                COUNT(DISTINCT course_id) AS indexedCourses
         FROM study_slide_embeddings`,
      )
      .catch(() => null),
    db
      .one(
        `SELECT COUNT(*) AS totalVisualAssets,
                COALESCE(SUM(page_count), 0) AS totalVisualPages
         FROM study_source_assets`,
      )
      .catch(() => null),
  ]);

  const totalEntries = Number(summaryRow?.totalEntries || 0);
  const activeEntries = Number(summaryRow?.activeEntries || 0);
  const totalHits = Number(summaryRow?.totalHits || 0);
  const tokensInSaved = Number(summaryRow?.tokensInSaved || 0);
  const tokensOutSaved = Number(summaryRow?.tokensOutSaved || 0);
  const totalRequestsObserved = totalEntries + totalHits;
  const hitRatePct =
    totalRequestsObserved > 0
      ? Math.round((totalHits / totalRequestsObserved) * 1000) / 10
      : 0;
  // Conservative blended cost savings (~$0.20/1M in, $0.80/1M out, ~25,400 VND/USD)
  const savedUsd = (tokensInSaved * 0.2 + tokensOutSaved * 0.8) / 1_000_000;
  const estimatedSavedVnd = Math.round(savedUsd * 25_400);

  return {
    memoryCacheEntries: memoryCache.size,
    totalEntries,
    activeEntries,
    totalHits,
    hitRatePct,
    tokensInSaved,
    tokensOutSaved,
    estimatedSavedVnd,
    totalSlideEmbeddings: Number(embedSummaryRow?.totalSlideEmbeddings || 0),
    indexedCourses: Number(embedSummaryRow?.indexedCourses || 0),
    totalVisualAssets: Number(assetSummaryRow?.totalVisualAssets || 0),
    totalVisualPages: Number(assetSummaryRow?.totalVisualPages || 0),
    byTask: byTaskRows.map((r) => ({
      taskType: String(r.taskType),
      entries: Number(r.entries || 0),
      hits: Number(r.hits || 0),
      tokensSaved: Number(r.tokensSaved || 0),
    })),
  };
}

export async function purgeAiCache(
  db: Database,
  mode: "EXPIRED" | "ALL" = "EXPIRED",
): Promise<{ deletedRows: number }> {
  if (mode === "ALL") {
    memoryCache.clear();
    const res = await db.run("DELETE FROM ai_response_cache");
    return { deletedRows: Number((res as any)?.affectedRows || 0) };
  }
  const now = Date.now();
  for (const [k, v] of memoryCache.entries()) {
    if (v.expiresAtMs <= now) memoryCache.delete(k);
  }
  const res = await db.run("DELETE FROM ai_response_cache WHERE expires_at <= UTC_TIMESTAMP(3)");
  return { deletedRows: Number((res as any)?.affectedRows || 0) };
}
