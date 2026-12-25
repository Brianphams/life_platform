import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { createSign, generateKeyPairSync } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import {
  renderHmbLifeEmailHtml,
  sendViaSmtp,
} from "../../apps/api/dist/domain/mailer.js";
import { hashOtpCode } from "../../apps/api/dist/domain/otp.js";
import {
  buildGoogleAuthorizeUrl,
  createPkcePair,
  decodeOAuthTxCookie,
  encodeOAuthTxCookie,
  sanitizePostLoginRedirect,
  verifyGoogleIdToken,
} from "../../apps/api/dist/domain/google-oauth.js";

test("SMTP native client completes real RFC 5321 AUTH PLAIN + UTF-8 MIME delivery against local SMTP server", async () => {
  const receivedCommands = [];
  let inData = false;
  let dataPayload = "";

  const server = net.createServer((socket) => {
    socket.write("220 mock.hmblife.local ESMTP Ready\r\n");
    let buf = "";
    socket.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      while (true) {
        if (inData) {
          const endIdx = buf.indexOf("\r\n.\r\n");
          if (endIdx < 0) break;
          dataPayload = buf.slice(0, endIdx);
          buf = buf.slice(endIdx + 5);
          inData = false;
          socket.write("250 2.0.0 Message accepted\r\n");
          continue;
        }
        const idx = buf.indexOf("\r\n");
        if (idx < 0) break;
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        receivedCommands.push(line);
        if (line.startsWith("EHLO")) {
          socket.write("250-mock.hmblife.local\r\n250 AUTH PLAIN LOGIN\r\n");
        } else if (line.startsWith("AUTH PLAIN")) {
          socket.write("235 2.7.0 Authentication successful\r\n");
        } else if (line.startsWith("MAIL FROM") || line.startsWith("RCPT TO")) {
          socket.write("250 2.1.0 OK\r\n");
        } else if (line === "DATA") {
          inData = true;
          socket.write("354 Start mail input\r\n");
        } else if (line === "QUIT") {
          socket.write("221 Bye\r\n");
          socket.end();
        }
      }
    });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  try {
    const rendered = renderHmbLifeEmailHtml({
      eyebrow: "Xác thực OTP",
      heading: "Mã OTP xác thực HMB Life",
      intro: "Nhập mã bên dưới.",
      otpCode: "482910",
      expiryMinutes: 10,
    });
    const res = await sendViaSmtp(
      {
        host: "127.0.0.1",
        port,
        secure: false,
        user: "noreply@hmbagency.com",
        pass: "SuperSecretAppPass",
        fromName: "HMB Life",
        fromEmail: "noreply@hmbagency.com",
      },
      {
        to: "candidate@example.vn",
        subject: "[HMB Life] Mã OTP 6 số của bạn",
        html: rendered.html,
        text: rendered.text,
      },
    );
    assert.ok(res.messageId.includes("@hmbagency.com"));
    assert.ok(receivedCommands.some((c) => c.startsWith("AUTH PLAIN ")));
    assert.ok(receivedCommands.some((c) => c === "MAIL FROM:<noreply@hmbagency.com>"));
    assert.ok(receivedCommands.some((c) => c === "RCPT TO:<candidate@example.vn>"));
    assert.ok(dataPayload.includes("MIME-Version: 1.0"));
    assert.ok(dataPayload.includes("=?UTF-8?B?"));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Google OAuth PKCE S256, AES-256-GCM tx cookie, and RS256 JWKS ID Token cryptographic verification", async () => {
  process.env.AUTH_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";

  const pkce = createPkcePair();
  assert.ok(pkce.verifier.length >= 40);
  assert.ok(pkce.challenge.length >= 40);
  assert.notEqual(pkce.verifier, pkce.challenge);

  const authUrl = buildGoogleAuthorizeUrl({
    clientId: "test-client-id.apps.googleusercontent.com",
    callbackUrl: "https://life.hmbagency.com/api/v1/auth/google/callback",
    state: "state123",
    nonce: "nonce456",
    codeChallenge: pkce.challenge,
  });
  assert.ok(authUrl.includes("code_challenge_method=S256"));
  assert.ok(authUrl.includes("scope=openid+email+profile"));

  const encodedTx = encodeOAuthTxCookie({
    state: "state123",
    nonce: "nonce456",
    verifier: pkce.verifier,
    next: "/workspace",
    exp: Date.now() + 60_000,
  });
  const decodedTx = decodeOAuthTxCookie(encodedTx);
  assert.equal(decodedTx?.state, "state123");
  assert.equal(decodedTx?.next, "/workspace");
  assert.equal(sanitizePostLoginRedirect("//evil.com/phish"), "/feed");
  assert.equal(sanitizePostLoginRedirect("/auth/sign-in"), "/feed");

  // Sign a genuine RS256 JWT and verify against matching JWK
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "kid-test-1", use: "sig", alg: "RS256" };
  const signJwt = (claims) => {
    const h = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "kid-test-1" })).toString("base64url");
    const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
    const signer = createSign("RSA-SHA256");
    signer.update(`${h}.${p}`);
    const s = signer.sign(privateKey).toString("base64url");
    return `${h}.${p}.${s}`;
  };

  const now = Math.floor(Date.now() / 1000);
  const validJwt = signJwt({
    iss: "https://accounts.google.com",
    aud: "test-client-id.apps.googleusercontent.com",
    sub: "google-user-999",
    email: "MinhAnh@Example.vn",
    email_verified: true,
    name: "Nguyễn Minh Anh",
    picture: "https://lh3.googleusercontent.com/a/avatar.png",
    nonce: "nonce456",
    exp: now + 300,
  });
  const verified = await verifyGoogleIdToken(
    validJwt,
    "test-client-id.apps.googleusercontent.com",
    "nonce456",
    [jwk],
  );
  assert.equal(verified.sub, "google-user-999");
  assert.equal(verified.email, "minhanh@example.vn");
  assert.equal(verified.emailVerified, true);

  // Reject wrong audience & unverified email
  const wrongAudJwt = signJwt({
    iss: "https://accounts.google.com",
    aud: "other-client.apps.googleusercontent.com",
    sub: "google-user-999",
    email: "minhanh@example.vn",
    email_verified: true,
    nonce: "nonce456",
    exp: now + 300,
  });
  await assert.rejects(
    verifyGoogleIdToken(wrongAudJwt, "test-client-id.apps.googleusercontent.com", "nonce456", [jwk]),
  );

  const unverifiedEmailJwt = signJwt({
    iss: "https://accounts.google.com",
    aud: "test-client-id.apps.googleusercontent.com",
    sub: "google-user-999",
    email: "minhanh@example.vn",
    email_verified: false,
    nonce: "nonce456",
    exp: now + 300,
  });
  await assert.rejects(
    verifyGoogleIdToken(unverifiedEmailJwt, "test-client-id.apps.googleusercontent.com", "nonce456", [jwk]),
  );
});

