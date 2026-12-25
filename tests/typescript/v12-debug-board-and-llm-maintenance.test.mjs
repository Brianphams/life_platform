import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

test("Polite LLM maintenance quote hides technical/provider errors from regular users while preserving details for Admins", async () => {
  const {
    LLM_USER_MAINTENANCE_MESSAGE,
    formatLlmMessageForActor,
    isLlmRelatedError,
  } = await import("../../apps/api/dist/domain/platform-errors.js");

  const techError =
    "Chưa gắn Google Gemini API Key hoặc OpenAI API Key (HTTP 429 rate_limit_exceeded)";

  // Regular users & guests NEVER see technical details or provider names
  for (const actor of [
    null,
    undefined,
    { id: "u1", role: "USER" },
    { id: "u2", role: "CANDIDATE" },
    { id: "u3", role: "RECRUITER" },
  ]) {
    const out = formatLlmMessageForActor(actor, techError);
    assert.equal(out, LLM_USER_MAINTENANCE_MESSAGE);
    assert.ok(!/gemini|openai|api key|429/i.test(out));
    assert.ok(out.includes("bảo trì"));
  }

  // Admins keep diagnostic details
  const adminOut = formatLlmMessageForActor(
    { id: "a1", role: "ADMIN" },
    techError,
  );
  assert.ok(adminOut.includes("Gemini") || adminOut.includes("429"));

  assert.equal(isLlmRelatedError("timeout", "/api/v1/interview/voice/speak"), true);
  assert.equal(isLlmRelatedError("OpenAI HTTP 503", "/api/v1/other"), true);
  assert.equal(isLlmRelatedError("Not found", "/api/v1/jobs"), false);
});

test("SanitizedExceptionFilter returns polite AI maintenance quote on LLM routes and logs to Debug Board", async () => {
  const {
    SanitizedExceptionFilter,
    registerUnhandledErrorReporter,
  } = await import("../../apps/api/dist/domain/security.js");

  const captured = [];
  registerUnhandledErrorReporter((payload) => {
    captured.push(payload);
  });

  const filter = new SanitizedExceptionFilter();
  let sentStatus = 0;
  let sentBody = null;
  const fakeHost = {
    switchToHttp: () => ({
      getRequest: () => ({
        method: "POST",
        url: "/api/v1/interview/quick-evaluate?foo=bar",
      }),
      getResponse: () => ({
        headersSent: false,
        status(code) {
          sentStatus = code;
          return {
            json(body) {
              sentBody = body;
            },
          };
        },
      }),
    }),
  };

  filter.catch(new Error("OpenAI sk-1234567890abcdef123456 HTTP 502 Bad Gateway"), fakeHost);

  assert.equal(sentStatus, 500);
  assert.equal(sentBody.code, "AI_MAINTENANCE");
  assert.ok(sentBody.message.includes("bảo trì"), `Expected polite maintenance message, got: ${sentBody.message}`);
  assert.ok(!/openai|sk-|502/i.test(sentBody.message));

  assert.equal(captured.length, 1);
  assert.equal(captured[0].source, "LLM_ERROR");
  assert.ok(!captured[0].message.includes("sk-1234567890"), "Captured debug log must redact API key");
});

test("recordPlatformError deduplicates fingerprints, keeps USER_REPORT distinct, and strips secrets from context", async () => {
  const {
    computeErrorFingerprint,
    recordPlatformError,
    getMemoryErrorRing,
  } = await import("../../apps/api/dist/domain/platform-errors.js");

  const fp1 = computeErrorFingerprint({
    source: "API_ERROR",
    errorCode: "ER_LOCK_DEADLOCK",
    routePath: "/api/v1/jobs/11111111-1111-4111-8111-111111111111",
    title: "Deadlock",
  });
  const fp2 = computeErrorFingerprint({
    source: "API_ERROR",
    errorCode: "ER_LOCK_DEADLOCK",
    routePath: "/api/v1/jobs/22222222-2222-4222-8222-222222222222",
    title: "Deadlock",
  });
  assert.equal(fp1, fp2, "UUID path segments must normalize to same fingerprint");

  const ur1 = computeErrorFingerprint({ source: "USER_REPORT", errorCode: "USER_AI", title: "Bug" });
  const ur2 = computeErrorFingerprint({ source: "USER_REPORT", errorCode: "USER_AI", title: "Bug" });
  assert.notEqual(ur1, ur2, "User reports must stay distinct per submission");

  const res = await recordPlatformError(
    {
      source: "LLM_ERROR",
      errorCode: "TEST_SCRUB",
      title: "LLM key leak test",
      message: "Failed with Bearer eyJhbGciOi.secret and mysql://user:pass@127.0.0.1/db",
      context: {
        password: "should-be-dropped",
        apiKey: "sk-secret",
        safeNote: "Normal diagnostic info",
      },
    },
    null,
  );
  assert.ok(res.referenceCode.startsWith("ERR-"));
  const top = getMemoryErrorRing()[0];
  assert.ok(!top.message.includes("eyJhbGciOi"));
  assert.ok(!top.message.includes("user:pass"));
  assert.equal(top.context?.password, undefined);
  assert.equal(top.context?.apiKey, undefined);
  assert.equal(top.context?.safeNote, "Normal diagnostic info");
});

test("Debug Board SQL, Admin UI, Footer bug reporter, Error Boundary, and Proxy allowlist are wired", () => {
  const readRel = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

  const sql024 = readRel("database/024_platform_error_debug_board.sql");
  assert.ok(sql024.includes("CREATE TABLE IF NOT EXISTS `platform_error_logs`"));
  assert.ok(!sql024.includes("utf8mb4_0900_ai_ci"));

  const schemaComplete = readRel("database/hostinger/01_life_schema_complete.sql");
  assert.ok(schemaComplete.includes("platform_error_logs"), "Hostinger complete schema must include platform_error_logs");

  const adminDash = readRel("apps/web/components/admin-dashboard.tsx");
  assert.ok(adminDash.includes("AdminDebugBoardPanel") && adminDash.includes("Debug & Báo lỗi"));

  const footer = readRel("apps/web/components/site-footer.tsx");
  assert.ok(footer.includes("GlobalClientErrorMonitor") && footer.includes("BugReportTrigger"));

  const errBoundary = readRel("apps/web/app/error.tsx");
  assert.ok(errBoundary.includes("reportClientCrashSilent"));

  const proxy = readRel("apps/web/proxy.ts");
  assert.ok(proxy.includes("system\\/error-reports$"));

  const voiceCtrl = readRel("apps/api/src/domain/interview-quick-voice-controller.ts");
  assert.ok(!voiceCtrl.includes("Gemini chưa phản hồi kịp lúc này"));
  assert.ok(voiceCtrl.includes("formatLlmMessageForActor"));

  // Runtime code must NOT auto-run CREATE TABLE DDL (schema is imported via phpMyAdmin SQL)
  const errStore = readRel("apps/api/src/domain/platform-errors.ts");
  const dbgCtrl = readRel("apps/api/src/domain/debug-board-controller.ts");
  assert.ok(!errStore.includes("CREATE TABLE"), "platform-errors.ts must not run runtime CREATE TABLE DDL");
  assert.ok(!dbgCtrl.includes("CREATE TABLE"), "debug-board-controller.ts must not run runtime CREATE TABLE DDL");
});
