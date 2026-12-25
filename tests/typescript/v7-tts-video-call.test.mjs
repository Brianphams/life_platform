import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  splitVietnameseSpeechChunks,
  TTS_PROVIDER_CATALOG,
} from "../../apps/api/dist/domain/ai-gateway.js";
import { normalizeMascotStylePacks } from "../../apps/api/dist/domain/ai-companion-catalog.js";

test("Vietnamese TTS sentence splitter guarantees fast Chunk 0 (<= 95 chars) for ultra-low TTFA", () => {
  const longQ =
    "Trong dự án gần nhất của bạn, khi hệ thống cơ sở dữ liệu gặp tình trạng truy vấn chậm vào giờ cao điểm, bạn đã chẩn đoán nguyên nhân bằng công cụ nào và áp dụng chiến lược tối ưu chỉ mục hay bộ nhớ đệm ra sao? Hãy chia sẻ con số cụ thể trước và sau khi tối ưu nhé.";
  const chunks = splitVietnameseSpeechChunks(longQ, 95, 220);

  assert.ok(chunks.length >= 2, "long question should split into pipelined chunks");
  assert.ok(
    chunks[0].length <= 95,
    `Chunk 0 must stay <= 95 chars for < 1s TTFA (got ${chunks[0].length})`,
  );
  for (let i = 1; i < chunks.length; i++) {
    assert.ok(
      chunks[i].length <= 220,
      `Chunk ${i} must stay <= 220 chars (got ${chunks[i].length})`,
    );
  }
  const reconstructed = chunks.join(" ").replace(/\s+/g, " ").trim();
  assert.equal(reconstructed, longQ);

  // Short text stays in a single chunk
  const shortChunks = splitVietnameseSpeechChunks("Bạn hãy giới thiệu ngắn gọn về bản thân?");
  assert.equal(shortChunks.length, 1);
});

test("TTS_PROVIDER_CATALOG prioritizes fast_stream and Gemini thinkingBudget=0 is wired", () => {
  assert.equal(TTS_PROVIDER_CATALOG[0].id, "fast_stream");
  const gatewaySrc = readFileSync(
    new URL("../../apps/api/src/domain/ai-gateway.ts", import.meta.url),
    "utf8",
  );
  assert.ok(
    gatewaySrc.includes("thinkingBudget: 0"),
    "Gemini real-time fast calls must disable hidden thinking tokens for low TTFT",
  );
  assert.ok(
    gatewaySrc.includes("ttsInFlight"),
    "Server-side singleflight deduplication must protect TTS upstream calls",
  );
  assert.ok(
    !gatewaySrc.includes("Hãy đọc tự nhiên, rõ ràng"),
    "Gemini TTS must NEVER inject meta-prompt text into contents (otherwise Gemini reads it aloud)",
  );
  assert.ok(
    gatewaySrc.includes('const voiceName = "Puck"') && gatewaySrc.includes("gemini-v3:"),
    "Miu Công Sở TTS must lock to continuous Male voice (Puck) with v3 cache busting",
  );
  const pipelineSrc = readFileSync(
    new URL("../../apps/web/lib/tts-pipeline.ts", import.meta.url),
    "utf8",
  );
  assert.ok(
    pipelineSrc.includes('const voice = "male"') && pipelineSrc.includes("texts: [cleanText]"),
    "Client TTS player must request a single continuous Male utterance with zero choppy chunk splits",
  );
});

test("Mascot Style Pack video URL sanitizer accepts safe local media and rejects external/XSS URLs", () => {
  const packs = normalizeMascotStylePacks({
    friendly: {
      videos: {
        idle: "/api/v1/files/media/00000000-0000-4000-8000-000000000001.webm",
        speaking: "/images/mascot/loops/miu-speaking.mp4",
        listening: "https://evil.example/hijack.mp4",
        pondering: "javascript:alert(1)",
        celebrating: "/images/../secret.mp4",
      },
    },
  });

  assert.equal(
    packs.friendly.videos?.idle,
    "/api/v1/files/media/00000000-0000-4000-8000-000000000001.webm",
  );
  assert.equal(packs.friendly.videos?.speaking, "/images/mascot/loops/miu-speaking.mp4");
  assert.equal(packs.friendly.videos?.listening, undefined);
  assert.equal(packs.friendly.videos?.pondering, undefined);
  assert.equal(packs.friendly.videos?.celebrating, undefined);
});
