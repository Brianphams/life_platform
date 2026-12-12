import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { createApp } from "../../apps/api/dist/app.js";
import {
  FixtureRepository,
  activeId,
  expiredId,
  draftId,
  companyId,
} from "./fixtures.mjs";

// Fixture data lives only in tests. Never add a demo fallback to production services.
const root = resolve(import.meta.dirname, "../.."),
  web = resolve(root, "apps/web");
const next = resolve(root, "node_modules/next/dist/bin/next");
const repo = new FixtureRepository(105),
  app = await createApp(repo);
let server,
  browser,
  log = "",
  checks = 0;
function check(value, message) {
  assert.ok(value, message);
  checks++;
  console.log(`PASS ${message}`);
}
async function run(args, env) {
  const child = spawn(process.execPath, [next, ...args], {
    cwd: web,
    env,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (s) => (output += s));
  child.stderr.on("data", (s) => (output += s));
  const [code] = await once(child, "exit");
  assert.equal(code, 0, output);
  console.log(output);
}
try {
  await app.listen(0, "127.0.0.1");
  const probe = createServer();
  await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const env = {
    ...process.env,
    NEXT_TELEMETRY_DISABLED: "1",
    PUBLIC_API_ORIGIN: await app.getUrl(),
    SITE_URL: "https://talentflow.example",
    SEO_INDEXABLE: "true",
  };
  await run(["build", "--webpack"], env);
  server = spawn(
    process.execPath,
    [next, "start", "--hostname", "127.0.0.1", "--port", String(port)],
    { cwd: web, env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
  );
  server.stdout.on("data", (s) => (log += s));
  server.stderr.on("data", (s) => (log += s));
  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${base}/robots.txt`)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  assert.ok(ready, log);
  const read = async (path) => {
    const res = await fetch(base + path);
    return { res, text: await res.text() };
  };
  let result = await read("/");
  check(
    result.res.status === 200 && result.text.includes("React Developer"),
    "PUB-01 home SSR includes live API content",
  );
  result = await read("/jobs?q=React");
  check(
    result.text.includes("React Developer") &&
      !result.text.includes("PHP Engineer"),
    "PUB-01 filter works without client JS",
  );
  check(
    /name="robots" content="noindex/.test(result.text),
    "PUB-04 filtered search noindex",
  );
  result = await read("/jobs?page=2");
  check(
    result.text.includes("https://talentflow.example/jobs?page=2"),
    "PUB-04 pagination self canonical",
  );
  result = await read(`/jobs/${activeId}`);
  check(
    result.text.includes("/applications") &&
      !result.text.includes(`/legacy/jobs/${activeId}`),
    "FULL-01 application flow is served by the React platform",
  );
  check(
    !result.text.includes("application/ld+json"),
    "PUB-06 incomplete location does not manufacture schema",
  );
  result = await read(`/jobs/${expiredId}`);
  check(
    result.text.includes("Tin đã hết hạn") &&
      !result.text.includes(`/legacy/jobs/${expiredId}`),
    "PUB-02 expired page cannot apply",
  );
  check(
    /name="robots" content="noindex/.test(result.text),
    "PUB-04 expired noindex",
  );
  result = await read(`/jobs/${draftId}`);
  check(result.res.status === 404, "PUB-02 draft returns HTTP 404");
  result = await read("/jobs/missing");
  check(result.res.status === 404, "PUB-04 missing returns HTTP 404");
  result = await read(`/company/${companyId}`);
  check(
    result.text.includes("Công ty Kiểm thử") &&
      !result.text.includes("PRIVATE@example.org"),
    "PUB-03 company public DTO",
  );
  result = await read("/robots.txt");
  check(
    result.text.includes("Sitemap: https://talentflow.example/sitemap.xml"),
    "PUB-04 production robots",
  );
  result = await read("/sitemap.xml");
  check(
    result.res.status === 200 &&
      (result.text.match(/<loc>/g) || []).length === 109,
    "PUB-05 sitemap paginates beyond 100 jobs",
  );
  check(
    !result.text.includes(expiredId) && !result.text.includes(draftId),
    "PUB-05 sitemap excludes expired/draft",
  );
  result = await fetch(`${base}/legacy/jobs/${activeId}`, {
    redirect: "manual",
  }).then(async (res) => ({ res, text: await res.text() }));
  check(
    result.res.status === 308 &&
      result.res.headers.get("location") === `/jobs/${activeId}`,
    "PUB-07 legacy URL translation",
  );
  check(
    result.res.headers.get("x-robots-tag")?.includes("noindex"),
    "PUB-07 legacy bridge noindex",
  );
  result = await read("/auth/sign-in");
  check(
    result.text.includes("Chào mừng trở lại."),
    "FULL-01 auth page is React",
  );
  result = await read("/feed");
  check(
    result.res.status === 200 &&
      result.text.includes("Bảng tin nghề nghiệp") &&
      result.text.includes("CỘNG ĐỒNG TALENTFLOW"),
    "FULL-01 social feed is rendered by the React platform",
  );
  result = await read("/admin/moderation");
  check(
    result.res.status === 200 && result.text.includes("Quản trị nội dung"),
    "FULL-01 moderation console is rendered by the React platform",
  );
  result = await read("/goals");
  check(
    result.res.status === 200 && result.text.includes("Mục tiêu nghề nghiệp"),
    "FULL-01 persistent career goals are rendered by the React platform",
  );
  result = await read("/onboarding");
  check(
    result.res.status === 200 && result.text.includes("Hoàn thiện hồ sơ"),
    "FULL-01 onboarding checklist is rendered by the React platform",
  );
  result = await read("/external-jobs");
  check(
    result.res.status === 200 && result.text.includes("Việc làm tổng hợp"),
    "FULL-01 external jobs are rendered by the React platform",
  );
  result = await read("/api/v1/test-cookie");
  check(result.res.status === 404, "PUB-07 unknown API paths are rejected");
  result = await read("/storage/private-cv.pdf");
  check(
    result.res.status === 404,
    "PUB-07 arbitrary legacy paths are not proxied",
  );
  const mutation = await fetch(base + "/api/v1/auth/logout", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: "test_session=fixture",
      "x-csrf-token": "proof",
    },
    body: '{"test":true}',
  });
  check(
    mutation.status !== 404,
    "PUB-07 allowlisted identity mutation reaches the TypeScript API",
  );

  const upload = new FormData();
  upload.set(
    "file",
    new Blob(["synthetic CV content"], { type: "application/pdf" }),
    "cv.pdf",
  );
  const uploaded = await fetch(base + "/api/v1/users/me/cv", {
    method: "POST",
    body: upload,
  });
  check(
    uploaded.status !== 404,
    "PUB-07 multipart upload reaches the TypeScript API",
  );
  const tooLarge = await fetch(base + "/api/v1/users/me/cv", {
    method: "POST",
    body: "x".repeat(13 * 1024 * 1024),
  });
  check(tooLarge.status === 413, "PUB-07 bounded upload body");
  browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
    headless: true,
  });
  const page = await browser.newPage(),
    errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await mkdir(resolve(root, "test-results"), { recursive: true });
  for (const viewport of [
    { width: 1365, height: 900 },
    { width: 390, height: 844 },
    { width: 360, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    for (const path of [
      "/",
      "/jobs",
      `/jobs/${activeId}`,
      `/company/${companyId}`,
      "/applications",
      `/applications/${activeId}`,
      `/applications/job/${activeId}`,
      "/cv-builder",
      "/saved-jobs",
      "/notifications",
      "/network",
      "/feed",
      "/admin/moderation",
      "/goals",
      "/onboarding",
      "/external-jobs",
      "/search",
      "/settings",
      "/settings/privacy",
      "/settings/profile",
      "/recruiter/analytics",
      "/recruiter/jobs/new",
      "/ai-score/22222222-2222-4222-8222-222222222222",
      "/messages",
      "/recruiter/dashboard",
    ]) {
      await page.goto(base + path);
      await page.locator("h1").waitFor();
      const layout = await page.evaluate(() => ({
        ok: document.documentElement.scrollWidth <= innerWidth,
        offenders: [...document.querySelectorAll("body *")]
          .filter((element) => {
            const box = element.getBoundingClientRect();
            return box.right > innerWidth + 1 || box.left < -1;
          })
          .slice(0, 8)
          .map((element) => ({
            tag: element.tagName,
            className:
              typeof element.className === "string" ? element.className : "",
            text: element.textContent?.trim().slice(0, 60),
            right: Math.round(element.getBoundingClientRect().right),
            width: Math.round(element.getBoundingClientRect().width),
          })),
      }));
      if (!layout.ok)
        console.log(`OVERFLOW ${path} ${JSON.stringify(layout.offenders)}`);
      check(layout.ok, `PUB-08 no overflow ${viewport.width}px ${path}`);
    }
    await page.goto(base + "/");
    await page.screenshot({
      path: resolve(root, `test-results/home-${viewport.width}.png`),
      fullPage: true,
    });
  }
  await page.getByLabel("Vị trí hoặc kỹ năng").fill("React");
  await page.getByRole("button", { name: "Tìm việc làm" }).click();
  await page.waitForURL(/q=React/);
  check(
    (await page
      .getByRole("link", { name: "React Developer", exact: true })
      .count()) === 1,
    "PUB-01 browser search flow",
  );
  await page.getByLabel("Vị trí hoặc kỹ năng").fill("no-such-job");
  await page.getByRole("button", { name: "Tìm việc làm" }).click();
  await page
    .getByRole("heading", { name: "Chưa có việc làm phù hợp" })
    .waitFor();
  check(true, "PUB-08 empty state");
  if (errors.length) console.log("BROWSER ERRORS", errors);
  check(errors.length === 0, "PUB-08 no browser JS exceptions");
  repo.fail = true;
  result = await read("/sitemap.xml");
  check(
    result.res.status >= 500,
    "PUB-05 backend outage never becomes empty successful sitemap",
  );
  await page.goto(base + "/jobs");
  await page.getByRole("heading", { name: "Chưa thể tải dữ liệu." }).waitFor();
  check(true, "PUB-08 backend outage has recoverable error UI");
  repo.fail = false;
  await page.getByRole("button", { name: "Thử lại" }).click();
  await page
    .getByRole("heading", { name: "Tìm công việc tiếp theo." })
    .waitFor();
  check(true, "PUB-08 error recovery");
  await writeFile(
    resolve(root, "test-results/web-smoke.json"),
    JSON.stringify(
      {
        checks,
        passed: true,
        browser: "Edge headless",
        fixtures: true,
        realMysql: false,
      },
      null,
      2,
    ),
  );
  console.log(`${checks} web checks passed.`);
} finally {
  await browser?.close();
  if (server) {
    server.kill();
    await once(server, "exit").catch(() => {});
  }
  await app.close();
}
