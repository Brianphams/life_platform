import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deflateRawSync } from "node:zlib";
import {
  computeCacheKey,
  computeLocalEmbedding,
  cosineSimilarity,
  getCachedAiResponse,
  normalizeCacheText,
  setCachedAiResponse,
  withSingleflight,
} from "../dist/domain/ai-cache.js";
import {
  processPptxVisualAsset,
  resolveSafeStudyAssetFile,
} from "../dist/domain/study-visual-assets.js";
import { generateCustomStudyDeck } from "../dist/domain/edu-studio.js";

/**
 * Minimal pure-Node ZIP builder (stored/deflated) to construct a genuine valid .pptx
 * fixture with an embedded PNG image, slide XML, and relationships XML for unit testing.
 */
function buildTestZip(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const [name, raw] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, "utf8");
    const dataBuf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw, "utf8");
    const compBuf = deflateRawSync(dataBuf);

    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4);
    localHdr.writeUInt16LE(0, 6);
    localHdr.writeUInt16LE(8, 8); // deflate
    localHdr.writeUInt32LE(0, 14);
    localHdr.writeUInt32LE(compBuf.length, 18);
    localHdr.writeUInt32LE(dataBuf.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28);

    localParts.push(localHdr, nameBuf, compBuf);

    const cdHdr = Buffer.alloc(46);
    cdHdr.writeUInt32LE(0x02014b50, 0);
    cdHdr.writeUInt16LE(20, 4);
    cdHdr.writeUInt16LE(20, 6);
    cdHdr.writeUInt16LE(0, 8);
    cdHdr.writeUInt16LE(8, 10);
    cdHdr.writeUInt32LE(0, 16);
    cdHdr.writeUInt32LE(compBuf.length, 20);
    cdHdr.writeUInt32LE(dataBuf.length, 24);
    cdHdr.writeUInt16LE(nameBuf.length, 28);
    cdHdr.writeUInt16LE(0, 30);
    cdHdr.writeUInt16LE(0, 32);
    cdHdr.writeUInt32LE(offset, 42);

    centralParts.push(cdHdr, nameBuf);
    offset += localHdr.length + nameBuf.length + compBuf.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

// Valid 1x1 emerald PNG binary
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

