import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import mysql from "mysql2/promise";
import { hash } from "bcryptjs";
import { Database } from "../../apps/api/dist/domain/database.js";
import { Identity, digest } from "../../apps/api/dist/domain/identity.js";
import { Recruitment } from "../../apps/api/dist/domain/recruitment.js";
import { createApp } from "../../apps/api/dist/app.js";
import { FixtureRepository } from "./fixtures.mjs";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

// Explicit test-server opt-in. Never accept the production DATABASE_URL here.
if (!process.env.IDENTITY_TEST_SERVER)
  throw new Error(
    "Set IDENTITY_TEST_SERVER to a disposable database server URI.",
  );
const server = new URL(process.env.IDENTITY_TEST_SERVER);
if (server.pathname !== "/" && server.pathname !== "")
  throw new Error("Test-server URI must not name an existing database.");
const connection = await mysql.createConnection(server.href);
const databaseName = "identity_test_" + randomBytes(6).toString("hex");
const evidence = [];
let app, db, webServer, browser;
try {
  const [[version]] = await connection.query("SELECT VERSION() AS version");
  await connection.query(
    `CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4`,
  );
  await connection.query(`USE \`${databaseName}\``);
  for (const name of [
    "001_domain.sql",
    "002_runtime.sql",
    "003_auth_limits.sql",
    "004_typescript_identity.sql",
    "005_career_goals.sql",
    "006_private_file_contents.sql",
    "007_appearance.sql",
  ]) {
    let sql = await readFile(
      new URL("../../database/" + name, import.meta.url),
      "utf8",
    );
    if (version.version.includes("MariaDB"))
      sql = sql.replaceAll("utf8mb4_0900_ai_ci", "utf8mb4_unicode_ci");
    sql = sql.replace(/^\s*--.*$/gm, "");
    for (const statement of sql.split(";").filter((value) => value.trim()))
      await connection.query(statement);
  }
  server.pathname = "/" + databaseName;
  process.env.DATABASE_URL = server.href;
  process.env.AUTH_SECRET = randomBytes(32).toString("hex");
  process.env.APP_URL = "http://localhost:3000";
  db = new Database();
  const identity = new Identity(db, process.env.AUTH_SECRET);
  const initial = await identity.register({
    email: "candidate@example.test",
    password: "correct horse battery",
    fullName: "Ứng viên kiểm thử",
    role: "CANDIDATE",
  });
  assert.equal(
    (await identity.current(initial.access)).email,
    "candidate@example.test",
  );
  assert.equal(initial.user.passwordHash, undefined);
  evidence.push("Registration persists user, profile and revocable session");
  await assert.rejects(
    identity.register({
      email: "admin@example.test",
      password: "correct horse battery",
      fullName: "Test",
      role: "ADMIN",
    }),
  );
  const rotated = await Promise.allSettled([
    identity.refresh(initial.refresh),
    identity.refresh(initial.refresh),
  ]);
  assert.equal(
    rotated.filter((value) => value.status === "fulfilled").length,
    1,
  );
  await assert.rejects(identity.current(initial.access));
  evidence.push(
    "Concurrent refresh allows exactly one successor and revokes old access",
  );
  const current = rotated.find((value) => value.status === "fulfilled").value;
  await identity.logout(current.access);
  await assert.rejects(identity.current(current.access));
  evidence.push("Logout revokes server session");
  const legacyHash = (await hash("legacy-password", 12)).replace(
    "$2b$",
    "$2y$",
  );
  await db.write(
    "users",
    { passwordHash: legacyHash },
    { id: initial.user.id },
  );
  const legacy = await identity.login({
    email: "candidate@example.test",
    password: "legacy-password",
  });
  assert.equal(legacy.user.id, initial.user.id);
  evidence.push("Existing PHP $2y$ bcrypt hash remains usable");
  const csrf = identity.csrf();
  identity.checkCsrf(csrf, csrf);
  assert.throws(() => identity.checkCsrf(csrf, "wrong"));
  assert.throws(() =>
    identity.checkCsrf("forged.signature", "forged.signature"),
  );
  evidence.push("CSRF rejects mismatch and forged double-submit cookies");
  await identity.requestToken("candidate@example.test", "RESET");
  const outbox = await db.one(
    "SELECT payload FROM mail_outbox WHERE recipient=?",
    ["candidate@example.test"],
  );
  const resetToken = JSON.parse(outbox.payload).token;
  const storedToken = await db.one(
    "SELECT * FROM identity_tokens WHERE token_hash=?",
    [digest(resetToken)],
  );
  assert.ok(storedToken);
  await identity.consumeToken(resetToken, "RESET", "new password with spaces");
  await assert.rejects(identity.current(legacy.access));
  await assert.rejects(
    identity.consumeToken(resetToken, "RESET", "another password"),
  );
  await assert.rejects(
    identity.login({
      email: "candidate@example.test",
      password: "legacy-password",
    }),
  );
  await identity.login({
    email: "candidate@example.test",
    password: "new password with spaces",
  });
  evidence.push(
    "Reset is single-use, changes password and revokes all prior sessions",
  );
  await identity.requestToken("candidate@example.test", "VERIFY");
  const verification = await db.one(
    "SELECT payload FROM mail_outbox WHERE template='VERIFY'",
  );
  await identity.consumeToken(JSON.parse(verification.payload).token, "VERIFY");
  assert.equal(
    (await db.record("users", { id: initial.user.id })).isVerified,
    true,
  );
  evidence.push("Verification consumes token and updates verified status");
  const before = await db.one("SELECT COUNT(*) n FROM users");
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.write("users", {
        email: "rollback@example.test",
        passwordHash: legacyHash,
        role: "CANDIDATE",
      });
      throw new Error("rollback");
    }),
  );
  assert.equal((await db.one("SELECT COUNT(*) n FROM users")).n, before.n);
  evidence.push("Database transaction rolls back partial mutation");
  const recruiterSession = await identity.register({
    email: "recruiter@example.test",
    password: "correct horse battery",
    fullName: "Nhà tuyển dụng kiểm thử",
    role: "RECRUITER",
  });
  const outsider = await identity.register({
    email: "outsider@example.test",
    password: "correct horse battery",
    fullName: "Tài khoản khác",
    role: "RECRUITER",
  });
  const company = await db.write("companies", {
    name: "Công ty kiểm thử",
    slug: "test-company",
  });
  await db.write("company_members", {
    companyId: company.id,
    userId: recruiterSession.user.id,
    role: "OWNER",
  });
  const job = await db.write("jobs", {
    companyId: company.id,
    createdBy: recruiterSession.user.id,
    title: "TypeScript engineer",
    description: "TypeScript and SQL",
    jobType: "FULL_TIME",
    level: "MID",
    requiredSkills: ["TypeScript"],
    status: "ACTIVE",
    publishedAt: new Date(Date.now() - 60000).toISOString(),
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
  });
  const cv = await db.write("cv_files", {
    userId: initial.user.id,
    fileUrl: "/api/v1/files/test.pdf",
    fileName: "test.pdf",
    fileSize: 100,
  });
  const recruitment = new Recruitment(db);
  const applies = await Promise.allSettled([
    recruitment.apply(initial.user, { jobId: job.id, cvFileId: cv.id }),
    recruitment.apply(initial.user, { jobId: job.id, cvFileId: cv.id }),
  ]);
  assert.equal(
    applies.filter((value) => value.status === "fulfilled").length,
    1,
  );
  const application = applies.find(
    (value) => value.status === "fulfilled",
  ).value;
  await assert.rejects(
    recruitment.change(outsider.user, application.id, "HR_REVIEW"),
  );
  await assert.rejects(recruitment.details(outsider.user, application.id));
  evidence.push(
    "ATS concurrent apply creates one application; unrelated recruiter cannot read or mutate",
  );
  await recruitment.withdraw(initial.user, application.id);
  await db.write(
    "jobs",
    { expiresAt: new Date(Date.now() - 60000).toISOString() },
    { id: job.id },
  );
  await assert.rejects(recruitment.reapply(initial.user, application.id));
  await db.write(
    "jobs",
    { expiresAt: new Date(Date.now() + 86400000).toISOString() },
    { id: job.id },
  );
  await recruitment.reapply(initial.user, application.id);
  evidence.push(
    "ATS reapply rejects expired jobs and succeeds only when reopened",
  );
  await recruitment.change(recruiterSession.user, application.id, "HR_REVIEW");
  await recruitment.offer(recruiterSession.user, application.id, {
    salaryAmount: 25000000,
    responseDeadline: new Date(Date.now() + 86400000).toISOString(),
  });
  const responses = await Promise.allSettled([
    recruitment.respond(initial.user, application.id, { action: "accept" }),
    recruitment.respond(initial.user, application.id, { action: "decline" }),
  ]);
  assert.equal(
    responses.filter((value) => value.status === "fulfilled").length,
    1,
  );
  const finalApplication = await db.record("applications", {
    id: application.id,
  });
  const finalOffer = await db.record("offers", {
    applicationId: application.id,
  });
  assert.equal(
    finalApplication.status,
    finalOffer.status === "ACCEPTED" ? "HIRED" : "REJECTED",
  );
  await assert.rejects(recruitment.withdraw(initial.user, application.id));
  evidence.push(
    "ATS concurrent offer responses produce one consistent terminal state",
  );
  app = await createApp(new FixtureRepository());
  await app.listen(0, "127.0.0.1");
  const origin = await app.getUrl();
  const csrfResponse = await fetch(origin + "/api/v1/auth/csrf");
  assert.equal(csrfResponse.status, 200);
  const cookie = csrfResponse.headers.getSetCookie()[0].split(";")[0];
  const token = (await csrfResponse.json()).csrfToken;
  const headers = {
    "Content-Type": "application/json",
    Origin: process.env.APP_URL,
    Cookie: cookie,
    "X-CSRF-Token": token,
  };
  assert.equal(
    (
      await fetch(origin + "/api/v1/auth/login", {
        method: "POST",
        headers: { ...headers, Origin: "https://attacker.test" },
        body: "{}",
      })
    ).status,
    403,
  );
  const login = await fetch(origin + "/api/v1/auth/login", {
    method: "POST",
    headers,
    body: JSON.stringify({
      email: "candidate@example.test",
      password: "new password with spaces",
    }),
  });
  assert.equal(login.status, 201);
  assert.ok(
    login.headers
      .getSetCookie()
      .every(
        (value) => value.includes("HttpOnly") && value.includes("SameSite=Lax"),
      ),
  );
  const loginBody = await login.json();
  assert.equal(loginBody.accessToken, undefined);
  const authHeaders = {
    ...headers,
    Cookie:
      cookie +
      "; " +
      login.headers
        .getSetCookie()
        .map((value) => value.split(";")[0])
        .join("; "),
  };
  const profile = await fetch(origin + "/api/v1/users/me/profile", {
    headers: authHeaders,
  });
  assert.equal(profile.status, 200);
  assert.equal((await profile.json()).profile.fullName, "Ứng viên kiểm thử");
  const update = await fetch(origin + "/api/v1/users/me/profile", {
    method: "PATCH",
    headers: authHeaders,
    body: JSON.stringify({ headline: "TypeScript engineer", userId: "not-me" }),
  });
  assert.equal(update.status, 200);
  assert.equal((await update.json()).userId, initial.user.id);
  const checklist = await fetch(
    origin + "/api/v1/users/me/onboarding-checklist",
    { headers: authHeaders },
  );
  assert.equal(checklist.status, 200);
  assert.ok((await checklist.json()).items.length >= 10);
  const createdGoal = await fetch(origin + "/api/v1/users/me/goals", {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      title: "Senior TypeScript Engineer",
      targetRole: "Senior Engineer",
      milestones: ["Complete architecture course", "Ship a portfolio project"],
    }),
  });
  assert.equal(createdGoal.status, 201, await createdGoal.clone().text());
  const goal = await createdGoal.json();
  assert.equal(goal.progress, 0);
  const changedGoal = await fetch(
    origin + `/api/v1/users/me/goals/${goal.id}`,
    {
      method: "PATCH",
      headers: authHeaders,
      body: JSON.stringify({
        milestones: goal.milestones.map((item, index) => ({
          ...item,
          completed: index === 0,
        })),
      }),
    },
  );
  assert.equal(changedGoal.status, 200);
  assert.equal((await changedGoal.json()).progress, 50);
  const listedGoals = await fetch(origin + "/api/v1/users/me/goals", {
    headers: authHeaders,
  });
  assert.equal((await listedGoals.json())[0].id, goal.id);
  evidence.push(
    "Persistent career goal create/list/update and progress calculation",
  );
  process.env.FILE_STORAGE = "database";
  const cvBytes = Buffer.from("%PDF-1.4\n% persistent CV test\n");
  const uploadedCv = await fetch(origin + "/api/v1/users/me/cv", {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      fileName: "resume.pdf",
      contentBase64: `data:application/pdf;base64,${cvBytes.toString("base64")}`,
    }),
  });
  assert.equal(uploadedCv.status, 201, await uploadedCv.clone().text());
  const uploadedFile = await uploadedCv.json();
  const storedKey = uploadedFile.fileUrl.split("/").at(-1);
  assert.deepEqual(
    (
      await db.one(
        "SELECT content FROM stored_file_contents WHERE storage_key=?",
        [storedKey],
      )
    ).content,
    cvBytes,
  );
  const downloadedCv = await fetch(origin + uploadedFile.fileUrl, {
    headers: authHeaders,
  });
  assert.equal(downloadedCv.status, 200);
  assert.deepEqual(Buffer.from(await downloadedCv.arrayBuffer()), cvBytes);
  const deletedCv = await fetch(
    origin + `/api/v1/users/me/cv/${uploadedFile.id}`,
    {
      method: "DELETE",
      headers: authHeaders,
    },
  );
  assert.equal(deletedCv.status, 200);
  assert.equal(
    await db.one(
      "SELECT content FROM stored_file_contents WHERE storage_key=?",
      [storedKey],
    ),
    null,
  );
  delete process.env.FILE_STORAGE;
  evidence.push(
    "CV upload, private download and deletion persist file bytes in MySQL",
  );
  const imageBytes = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXcAAAAASUVORK5CYII=",
    "base64",
  );
  async function uploadImage() {
    const response = await fetch(origin + "/api/v1/files/media", {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        contentBase64: `data:image/png;base64,${imageBytes.toString("base64")}`,
      }),
    });
    assert.equal(response.status, 201, await response.clone().text());
    return (await response.json()).url;
  }
  const avatarUrl = await uploadImage();
  assert.equal((await fetch(origin + avatarUrl)).status, 404);
  assert.equal(
    (await fetch(origin + avatarUrl, { headers: authHeaders })).status,
    200,
  );
  const avatarUpdate = await fetch(origin + "/api/v1/users/me/profile", {
    method: "PATCH",
    headers: authHeaders,
    body: JSON.stringify({ avatarUrl }),
  });
  assert.equal(avatarUpdate.status, 200);
  assert.equal((await fetch(origin + avatarUrl)).status, 200);
  const draftUrl = await uploadImage();
  const draftDelete = await fetch(origin + draftUrl, {
    method: "DELETE",
    headers: authHeaders,
  });
  assert.equal(draftDelete.status, 200);
  assert.equal(
    (await fetch(origin + draftUrl, { headers: authHeaders })).status,
    404,
  );
  const postImageUrl = await uploadImage();
  const createdPost = await fetch(origin + "/api/v1/social/posts", {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      content: "",
      mediaUrls: [postImageUrl],
      visibility: "PRIVATE",
    }),
  });
  assert.equal(createdPost.status, 201, await createdPost.clone().text());
  assert.equal((await fetch(origin + postImageUrl)).status, 404);
  assert.equal(
    (await fetch(origin + postImageUrl, { headers: authHeaders })).status,
    200,
  );
  evidence.push(
    "Profile and post images persist with owner and visibility access rules",
  );
  evidence.push(
    "HTTP identity cookies, origin protection, authenticated profile and owner isolation",
  );
  if (process.env.IDENTITY_BROWSER === "true") {
    process.env.APP_URL = "http://127.0.0.1:33118";
    const root = resolve(import.meta.dirname, "../..");
    webServer = spawn(
      process.execPath,
      [
        resolve(root, "node_modules/next/dist/bin/next"),
        "start",
        "-p",
        "33118",
        "-H",
        "127.0.0.1",
      ],
      {
        cwd: resolve(root, "apps/web"),
        env: { ...process.env, PUBLIC_API_ORIGIN: origin },
        windowsHide: true,
        stdio: "pipe",
      },
    );
    let ready = false;
    for (let attempt = 0; attempt < 60; attempt++) {
      try {
        ready = (await fetch(process.env.APP_URL + "/auth/sign-in")).ok;
        if (ready) break;
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    assert.ok(ready, "Next server starts");
    browser = await chromium.launch({
      channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
      headless: true,
    });
    const page = await browser.newPage();
    await page.goto(process.env.APP_URL + "/auth/sign-in");
    await page
      .getByLabel("Email", { exact: true })
      .fill("candidate@example.test");
    await page
      .getByLabel("Mật khẩu", { exact: true })
      .fill("new password with spaces");
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await page.waitForURL("**/profile");
    await page
      .getByLabel("Chức danh", { exact: true })
      .fill("Browser verified engineer");
    await page.getByRole("button", { name: "Lưu hồ sơ" }).click();
    await page
      .getByRole("status")
      .filter({ hasText: "Đã lưu hồ sơ." })
      .waitFor();
    await page.reload();
    await page.getByLabel("Chức danh", { exact: true }).waitFor();
    assert.equal(
      await page.getByLabel("Chức danh", { exact: true }).inputValue(),
      "Browser verified engineer",
    );
    await page.getByRole("button", { name: "Đăng xuất" }).click();
    await page.waitForURL("**/auth/sign-in");
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme });
      for (const width of [1365, 390]) {
        await page.setViewportSize({ width, height: 900 });
        for (const path of ["/", "/auth/sign-in", "/auth/sign-up"]) {
          await page.goto(process.env.APP_URL + path);
          await page.locator("h1").waitFor();
          assert.ok(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth + 1,
            ),
            `${path} no overflow at ${width} ${theme}`,
          );
          await page.screenshot({
            path: `test-results/identity-${path === "/" ? "home" : path.split("/").at(-1)}-${theme}-${width}.png`,
            fullPage: true,
          });
        }
      }
    }
    evidence.push(
      "Real browser: login, edit profile, persist across reload, logout; mobile/desktop in light/dark",
    );
  }
  await writeFile(
    "test-results/identity-integration.json",
    JSON.stringify(
      {
        databaseVersion: version.version,
        databaseName,
        collationAdapted: version.version.includes("MariaDB"),
        checks: evidence,
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify(
      { passed: evidence.length, evidence, databaseVersion: version.version },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  webServer?.kill();
  await app?.close();
  await db?.onModuleDestroy();
  await connection.end();
}
