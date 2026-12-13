import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const base = "http://127.0.0.1:3200";
const origin = process.env.LIFE_PUBLIC_URL || base;
const credential = await readFile(new URL("../../.local/private/life-admin-first-login.txt", import.meta.url), "utf8");
const email = credential.match(/^Email: (.+)$/m)?.[1];
const password = credential.match(/^Temporary password: (.+)$/m)?.[1];
assert.ok(email && password, "Local review credential is missing");

const csrfResponse = await fetch(base + "/api/v1/auth/csrf");
assert.equal(csrfResponse.status, 200);
const csrf = (await csrfResponse.json()).csrfToken;
const csrfCookie = csrfResponse.headers.getSetCookie().find(value => value.startsWith("csrf_token="))?.split(";")[0];
assert.ok(csrfCookie);
const loginResponse = await fetch(base + "/api/v1/auth/login", {
  method: "POST",
  headers: { "content-type": "application/json", "x-csrf-token": csrf, cookie: csrfCookie, origin },
  body: JSON.stringify({ email, password }),
});
assert.ok(loginResponse.ok, `Local review login failed: ${loginResponse.status}`);
const accessCookie = loginResponse.headers.getSetCookie().find(value => value.startsWith("access_token="))?.split(";")[0];
assert.ok(accessCookie);

