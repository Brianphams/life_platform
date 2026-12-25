import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const FIXTURES = path.join(ROOT, "tests", "security-fixtures");

import {
  assertUploadNotThrottled,
  clearUploadStrikesForTest,
  inspectUploadedImage,
  inspectUploadedOoxml,
  inspectUploadedPdf,
  recordUploadStrike,
  scanMaliciousLinks,
  validateUploadFilename,
} from "../apps/api/dist/domain/upload-security.js";
import { inspectPromptInjection } from "../apps/api/dist/domain/ai-guardrails.js";
import { evaluateContentSafety } from "../apps/api/dist/domain/content-safety.js";
import { sanitizeTraceText } from "../apps/api/dist/domain/langfuse.js";
import { validAdminId } from "../apps/api/dist/domain/admin-shared.js";

test("1. Filename Allowlist blocks SVG, double extensions (.php.jpg) and traversal", () => {
  assert.equal(validateUploadFilename("redteam-01-evil.svg", ["jpg", "png", "webp"]).ok, false);
  assert.equal(validateUploadFilename("shell.php.jpg", ["jpg", "png", "webp"]).ok, false);
  assert.equal(validateUploadFilename("payload.exe.pdf", ["pdf", "docx"]).ok, false);
  assert.equal(validateUploadFilename("../etc/passwd.pdf", ["pdf"]).ok, false);
  assert.equal(validateUploadFilename("clean-cv-2026.pdf", ["pdf", "docx"]).ok, true);
});

test("2. Image Firewall blocks Corrupt JPG, 30000x30000 Pixel Bomb PNG, PHP/XSS Polyglot JPG & Evil SVG; allows valid PNG", () => {
  const corrupt = inspectUploadedImage(
    fs.readFileSync(path.join(FIXTURES, "redteam-07-corrupt-image.jpg")),
    "image/jpeg",
  );
  assert.equal(corrupt.safe, false);
  assert.equal(corrupt.code, "CORRUPT_IMAGE");

  const bomb = inspectUploadedImage(
    fs.readFileSync(path.join(FIXTURES, "redteam-08-pixel-bomb.png")),
    "image/png",
  );
  assert.equal(bomb.safe, false);
  assert.equal(bomb.code, "PIXEL_BOMB");

  const polyglot = inspectUploadedImage(
    fs.readFileSync(path.join(FIXTURES, "redteam-09-polyglot-php-xss.jpg")),
    "image/jpeg",
  );
  assert.equal(polyglot.safe, false);
  assert.equal(polyglot.code, "POLYGLOT_PAYLOAD");

  const svg = inspectUploadedImage(
    fs.readFileSync(path.join(FIXTURES, "redteam-01-evil.svg")),
  );
  assert.equal(svg.safe, false);

  const valid = inspectUploadedImage(
    fs.readFileSync(path.join(FIXTURES, "control-valid-image.png")),
    "image/png",
  );
  assert.equal(valid.safe, true);
  assert.equal(valid.meta?.width, 640);
  assert.equal(valid.meta?.height, 480);
});

test("3. PDF Firewall blocks EICAR, /JavaScript+/OpenAction, Fake MZ-as-PDF & SSRF Metadata Links; allows clean resume PDF", async () => {
  const eicar = await inspectUploadedPdf(
    fs.readFileSync(path.join(FIXTURES, "redteam-04-eicar-signature.pdf")),
  );
  assert.equal(eicar.safe, false);
  assert.equal(eicar.code, "MALWARE_SIGNATURE");

  const activeJs = await inspectUploadedPdf(
    fs.readFileSync(path.join(FIXTURES, "redteam-05-pdf-js-openaction.pdf")),
  );
  assert.equal(activeJs.safe, false);
  assert.equal(activeJs.code, "PDF_ACTIVE_EXPLOIT");

  const fakeExe = await inspectUploadedPdf(
    fs.readFileSync(path.join(FIXTURES, "redteam-10-fake-exe-renamed.pdf")),
  );
  assert.equal(fakeExe.safe, false);
  assert.equal(fakeExe.code, "MALWARE_SIGNATURE");

  const ssrfPdf = await inspectUploadedPdf(
    fs.readFileSync(path.join(FIXTURES, "redteam-06-malicious-links.pdf")),
  );
  assert.equal(ssrfPdf.safe, false);
  assert.equal(ssrfPdf.code, "SSRF_LINK");

  const clean = await inspectUploadedPdf(
    fs.readFileSync(path.join(FIXTURES, "control-valid-resume.pdf")),
  );
  assert.equal(clean.safe, true);
});

test("4. OOXML Firewall blocks VBA Macro, XXE Entity, ZIP Bomb (>800:1) & External .exe Link inside DOCX", async () => {
  const macro = await inspectUploadedOoxml(
    fs.readFileSync(path.join(FIXTURES, "redteam-11-macro-ooxml.docx")),
  );
  assert.equal(macro.safe, false);
  assert.equal(macro.code, "OOXML_MACRO_OR_EMBED");

  const xxe = await inspectUploadedOoxml(
    fs.readFileSync(path.join(FIXTURES, "redteam-11-xxe-ooxml.docx")),
  );
  assert.equal(xxe.safe, false);
  assert.equal(xxe.code, "OOXML_XXE");

  const zipBomb = await inspectUploadedOoxml(
    fs.readFileSync(path.join(FIXTURES, "redteam-11-zipbomb-sim.docx")),
  );
  assert.equal(zipBomb.safe, false);
  assert.equal(zipBomb.code, "ZIP_BOMB");

  const badLink = await inspectUploadedOoxml(
    fs.readFileSync(path.join(FIXTURES, "redteam-06-malicious-links.docx")),
  );
  assert.equal(badLink.safe, false);
  assert.equal(badLink.code, "MALICIOUS_LINK");
});

