import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  decryptSecret,
  encryptSecret,
  extractClientIp,
  isAllowedOrigin,
  sanitizeLogMessage,
} from "../../apps/api/dist/domain/security.js";
import { resolveMysqlPoolOptions } from "../../apps/api/dist/db-config.js";
import {
  convertPptxToPdfNative,
  isStudyAssetOwnedBy,
  recordStudyAssetOwner,
  resolveSafeStudyAssetFile,
} from "../../apps/api/dist/domain/study-visual-assets.js";
import { extractStudyFileSource } from "../../apps/api/dist/domain/study-source-extractor.js";
import { synthesizeCourseStudio } from "../../apps/api/dist/domain/edu-studio.js";
import { createApp } from "../../apps/api/dist/app.js";
import { FixtureRepository, companyId } from "./fixtures.mjs";

test("SEC-01: AES-256-GCM at-rest encryption protects AI keys and roundtrips cleanly", () => {
  const prev = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  try {
    const rawKey = "AIza" + "SyDemoTestSecretKeyForEncryptionCheck12345";
    const encrypted = encryptSecret(rawKey);
    assert.ok(encrypted.startsWith("enc:v1:"));
    assert.ok(!encrypted.includes("AIzaSy"));
    assert.ok(!encrypted.includes(rawKey));
    assert.equal(decryptSecret(encrypted), rawKey);
    // Legacy plaintext fallback works seamlessly during migration
    assert.equal(decryptSecret("legacy-plain-key"), "legacy-plain-key");
  } finally {
    if (prev === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prev;
  }
});

test("SEC-02: Reverse-proxy IP extraction, origin allowlist, and log redaction", () => {
  assert.equal(
    extractClientIp({
      headers: { "x-forwarded-for": "203.0.113.42, 10.0.0.1" },
      socket: { remoteAddress: "127.0.0.1" },
    }),
    "203.0.113.42",
  );
  assert.equal(
    extractClientIp({
      headers: { "cf-connecting-ip": "198.51.100.7", "x-forwarded-for": "10.0.0.1" },
      socket: { remoteAddress: "127.0.0.1" },
    }),
    "198.51.100.7",
  );

  const prevApp = process.env.APP_URL;
  const prevAllowed = process.env.ALLOWED_ORIGINS;
  process.env.APP_URL = "https://hmblife.vn";
  process.env.ALLOWED_ORIGINS = "https://www.hmblife.vn";
  try {
    assert.equal(isAllowedOrigin("https://hmblife.vn"), true);
    assert.equal(isAllowedOrigin("https://www.hmblife.vn"), true);
    assert.equal(isAllowedOrigin("https://evil.example.com"), false);
  } finally {
    if (prevApp === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = prevApp;
    if (prevAllowed === undefined) delete process.env.ALLOWED_ORIGINS;
    else process.env.ALLOWED_ORIGINS = prevAllowed;
  }

  const scrubbed = sanitizeLogMessage(
    `Failed connecting mysql://root:Sup3rS3cret!@db.hostinger.net/life with Bearer abc.123 and ${"sk-proj-" + "1234567890abcdefghijklmnop"}`,
  );
  assert.ok(!scrubbed.includes("Sup3rS3cret"));
  assert.ok(!scrubbed.includes("abc.123"));
  assert.ok(!scrubbed.includes("sk-proj-123456"));
});

test("DB-01: Discrete Hostinger DB_* env vars handle special-char passwords cleanly", () => {
  const prevUrl = process.env.DATABASE_URL;
  const prevHost = process.env.DB_HOST;
  const prevUser = process.env.DB_USER;
  const prevPass = process.env.DB_PASSWORD;
  const prevName = process.env.DB_NAME;
  delete process.env.DATABASE_URL;
  process.env.DB_HOST = "127.0.0.1";
  process.env.DB_USER = "u123_life";
  process.env.DB_PASSWORD = "P@ss#Word$%2026!";
  process.env.DB_NAME = "u123_life_db";
  try {
    const opts = resolveMysqlPoolOptions();
    assert.equal(opts.host, "127.0.0.1");
    assert.equal(opts.user, "u123_life");
    assert.equal(opts.password, "P@ss#Word$%2026!");
    assert.equal(opts.database, "u123_life_db");
    assert.equal(opts.multipleStatements, false);
  } finally {
    if (prevUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevUrl;
    if (prevHost === undefined) delete process.env.DB_HOST;
    else process.env.DB_HOST = prevHost;
    if (prevUser === undefined) delete process.env.DB_USER;
    else process.env.DB_USER = prevUser;
    if (prevPass === undefined) delete process.env.DB_PASSWORD;
    else process.env.DB_PASSWORD = prevPass;
    if (prevName === undefined) delete process.env.DB_NAME;
    else process.env.DB_NAME = prevName;
  }
});

test("SQL-01: Hostinger phpMyAdmin SQL bundle contains 0 MariaDB-incompatible collations", () => {
  const sqlPath = path.resolve("database/hostinger/00_life_all_in_one_with_demo.sql");
  const sql = fs.readFileSync(sqlPath, "utf8");
  assert.ok(!sql.includes("utf8mb4_0900_ai_ci"), "Must not use MySQL-8-only collation");
  assert.ok(!/ADD COLUMN IF NOT EXISTS/i.test(sql), "Must not use MariaDB-only ALTER syntax");
  assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS `platform_assets`"));
  assert.ok(sql.includes("preset-logo-tech-saas"));
});

test("SEC-03: Study assets block inline SVG XSS, dotfiles, and enforce per-user ownership & safe PPTX mode", async () => {
  const prevStorage = process.env.STORAGE_ROOT;
  const prevNative = process.env.ENABLE_NATIVE_PPTX_CONVERTER;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hmb-sec-study-"));
  process.env.STORAGE_ROOT = tmpDir;
  delete process.env.ENABLE_NATIVE_PPTX_CONVERTER;
  try {
    const sha = "a".repeat(64);
    const assetDir = path.join(tmpDir, "study-sources", sha);
    fs.mkdirSync(assetDir, { recursive: true });
    fs.writeFileSync(path.join(assetDir, "media_evil.svg"), "<svg><script>alert(1)</script></svg>");
    fs.writeFileSync(path.join(assetDir, "media_ok.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));

    assert.equal(resolveSafeStudyAssetFile(sha, "media_evil.svg"), null, "SVG must never be served inline");
    assert.equal(resolveSafeStudyAssetFile(sha, ".owners.json"), null, "Dotfiles must never be served");
    assert.equal(resolveSafeStudyAssetFile(sha, "../escape.png"), null, "Traversal must be rejected");

    const ok = resolveSafeStudyAssetFile(sha, "media_ok.png");
    assert.ok(ok && ok.mimeType === "image/png");

    recordStudyAssetOwner(sha, "user-alice");
    assert.equal(isStudyAssetOwnedBy(sha, "user-alice"), true);
    assert.equal(isStudyAssetOwnedBy(sha, "user-bob"), false);

    // Native PowerPoint/LibreOffice conversion stays disabled by default
    const converted = await convertPptxToPdfNative(
      path.join(assetDir, "source.pptx"),
      path.join(assetDir, "rendered.pdf"),
    );
    assert.equal(converted, false);
  } finally {
    if (prevStorage === undefined) delete process.env.STORAGE_ROOT;
    else process.env.STORAGE_ROOT = prevStorage;
    if (prevNative === undefined) delete process.env.ENABLE_NATIVE_PPTX_CONVERTER;
    else process.env.ENABLE_NATIVE_PPTX_CONVERTER = prevNative;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("SEC-04: extractClientIp resists forged headers from direct public sockets and client-prepended XFF", () => {
  // Direct public socket must NOT trust client-forged CF-Connecting-IP / X-Forwarded-For
  assert.equal(
    extractClientIp({
      headers: {
        "cf-connecting-ip": "1.2.3.4",
        "x-forwarded-for": "5.6.7.8",
      },
      socket: { remoteAddress: "198.51.100.55" },
    }),
    "198.51.100.55",
  );
  // Behind a local reverse proxy, rightmost non-private hop defeats client-prepended spoofed IPs
  assert.equal(
    extractClientIp({
      headers: { "x-forwarded-for": "1.1.1.1, 203.0.113.99, 10.0.0.5" },
      socket: { remoteAddress: "127.0.0.1" },
    }),
    "203.0.113.99",
  );
});

test("SEC-05: API responses carry sandbox CSP and block unauthenticated ad-click/AI/feedback mutations", async () => {
  const prevSecret = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "test-only-auth-secret-that-is-long-enough-1234";
  const app = await createApp(new FixtureRepository());
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  try {
    const healthRes = await fetch(`${base}/health`);
    assert.equal(healthRes.status, 200);
    const csp = healthRes.headers.get("content-security-policy") || "";
    assert.ok(csp.includes("default-src 'none'") && csp.includes("sandbox"));

    for (const ep of [
      `/api/v1/workspace/campaigns/${companyId}/click`,
      `/api/v1/companies/${companyId}/ask`,
      `/api/v1/ai/feedback`,
      `/api/v1/workspace/companies/${companyId}/wallet/topup`,
    ]) {
      const res = await fetch(`${base}${ep}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:3000",
        },
        body: JSON.stringify({ question: "test", amountVnd: 100000, evalLogId: companyId, rating: 1 }),
      });
      assert.ok(
        res.status === 401 || res.status === 403,
        `Expected 401/403 on unauthenticated POST ${ep}, got ${res.status}`,
      );
    }
  } finally {
    await app.close();
    if (prevSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prevSecret;
  }
});

test("SEC-06: Study parser tolerates out-of-range numeric entities and sanitizes untrusted visual asset URLs", async () => {
  const html = Buffer.from(
    "<html><head><title>Safe Doc &#99999999;</title></head><body><p>Valid study text content that is plenty long enough for extraction &#x9999999; and clean notes.</p></body></html>",
    "utf8",
  );
  const extracted = await extractStudyFileSource({
    fileName: "notes.html",
    mimeType: "text/html",
    bytes: html,
  });
  assert.ok(extracted.extractedText.includes("Valid study text content"));

  const studio = synthesizeCourseStudio(
    {
      id: "deck-1",
      title: "Demo Deck",
      skillName: "Security",
      slides: [
        {
          id: "s1",
          order: 1,
          nodeId: "n1",
          title: "Slide 1",
          summary: "Summary",
          bullets: ["Point 1"],
          visualAsset: {
            kind: "IMAGE_OVERLAY",
            sha256: "b".repeat(64),
            assetUrl: "https://evil.example.com/steal.png",
          },
        },
      ],
      quiz: [],
    },
    { isCustomDeck: true },
  );
  assert.equal(studio.slides[0]?.visualAsset?.assetUrl, "");
});
