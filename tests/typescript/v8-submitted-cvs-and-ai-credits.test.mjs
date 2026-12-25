import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  AI_BONUS_SCOPE_LABELS,
  formatDotInt,
  normalizeAiBonusScope,
} from "../../apps/api/dist/domain/monetization.js";

test("Admin AI Bonus Credits scope normalizer accepts ALL & valid feature keys and rejects arbitrary input", () => {
  assert.equal(normalizeAiBonusScope("ALL"), "ALL");
  assert.equal(normalizeAiBonusScope("mockEvalDaily"), "mockEvalDaily");
  assert.equal(normalizeAiBonusScope("voiceTtsDaily"), "voiceTtsDaily");
  assert.equal(normalizeAiBonusScope("eduAiDaily"), "eduAiDaily");
  assert.equal(normalizeAiBonusScope("studyDeckMonthly"), "studyDeckMonthly");
  assert.equal(normalizeAiBonusScope("DROP TABLE users"), "ALL");
  assert.equal(normalizeAiBonusScope(""), "ALL");
  assert.equal(normalizeAiBonusScope(undefined), "ALL");
  assert.ok(AI_BONUS_SCOPE_LABELS.ALL.includes("Dùng chung"));
});

test("CV Controller preserves extractedText on upload and supports safe RBAC-checked PDF inline preview", () => {
  const cvCtrl = readFileSync(
    new URL("../../apps/api/src/domain/cv-controller.ts", import.meta.url),
    "utf8",
  );
  assert.ok(
    cvCtrl.includes("extractedText: extractedText || null"),
    "CV upload must persist extractedText instead of overwriting it with null",
  );
  assert.ok(
    !cvCtrl.includes("...(extractedText ? { extractedText } : {}),\n          isPrimary: !existing,\n          extractedText: null"),
    "Regression check: trailing extractedText: null overwrite must stay removed",
  );
  assert.ok(
    cvCtrl.includes('const wantInline = isPdf && (inline === "1" || inline === "true")'),
    "Inline preview must be strictly restricted to application/pdf files",
  );
  assert.ok(
    cvCtrl.includes('"ORG_APPLICANTS_MANAGE"') && cvCtrl.includes('"ORG_INTERVIEW_SCORE"'),
    "Recruiters and hiring interviewers must pass org RBAC before accessing candidate CV files",
  );
});

test("Workspace Controller exposes Company Submitted CVs list, CV text reader, and HR assign route", () => {
  const wsCtrl = readFileSync(
    new URL("../../apps/api/src/domain/workspace-controller.ts", import.meta.url),
    "utf8",
  );
  assert.ok(wsCtrl.includes('@Get("companies/:companyId/applications")'));
  assert.ok(wsCtrl.includes('@Get("companies/:companyId/applications/:applicationId/cv-text")'));
  assert.ok(wsCtrl.includes('@Patch("companies/:companyId/applications/:applicationId/assign")'));
  assert.ok(wsCtrl.includes("applicationStats:"));
});

test("Monetization engine performs atomic FOR UPDATE spillover into user_ai_bonus_credits and Admin exposes ai-credits endpoints", () => {
  const monSrc = readFileSync(
    new URL("../../apps/api/src/domain/monetization.ts", import.meta.url),
    "utf8",
  );
  assert.ok(
    monSrc.includes("SELECT balance FROM user_ai_bonus_credits WHERE user_id=? AND feature=? FOR UPDATE"),
    "Bonus credit deduction must use row-level FOR UPDATE locking inside a transaction",
  );
  assert.ok(monSrc.includes("ensureAiBonusTables"));

  const adminSrc = readFileSync(
    new URL("../../apps/api/src/domain/admin-controller.ts", import.meta.url),
    "utf8",
  );
  assert.ok(adminSrc.includes('@Get("users/:id/ai-credits")'));
  assert.ok(adminSrc.includes('@Post("users/:id/ai-credits")'));
});

test("Migration 021 SQL is MariaDB/MySQL compatible and creates user_ai_bonus_credits + ledger", () => {
  const sql021 = readFileSync(
    new URL("../../database/021_user_ai_bonus_credits.sql", import.meta.url),
    "utf8",
  );
  assert.ok(sql021.includes("CREATE TABLE IF NOT EXISTS `user_ai_bonus_credits`"));
  assert.ok(sql021.includes("CREATE TABLE IF NOT EXISTS `user_ai_bonus_ledger`"));
  assert.ok(!sql021.includes("utf8mb4_0900_ai_ci"), "Must stay MariaDB compatible (utf8mb4_unicode_ci)");
});

test("Deterministic 3-digit dot grouping formats numbers consistently (1000 -> 1.000, 1000000 -> 1.000.000)", () => {
  assert.equal(formatDotInt(0), "0");
  assert.equal(formatDotInt(999), "999");
  assert.equal(formatDotInt(1000), "1.000");
  assert.equal(formatDotInt(21501), "21.501");
  assert.equal(formatDotInt(1000000), "1.000.000");
  assert.equal(formatDotInt(-50000), "-50.000");

  const webFmt = readFileSync(
    new URL("../../apps/web/lib/format.ts", import.meta.url),
    "utf8",
  );
  assert.ok(webFmt.includes("export function formatDotNumber"));
  assert.ok(webFmt.includes("export function formatDotInputValue"));
  assert.ok(webFmt.includes("export function parseDotNumber"));
  assert.ok(webFmt.includes("export function formatSignedDotNumber"));

  const monSrc = readFileSync(
    new URL("../../apps/api/src/domain/monetization.ts", import.meta.url),
    "utf8",
  );
  assert.ok(
    !monSrc.includes(".toLocaleString("),
    "API messages must use deterministic formatDotInt instead of environment-dependent toLocaleString",
  );
});