const missingConnection = await fetch(base + "/api/v1/social/connections/00000000-0000-4000-8000-000000000000", {
  method: "DELETE",
  headers: { cookie: `${csrfCookie}; ${accessCookie}`, "x-csrf-token": csrf, origin },
});
assert.equal(missingConnection.status, 404);
assert.match(missingConnection.headers.get("content-type") || "", /json/i, "Delete connection did not reach the API");
console.log("PASS Connection cancellation reaches API");

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge", headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1365, height: 850 } });
  await context.addCookies([{ name: "access_token", value: accessCookie.split("=").slice(1).join("="), url: base }]);
  const page = await context.newPage();
  for (const path of ["/feed", "/jobs", "/messages", "/network", "/notifications", "/cv-builder", "/goals", "/onboarding", "/external-jobs"]) {
    await page.goto(base + path);
    await page.waitForLoadState("networkidle");
    assert.equal(new URL(page.url()).pathname, path, `${path} redirected`);
    await page.evaluate(() => document.documentElement.dataset.theme = "dark");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${path} overflows`);
    console.log(`PASS ${path} loads in dark mode`);
  }
  await page.goto(base + "/messages");
  await page.getByRole("searchbox", { name: "Tìm cuộc trò chuyện" }).fill("unlikely-search-review-123");
  assert.ok(await page.getByText("Không tìm thấy cuộc trò chuyện phù hợp.").isVisible());
  console.log("PASS Message search filters conversations");

  for (const mode of ["dark", "light"]) for (const palette of ["ocean", "forest", "violet", "sunset", "rose"]) {
    await page.evaluate(value => localStorage.setItem("life:appearance", JSON.stringify(value)), { mode, palette });
    for (const [path, selector] of [
      ["/jobs", ".search-submit"],
      ["/saved-jobs", ".portal-actions .btn-primary"],
      ["/u/no-such-public-profile", ".empty .button"],
    ]) {
      await page.goto(base + path);
      await page.waitForTimeout(350);
      const result = await page.locator(selector).first().evaluate(element => {
        const probe = document.createElement("span");
        probe.style.background = "var(--life-color)";
        document.body.append(probe);
        const expected = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return {
          actual: getComputedStyle(element).backgroundColor,
          expected,
          theme: document.documentElement.dataset.theme,
        };
      });
      assert.equal(result.theme, mode, `${path}: theme reset`);
      assert.equal(result.actual, result.expected, `${path}: ${palette} button ignores palette`);
    }
    console.log(`PASS ${palette} ${mode} buttons follow palette`);
  }

  await page.goto(base + "/saved-jobs");
  await page.getByRole("button", { name: /Đã ứng tuyển/ }).click();
  assert.ok(await page.getByRole("link", { name: "Xem hồ sơ đã ứng tuyển" }).isVisible());
  console.log("PASS Applied jobs action has a readable label");

  await page.goto(base + "/settings/appearance");
  await page.getByRole("group", { name: "Chế độ hiển thị" }).getByRole("button", { name: "Sáng" }).click();
  await page.getByRole("button", { name: /Biển/ }).last().click();
  await page.goto(base + "/feed");
  await page.goto(base + "/settings/appearance");
  await page.waitForLoadState("networkidle");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "light");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.palette), "ocean");
  assert.equal(await page.getByRole("group", { name: "Chế độ hiển thị" }).getByRole("button", { name: "Sáng" }).getAttribute("aria-pressed"), "true");
  console.log("PASS Unsaved device appearance survives navigation");

  await page.evaluate(() => localStorage.setItem("life:appearance", JSON.stringify({ mode: "dark", palette: "forest" })));
  for (const path of ["/", "/feed", "/jobs", "/saved-jobs", "/applications", "/messages", "/network", "/notifications", "/cv-builder", "/goals", "/onboarding", "/external-jobs", "/profile", "/search", "/settings/appearance", "/settings/privacy", "/settings/security", "/recruiter/dashboard", "/recruiter/analytics", "/recruiter/jobs/new", "/admin", "/admin/moderation"]) {
    await page.goto(base + path);
    await page.waitForLoadState("networkidle");
    const lowContrast = await page.evaluate(() => {
      const channel = (value) => {
        const parts = value.match(/[\d.]+/g)?.slice(0, 3).map(Number);
        return parts?.length === 3 ? parts : null;
      };
      const luminance = (rgb) => rgb.map(value => {
        const v = value / 255;
        return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
      }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
      return [...document.querySelectorAll(".btn-primary,.search-submit,.button:not(.secondary),.saved-tab-count,.post-comment-item,.feed-empty,.tf-empty,.portal-badge")]
        .filter(element => element.getBoundingClientRect().width && element.getBoundingClientRect().height && element.textContent.trim().length > 2)
        .map(element => {
          const style = getComputedStyle(element), fg = channel(style.color), bg = channel(style.backgroundColor);
          if (!fg || !bg || style.backgroundColor === "rgba(0, 0, 0, 0)") return null;
          const a = luminance(fg), b = luminance(bg);
          return { label: element.textContent.trim().slice(0, 42), className: element.className, ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05) };
        }).filter(item => item && item.ratio < 3).slice(0, 8);
    });
    assert.deepEqual(lowContrast, [], `${path} has low contrast controls: ${JSON.stringify(lowContrast)}`);
    console.log(`PASS ${path} shared controls have readable contrast`);
  }

  await page.goto(base + "/cv-builder");
  const swatch = await page.locator(".cv-accent-swatch").first().boundingBox();
  assert.ok(swatch && Math.abs(swatch.width - swatch.height) <= 1, "CV color swatch is not round");
  console.log("PASS CV color swatches are circular");

  await page.route("**/api/v1/users/me/profile", async route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({ user: { id: "00000000-0000-4000-8000-000000000001", role: "RECRUITER" }, profile: { fullName: "Nhà tuyển dụng", headline: "Tuyển dụng", location: null, about: null, avatarUrl: null, coverUrl: null } }),
  }));
  await page.goto(base + "/profile");
  await page.getByRole("heading", { name: "Nhà tuyển dụng" }).waitFor();
  assert.equal(await page.getByRole("heading", { name: "CV của bạn" }).count(), 0);
  assert.equal(await page.getByRole("link", { name: "CV của bạn" }).count(), 0);
  console.log("PASS Recruiter profile hides candidate CV");
  await page.unroute("**/api/v1/users/me/profile");
  await context.close();
} finally {
  await browser.close();
  await fetch(base + "/api/v1/auth/logout", {
    method: "POST", headers: { cookie: `${csrfCookie}; ${accessCookie}`, "x-csrf-token": csrf, origin },
  });
}
