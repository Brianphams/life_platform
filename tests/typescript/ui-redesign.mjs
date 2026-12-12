import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, expect } from "@playwright/test";
import { createApp } from "../../apps/api/dist/app.js";
import { FixtureRepository } from "./fixtures.mjs";
const root = resolve(import.meta.dirname, "../..");
const api = await createApp(new FixtureRepository(4));
await api.listen(0, "127.0.0.1");
const probe = createServer();
await new Promise((r) => probe.listen(0, "127.0.0.1", r));
const port = probe.address().port;
await new Promise((r) => probe.close(r));
const server = spawn(
  process.execPath,
  [
    resolve(root, "node_modules/next/dist/bin/next"),
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ],
  {
    cwd: resolve(root, "apps/web"),
    windowsHide: true,
    env: {
      ...process.env,
      PUBLIC_API_ORIGIN: await api.getUrl(),
      SITE_URL: `http://127.0.0.1:${port}`,
      SEO_INDEXABLE: "false",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let logs = "";
server.stdout.on("data", (x) => (logs += x));
server.stderr.on("data", (x) => (logs += x));
const base = `http://127.0.0.1:${port}`;
let browser;
let checks = 0;
const errors = [];
function check(v, label) {
  assert.ok(v, label);
  checks++;
  console.log("PASS", label);
}
const me = {
  id: "user-1",
  email: "preview@example.test",
  profile: {
    fullName: "Nguyễn Minh Thư",
    headline: "Frontend Engineer",
    location: "Hồ Chí Minh",
    about: "Xây dựng sản phẩm web dễ sử dụng và dễ tiếp cận.",
  },
};
const colleague = {
  id: "user-2",
  profile: {
    fullName: "Lê Quang Huy",
    headline: "Product Designer · Thiết kế sản phẩm số",
    location: "Hà Nội",
  },
  mutualCount: 3,
};
const conversation = {
  id: "conversation-1",
  type: "DIRECT",
  participants: [{ userId: "user-2", user: colleague }],
  messages: [],
};
let mode = "data";
let requests = [];
try {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(base + "/robots.txt")).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
    headless: true,
  });
  const page = await browser.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname.slice("/api/v1/".length);
    requests.push({ path, method: req.method(), body: req.postData() });
    const json = (data, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    if (path === "auth/me") return json(me);
    if (path === "auth/csrf") return json({ csrfToken: "test-only" });
    if (req.method() !== "GET")
      return json({ message: "Không thể lưu: lỗi kiểm thử." }, 503);
    if (mode === "error")
      return json({ message: "Dịch vụ tạm thời không khả dụng." }, 503);
    if (path === "users/me/profile") return json({ profile: me.profile });
    if (path === "privacy/settings")
      return json({
        profileVisibility: "PUBLIC",
        allowMessages: "CONNECTIONS",
        showActivity: true,
        showConnections: true,
      });
    if (mode === "empty") return json([]);
    if (path === "social/connections")
      return json([
        {
          id: "connection-1",
          status: "PENDING",
          requesterId: "user-2",
          addresseeId: "user-1",
          requester: colleague,
          addressee: me,
        },
      ]);
    if (path === "social/connections/suggestions")
      return json([
        colleague,
        {
          id: "user-3",
          profile: {
            fullName: "Trần Gia Linh",
            headline: "Software Engineer · React & TypeScript",
            location: "Hồ Chí Minh",
          },
          mutualCount: 2,
        },
      ]);
    if (path === "feed")
      return json([
        {
          id: "post-1",
          content:
            "Chia sẻ từ dự án gần đây: nhóm của mình đã cải thiện trải nghiệm tìm kiếm bằng cách thử nghiệm với người dùng trước khi viết code. Bạn thường bắt đầu một tính năng mới như thế nào?",
          visibility: "PUBLIC",
          createdAt: "2026-10-20T08:00:00Z",
          likeCount: 12,
          commentCount: 0,
          userReaction: null,
          author: colleague,
          comments: [],
        },
      ]);
    if (path === "messages/conversations") return json([conversation]);
    if (path === "messages/conversations/conversation-1")
      return json([
        {
          id: "message-1",
          senderId: "user-2",
          content:
            "Chào Thư, mình muốn trao đổi thêm về dự án thiết kế sản phẩm. Bạn có thời gian trong tuần này không?",
          sentAt: "2026-10-20T08:00:00Z",
        },
      ]);
    if (path === "notifications")
      return json([
        {
          id: "notification-1",
          title: "Lời mời kết nối mới",
          body: "Lê Quang Huy muốn kết nối với bạn.",
          type: "CONNECTION_REQUEST",
          isRead: false,
          createdAt: "2026-10-20T08:00:00Z",
          data: { url: "/network" },
        },
      ]);
    if (path === "users/me/saved-jobs")
      return json([
        {
          jobId: "22222222-2222-4222-8222-222222222222",
          job: {
            id: "22222222-2222-4222-8222-222222222222",
            title: "Frontend Engineer",
            company_name: "Công ty kiểm thử",
            location: "Hồ Chí Minh",
            level: "MID",
            min_salary: 25000000,
            max_salary: 35000000,
            salary_currency: "VND",
            tags: ["React", "TypeScript"],
          },
        },
      ]);
    return json([]);
  });
  await mkdir(resolve(root, "test-results/redesign"), { recursive: true });
  for (const width of [1365, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of [
      "/network",
      "/feed",
      "/messages?conversationId=conversation-1",
      "/cv-builder",
      "/saved-jobs",
      "/notifications",
      "/profile",
      "/settings/privacy",
      "/auth/sign-in",
    ]) {
      await page.goto(base + path);
      await page.locator("h1").first().waitFor();
      await page.waitForTimeout(250);
      check(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${width}px ${path}: content fits`,
      );
      const slug = path.split("?")[0].replaceAll("/", "-").slice(1);
      await page.screenshot({
        path: resolve(root, `test-results/redesign/${slug}-${width}.png`),
        fullPage: true,
      });
    }
  }
  await page.goto(base + "/network");
  const menu = page.getByRole("button", { name: "Khám phá", exact: true });
  await menu.click();
  check(
    await page
      .getByRole("navigation", { name: "Tài khoản và công cụ" })
      .isVisible(),
    "mobile tools menu opens",
  );
  await page.keyboard.press("Escape");
  check(
    (await menu.getAttribute("aria-expanded")) === "false",
    "Escape closes menu",
  );
  check(
    await menu.evaluate((el) => el === document.activeElement),
    "Escape returns focus to trigger",
  );
  check(
    (await page
      .locator('.tf-nav a[aria-current="page"]')
      .getAttribute("href")) === "/network",
    "navigation marks active route",
  );
  await page.getByRole("button", { name: "Chấp nhận", exact: true }).click();
  await page.getByRole("alert").filter({ hasText: "lỗi kiểm thử" }).waitFor();
  check(
    requests.some(
      (r) =>
        r.path === "social/connections/connection-1/status" &&
        r.method === "PATCH" &&
        JSON.parse(r.body).status === "ACCEPTED",
    ),
    "invitation acceptance uses existing API contract",
  );
  check(
    await page
      .getByRole("button", { name: "Chấp nhận", exact: true })
      .isVisible(),
    "failed acceptance keeps invitation",
  );
  await page.goto(base + "/messages?conversationId=conversation-1");
  await page.getByLabel("Nội dung tin nhắn").fill("Bản nháp phải được giữ lại");
  await page.getByRole("button", { name: "Gửi tin nhắn", exact: true }).click();
  await page.locator(".form-error").waitFor({ state: "visible" });
  await expect(page.getByLabel("Nội dung tin nhắn")).toHaveValue(
    "Bản nháp phải được giữ lại",
  );
  check(
    (await page.getByLabel("Nội dung tin nhắn").inputValue()) ===
      "Bản nháp phải được giữ lại",
    "failed send restores draft",
  );
  check(
    (await page
      .locator(".chat-msg-bubble")
      .filter({ hasText: "Bản nháp phải được giữ lại" })
      .count()) === 0,
    "failed message is not shown as delivered",
  );
  await page.goto(base + "/cv-builder");
  await page.getByLabel("Họ và tên", { exact: true }).fill("Nguyễn Minh Thư");
  await page.getByRole("button", { name: "Lưu nháp", exact: true }).click();
  await page.locator(".form-error").waitFor({ state: "visible" });
  check(
    (await page.getByLabel("Họ và tên", { exact: true }).inputValue()) ===
      "Nguyễn Minh Thư",
    "failed CV save preserves content",
  );
  check(
    !(await page.locator("main").innerText()).includes("Đã lưu bản sao"),
    "failed CV save never claims local backup",
  );
  await page.emulateMedia({ media: "print" });
  check(
    !(await page.locator(".cv-editor-card").isVisible()),
    "PDF print hides editor controls",
  );
  check(
    await page.locator(".cv-sheet-paper").isVisible(),
    "PDF print retains CV paper",
  );
  await page.emulateMedia({ media: "screen" });
  await page.goto(base + "/feed");
  await page.getByRole("button", { name: /Chia sẻ kiến thức/ }).click();
  await page.locator("textarea").fill("Bài viết chưa được gửi");
  await page.getByRole("button", { name: "Đăng bài", exact: true }).click();
  await page.locator(".form-error").waitFor({ state: "visible" });
  check(
    (await page.locator("textarea").inputValue()) === "Bài viết chưa được gửi",
    "failed post preserves draft",
  );
  check(
    (await page
      .locator(".feed-post-card")
      .filter({ hasText: "Bài viết chưa được gửi" })
      .count()) === 0,
    "failed post is not published locally",
  );
  await page.goto(base + "/saved-jobs");
  await expect(page.locator(".job-salary-badge")).toContainText("25.000.000");
  check(true, "saved job salary uses API fields");
  mode = "empty";
  for (const path of [
    "/network",
    "/feed",
    "/messages",
    "/saved-jobs",
    "/notifications",
  ]) {
    await page.goto(base + path);
    await page.waitForTimeout(250);
    check(
      !(await page.locator("main").innerText()).includes("Shopee"),
      `${path}: empty response has no demo records`,
    );
  }
  mode = "error";
  await page.goto(base + "/network");
  await page.locator(".form-error").waitFor({ state: "visible" });
  check(
    (await page.locator(".form-error").innerText()).includes("không khả dụng"),
    "unavailable state shows actionable error",
  );
  mode = "data";
  await page.goto(base + "/settings/appearance");
  await page.getByLabel("Chủ đề").selectOption("dark");
  check(
    (await page.locator("html").getAttribute("data-theme")) === "dark",
    "dark theme applied",
  );
  await page.reload();
  await page.waitForTimeout(250);
  check(
    (await page.locator("html").getAttribute("data-theme")) === "dark",
    "theme persists after reload",
  );
  await page.getByLabel("Chủ đề").selectOption("light");
  check(
    (await page.locator('link[href*="fonts.googleapis.com"]').count()) === 0,
    "fonts are self-hosted",
  );
  check(errors.length === 0, `no JS exceptions: ${errors.join("; ")}`);
  await writeFile(
    resolve(root, "test-results/redesign/report.json"),
    JSON.stringify({ checks, errors, viewports: [1365, 390] }, null, 2),
  );
  console.log(`${checks} UI checks passed.`);
} finally {
  await browser?.close();
  server.kill();
  await api.close();
}