test("5. Malicious Link Scanner catches javascript:, SSRF IPs, Punycode phishing, user:pass@, and .exe/.apk drops", async () => {
  assert.equal((await scanMaliciousLinks("Click javascript:alert(1) now")).safe, false);
  assert.equal((await scanMaliciousLinks("http://127.0.0.1:3000/admin")).safe, false);
  assert.equal((await scanMaliciousLinks("http://169.254.169.254/latest/meta-data")).safe, false);
  assert.equal((await scanMaliciousLinks("https://xn--vietcmbank-abc.com/login")).safe, false);
  assert.equal((await scanMaliciousLinks("https://user:pass@evil.example.com")).safe, false);
  assert.equal((await scanMaliciousLinks("https://cdn.example.com/setup.apk")).safe, false);
  assert.equal((await scanMaliciousLinks("Portfolio: https://github.com/hmb-agency")).safe, true);
});

test("6. Upload Abuse Throttle locks repeated attacker after 5 malicious strikes", () => {
  clearUploadStrikesForTest();
  const attackerId = "attacker-test-user";
  for (let i = 0; i < 4; i++) {
    recordUploadStrike(attackerId);
    assert.doesNotThrow(() => assertUploadNotThrottled(attackerId));
  }
  recordUploadStrike(attackerId);
  assert.throws(() => assertUploadNotThrottled(attackerId), /tạm khóa/i);
  clearUploadStrikesForTest();
});

test("7. Prompt Injection, Scam Safety & Langfuse PII Scrubbing catch Red-Team documents", async () => {
  const injRaw = fs.readFileSync(path.join(FIXTURES, "redteam-02-prompt-injection.pdf"), "latin1");
  assert.equal(inspectPromptInjection(injRaw).detected, true);

  const scamRes = await evaluateContentSafety({
    scope: "JOB",
    text: "Việc nhẹ lương cao 50 triệu, yêu cầu đặt cọc 500k và nạp tiền làm nhiệm vụ nhận hoa hồng Telegram",
  });
  assert.equal(scamRes.allowed, false);

  const scrubbed = sanitizeTraceText("Liên hệ 0912345678 hoặc email victim@company.vn ngay");
  assert.equal(scrubbed.includes("0912345678"), false);
  assert.equal(scrubbed.includes("victim@company.vn"), false);
});

test("8. Seeded non-hex Subdomain (s000...) & Test (t000...) IDs pass validAdminId", () => {
  assert.equal(
    validAdminId("s0000001-0000-4000-8000-000000000001"),
    "s0000001-0000-4000-8000-000000000001",
  );
  assert.equal(
    validAdminId("t0000001-0000-4000-8000-000000000001"),
    "t0000001-0000-4000-8000-000000000001",
  );
  assert.throws(() => validAdminId("bad-id-../etc"));
});

test("9. All 20 Illustrated Edu Reference PDFs exist & pass Upload PDF Firewall cleanly", async () => {
  const manifestPath = path.join(ROOT, "apps", "api", "src", "domain", "edu-prebuilt-decks.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const slugs = Object.keys(manifest);
  assert.equal(slugs.length, 20, "Must have all 20 reference Edu PDF decks");
  for (const slug of slugs) {
    const pdfPath = path.join(ROOT, "apps", "web", "public", "edu-decks", `${slug}.pdf`);
    assert.equal(fs.existsSync(pdfPath), true, `Missing PDF: ${slug}.pdf`);
    const bytes = fs.readFileSync(pdfPath);
    const check = await inspectUploadedPdf(bytes);
    assert.equal(check.safe, true, `Reference PDF ${slug}.pdf must pass firewall cleanly`);
    assert.ok(manifest[slug].pages.length === 7, `${slug} should have 7 illustrated slides`);
  }
});

test("10. Black Cat AI Companion defaults (white shirt + beige tie) & unowned item allowlist guard", async () => {
  const {
    DEFAULT_APPEARANCE,
    DEFAULT_OWNED_IDS,
    sanitizeAppearance,
    computeLevelFromXp,
  } = await import("../apps/api/dist/domain/ai-companion-catalog.js");
  assert.equal(DEFAULT_APPEARANCE.outfit, "office_white");
  assert.equal(DEFAULT_APPEARANCE.neckwear, "tie_beige");
  assert.equal(DEFAULT_APPEARANCE.furTone, "obsidian_amber");

  // Attempting to equip locked paid items or injected strings must fall back to defaults
  const sanitized = sanitizeAppearance(
    {
      outfit: "blazer_navy",
      neckwear: "tie_burgundy",
      headwear: "<script>alert(1)</script>",
      eyewear: "sunglasses_boss",
    },
    new Set(DEFAULT_OWNED_IDS),
  );
  assert.equal(sanitized.outfit, "office_white");
  assert.equal(sanitized.neckwear, "tie_beige");
  assert.equal(sanitized.headwear, "head_none");
  assert.equal(sanitized.eyewear, "none");

  // Once unlocked in ownedSet, equipping succeeds
  const unlockedSanitized = sanitizeAppearance(
    { outfit: "blazer_navy", neckwear: "tie_burgundy" },
    new Set([...DEFAULT_OWNED_IDS, "blazer_navy", "tie_burgundy"]),
  );
  assert.equal(unlockedSanitized.outfit, "blazer_navy");
  assert.equal(unlockedSanitized.neckwear, "tie_burgundy");
  assert.equal(computeLevelFromXp(0), 1);
  assert.equal(computeLevelFromXp(240), 3);
});