test("6-digit OTP hashes are domain-separated by purpose & email", () => {
  const h1 = hashOtpCode("LOGIN_OTP", "User@HmbLife.vn", "123456", "secret-a");
  const h2 = hashOtpCode("LOGIN_OTP", "user@hmblife.vn", "123456", "secret-a");
  const h3 = hashOtpCode("ADMIN_2FA", "user@hmblife.vn", "123456", "secret-a");
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.equal(h1.length, 64);
});

test("Migration 022 & 04_life_rich_enrichment.sql are MariaDB compatible and idempotent", () => {
  const sql022 = readFileSync(new URL("../../database/022_real_auth_otp_and_google.sql", import.meta.url), "utf8");
  assert.ok(sql022.includes("CREATE TABLE IF NOT EXISTS `auth_otp_codes`"));
  assert.ok(sql022.includes("CREATE TABLE IF NOT EXISTS `oauth_accounts`"));
  assert.ok(sql022.includes("CREATE TABLE IF NOT EXISTS `notification_preferences`"));
  assert.ok(!sql022.includes("utf8mb4_0900_ai_ci"));

  const richPath = new URL("../../database/hostinger/04_life_rich_enrichment.sql", import.meta.url);
  assert.ok(existsSync(richPath), "04_life_rich_enrichment.sql must be generated");
  const richSql = readFileSync(richPath, "utf8");
  assert.ok(!richSql.includes("utf8mb4_0900_ai_ci"));
  assert.ok(richSql.includes("SET @active_admin_id = COALESCE("));
  assert.ok(richSql.includes("INSERT IGNORE INTO `interview_sessions`"));
  assert.ok(richSql.includes("INSERT IGNORE INTO `ai_screening_results`"));
  assert.ok(!richSql.includes("INSERT IGNORE INTO `site_visit_daily`"), "No synthetic fake site visits should be seeded");
  assert.ok(!richSql.includes("DELETE FROM `site_visit_daily`"), "Enrichment SQL must never wipe live site visits");
});

test("Stitch Design System, Zootopia Miu sprites, Auth wiring, and Admin Secret Vault are wired", () => {
  assert.ok(
    existsSync(new URL("../../apps/web/public/images/mascot/zootopia-cat/friendly/idle.webp", import.meta.url)),
    "Zootopia Miu friendly sprite must exist in public/images/mascot/zootopia-cat/friendly/",
  );
  const layoutSrc = readFileSync(new URL("../../apps/web/app/layout.tsx", import.meta.url), "utf8");
  assert.ok(layoutSrc.includes('import "./stitch-design-system.css"'));
  const authFormSrc = readFileSync(new URL("../../apps/web/components/auth-form.tsx", import.meta.url), "utf8");
  assert.ok(authFormSrc.includes("/api/v1/auth/google/start"));
  assert.ok(authFormSrc.includes("/api/v1/auth/otp/request"));
  assert.ok(authFormSrc.includes("OtpSixBox"));
  const adminPanelSrc = readFileSync(new URL("../../apps/web/components/admin-data-ai-panel.tsx", import.meta.url), "utf8");
  assert.ok(adminPanelSrc.includes("<AdminSecretVault"));
});
