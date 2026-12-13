import { readFile } from "node:fs/promises";
const base = process.env.LIFE_TEST_URL || "http://127.0.0.1:3200";
const origin = process.env.LIFE_PUBLIC_URL || base;
const credential = await readFile(new URL("../../.local/private/life-admin-first-login.txt", import.meta.url), "utf8");
const email = credential.match(/^Email: (.+)$/m)?.[1];
const password = credential.match(/^Temporary password: (.+)$/m)?.[1];
if (!email || !password) throw new Error("First-login credential file is missing or malformed");
const csrf = await fetch(base + "/api/v1/auth/csrf", { cache: "no-store" });
if (!csrf.ok) throw new Error(`CSRF ${csrf.status}`);
const csrfToken = (await csrf.json()).csrfToken;
const csrfCookie = csrf.headers.getSetCookie().find(value => value.startsWith("csrf_token="))?.split(";")[0];
if (!csrfCookie) throw new Error("CSRF cookie missing");
const login = await fetch(base + "/api/v1/auth/login", {
  method: "POST",
  headers: { "content-type": "application/json", "x-csrf-token": csrfToken, cookie: csrfCookie, origin },
  body: JSON.stringify({ email, password }),
});
if (!login.ok) throw new Error(`Login ${login.status}`);
const accessCookie = login.headers.getSetCookie().find(value => value.startsWith("access_token="))?.split(";")[0];
if (!accessCookie) throw new Error("Access cookie missing");
const dashboard = await fetch(base + "/api/v1/admin/overview", { headers: { cookie: accessCookie }, cache: "no-store" });
if (!dashboard.ok) throw new Error(`Admin overview ${dashboard.status}`);
const data = await dashboard.json();
if (typeof data.users !== "number" || typeof data.posts !== "number") throw new Error("Invalid overview response");
console.log(`Admin login and overview OK: ${data.users} users, ${data.posts} posts`);
const logout = await fetch(base + "/api/v1/auth/logout", {
  method: "POST",
  headers: { "content-type": "application/json", "x-csrf-token": csrfToken, cookie: `${csrfCookie}; ${accessCookie}`, origin },
});
if (!logout.ok) throw new Error(`Logout ${logout.status}`);
const afterLogout = await fetch(base + "/api/v1/admin/overview", { headers: { cookie: accessCookie }, cache: "no-store" });
if (afterLogout.status !== 401) throw new Error(`Admin session still active after logout: ${afterLogout.status}`);
console.log("Admin logout revoked the session");