describe("V4: Multi-layer AI Caching, Slide Embeddings & Visual Slide Fidelity", () => {
  it("normalizes Vietnamese cache text & computes consistent SHA-256 keys", () => {
    const a = normalizeCacheText("  Giải thích   Kiến trúc   Microservices!!  ");
    const b = normalizeCacheText("giai thich kien truc microservices");
    assert.equal(a, b);
    assert.equal(computeCacheKey(["EDU", a]), computeCacheKey(["EDU", b]));
  });

  it("produces L2-normalized 256-dim embeddings with high semantic cosine for related Vietnamese slides", () => {
    const v1 = computeLocalEmbedding("Kiến trúc hệ thống chịu lỗi Circuit Breaker và Retry Queue");
    const v2 = computeLocalEmbedding("Cơ chế Circuit Breaker và hàng đợi Retry trong kiến trúc chịu lỗi");
    const v3 = computeLocalEmbedding("Công thức nấu phở bò Hà Nội truyền thống hồi quế thảo quả");

    assert.equal(v1.length, 256);
    const simRelated = cosineSimilarity(v1, v2);
    const simUnrelated = cosineSimilarity(v1, v3);
    assert.ok(simRelated > 0.45, `Expected high related similarity, got ${simRelated}`);
    assert.ok(simRelated > simUnrelated + 0.3, `Expected related (${simRelated}) >> unrelated (${simUnrelated})`);
  });

  it("coalesces concurrent identical AI calls via singleflight & hits L1 memory cache immediately", async () => {
    let executions = 0;
    const key = `sf-test-${Date.now()}`;
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        withSingleflight(key, async () => {
          executions += 1;
          await new Promise((r) => setTimeout(r, 25));
          return { answer: "OK-SINGLEFLIGHT" };
        }),
      ),
    );
    assert.equal(executions, 1);
    assert.equal(results.length, 5);
    assert.equal(results[4].answer, "OK-SINGLEFLIGHT");

    // Store in L1 memory cache (db = null) and verify instant exact hit
    const cacheKey = computeCacheKey(["UNIT_TEST", Date.now(), "circuit-breaker"]);
    await setCachedAiResponse(null, {
      cacheKey,
      taskType: "EDU_HIGHLIGHT_STREAM",
      scopeKey: "course:test:slide:s1",
      provider: "openai",
      model: "gpt-5.6-luna",
      queryText: "circuit breaker",
      responseJson: { fullText: "Cached explanation", followUpSuggestions: ["Q1", "Q2"] },
      tokensIn: 500,
      tokensOut: 220,
      ttlSeconds: 3600,
    });
    const hit = await getCachedAiResponse(null, {
      cacheKey,
      taskType: "EDU_HIGHLIGHT_STREAM",
      scopeKey: "course:test:slide:s1",
    });
    assert.ok(hit && hit.hit === true);
    assert.equal(hit.layer, "MEMORY_EXACT");
    assert.equal(hit.responseJson.fullText, "Cached explanation");
  });

  it("preserves original PPTX embedded images, coordinates & selectable text boxes 1-to-1 without distortion", async () => {
    const pptxBytes = buildTestZip({
      "ppt/presentation.xml": `<p:presentation><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
      "ppt/media/diagram1.png": TINY_PNG,
      "ppt/slides/_rels/slide1.xml.rels": `<Relationships><Relationship Id="rId2" Target="../media/diagram1.png"/></Relationships>`,
      "ppt/slides/slide1.xml": `
        <p:sld>
          <p:cSld>
            <p:bg><p:bgPr><a:solidFill><a:srgbClr val="F8FAFC"/></a:solidFill></p:bgPr></p:bg>
            <p:spTree>
              <p:sp>
                <p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
                <p:spPr><a:xfrm><a:off x="609600" y="342900"/><a:ext cx="10972800" cy="1028700"/></a:xfrm></p:spPr>
                <p:txBody><a:p><a:r><a:rPr sz="3200" b="1"/><a:t>Kiến trúc Hệ thống Phân tán</a:t></a:r></a:p></p:txBody>
              </p:sp>
              <p:pic>
                <p:blipFill><a:blip r:embed="rId2"/></p:blipFill>
                <p:spPr><a:xfrm><a:off x="6096000" y="1714500"/><a:ext cx="5486400" cy="4114800"/></a:xfrm></p:spPr>
              </p:pic>
            </p:spTree>
          </p:cSld>
        </p:sld>`,
    });

    const extracted = await processPptxVisualAsset({
      db: null,
      bytes: pptxBytes,
      fileName: "architecture-demo.pptx",
    });

    assert.equal(extracted.slideCount, 1);
    assert.equal(extracted.visualPages.length, 1);
    const vp = extracted.visualPages[0];
    assert.equal(vp.visualAsset.kind, "PPTX_CANVAS");
    assert.equal(vp.visualAsset.bgColor, "#f8fafc");
    assert.equal(vp.visualAsset.mediaItems?.length, 1);
    assert.ok(vp.visualAsset.mediaItems[0].url.includes(`/api/v1/career-edu/assets/${extracted.sha256}/media_diagram1.png`));
    assert.equal(vp.visualAsset.textBoxes?.length, 1);
    assert.equal(vp.visualAsset.textBoxes[0].text, "Kiến trúc Hệ thống Phân tán");

    // Verify file actually exists through strict security resolver
    const safeFile = resolveSafeStudyAssetFile(extracted.sha256, "media_diagram1.png");
    assert.ok(safeFile && safeFile.mimeType === "image/png");
    // Verify path traversal & dangerous extensions are strictly blocked
    assert.equal(resolveSafeStudyAssetFile(extracted.sha256, "../.env"), null);
    assert.equal(resolveSafeStudyAssetFile("not-a-sha", "media_diagram1.png"), null);
    assert.equal(resolveSafeStudyAssetFile(extracted.sha256, "source.pptx"), null);

    // Verify generateCustomStudyDeck in offline mode preserves 1-to-1 visualAsset untouched!
    const prevOffline = process.env.AI_OFFLINE_MODE;
    process.env.AI_OFFLINE_MODE = "1";
    try {
      const deck = await generateCustomStudyDeck({
        db: null,
        title: "Kiến trúc Phân tán",
        skillName: "System Design",
        preserveVisualSlides: true,
        sources: [
          {
            name: "architecture-demo.pptx",
            type: "PPTX",
            text: extracted.extractedText,
            assetSha256: extracted.sha256,
            visualPages: extracted.visualPages,
          },
        ],
      });
      assert.equal(deck.preservedVisualCount, 1);
      assert.equal(deck.slides.length, 1);
      assert.equal(deck.slides[0].visualAsset?.kind, "PPTX_CANVAS");
      assert.equal(deck.slides[0].visualAsset?.mediaItems?.length, 1);
      assert.equal(deck.slides[0].visualAsset?.textBoxes?.[0]?.text, "Kiến trúc Hệ thống Phân tán");
    } finally {
      if (prevOffline === undefined) delete process.env.AI_OFFLINE_MODE;
      else process.env.AI_OFFLINE_MODE = prevOffline;
    }
  });
});
