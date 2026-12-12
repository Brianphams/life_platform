import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createConnection } from "mysql2/promise";
import { chromium, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";

const base = "http://127.0.0.1:3200";
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.pathname, "/talentflow");
const db = await createConnection(process.env.DATABASE_URL);
const email = `smoke-${randomUUID()}@example.test`;
const password = randomUUID() + "!Aa";
const evidence = [];
let browser;
try {
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const page = await browser.newPage();
  for (const path of [
    "/profile",
    "/network",
    "/messages",
    "/saved-jobs",
    "/cv-builder",
    "/recruiter/dashboard",
  ]) {
    await page.goto(base + path);
    await expect(
      page.getByText(/Vui lòng đăng nhập hoặc đăng ký để/),
    ).toBeVisible();
    assert.equal(new URL(page.url()).pathname, path);
  }
  evidence.push(
    "Guest pages show contextual login/signup links without redirect loops",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await mkdir("test-results/local-db", { recursive: true });
  await page.screenshot({
    path: "test-results/local-db/guest-mobile.png",
    fullPage: true,
  });
  await page.goto(base + "/profile");
  await page
    .getByRole("link", { name: "Đăng ký tài khoản", exact: true })
    .click();
  await page
    .getByLabel("Họ và tên", { exact: true })
    .fill("Kiểm thử kết nối DB");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page
    .getByRole("button", { name: "Tạo tài khoản", exact: true })
    .click();
  await page.waitForURL("**/profile");
  await page
    .getByLabel("Chức danh", { exact: true })
    .fill("Persisted to real MariaDB");
  await page.getByRole("button", { name: "Lưu hồ sơ", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Đã lưu hồ sơ." }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Chức danh", { exact: true })).toHaveValue(
    "Persisted to real MariaDB",
  );
  const [rows] = await db.execute(
    "SELECT p.headline,u.password_hash FROM users u JOIN user_profiles p ON p.user_id=u.id WHERE u.email=?",
    [email],
  );
  assert.equal(rows[0].headline, "Persisted to real MariaDB");
  assert.notEqual(rows[0].password_hash, password);
  evidence.push(
    "Browser registration + profile edit persist in MariaDB and survive reload; password hashed",
  );
  await page.getByRole("button", { name: "Đăng xuất", exact: true }).click();
  await page.waitForURL("**/auth/sign-in");
  await page.goto(base + "/saved-jobs");
  await page
    .locator(".account-gate")
    .getByRole("link", { name: "Đăng nhập", exact: true })
    .click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.waitForURL("**/saved-jobs");
  await expect(page.locator(".account-gate")).toHaveCount(0);
  evidence.push(
    "Logout and real login succeed; login returns to requested page",
  );
  await page.route("**/api/v1/auth/me", (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: "{}" }),
  );
  await page.goto(base + "/network");
  await expect(
    page.getByRole("heading", { name: "Chưa thể kết nối dịch vụ tài khoản" }),
  ).toBeVisible();
  await expect(
    page.getByText(/Vui lòng đăng nhập hoặc đăng ký để/),
  ).toHaveCount(0);
  evidence.push(
    "Backend outage is distinct from guest state; mobile guest screen has no overflow",
  );
  await writeFile(
    "test-results/local-db/report.json",
    JSON.stringify({ passed: evidence.length, evidence }, null, 2),
  );
  console.log(JSON.stringify({ passed: evidence.length, evidence }, null, 2));
} finally {
  await browser?.close();
  const [users] = await db.execute("SELECT id FROM users WHERE email=?", [
    email,
  ]);
  for (const user of users) {
    await db.execute("DELETE FROM auth_sessions WHERE user_id=?", [user.id]);
    await db.execute("DELETE FROM user_profiles WHERE user_id=?", [user.id]);
    await db.execute("DELETE FROM users WHERE id=?", [user.id]);
  }
  await db.end();
}
