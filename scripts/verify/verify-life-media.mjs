import { readFile } from "node:fs/promises";

const base = "http://127.0.0.1:3200";
const origin = process.env.LIFE_PUBLIC_URL || base;
const credential = await readFile(new URL("../../.local/private/life-admin-first-login.txt", import.meta.url), "utf8");
const email = credential.match(/^Email: (.+)$/m)?.[1];
const password = credential.match(/^Temporary password: (.+)$/m)?.[1];
if (!email || !password) throw new Error("Local test credential missing");

const csrfResponse = await fetch(base + "/api/v1/auth/csrf", { cache: "no-store" });
if (!csrfResponse.ok) throw new Error(`CSRF ${csrfResponse.status}`);
const csrf = (await csrfResponse.json()).csrfToken;
const csrfCookie = csrfResponse.headers.getSetCookie().find(value => value.startsWith("csrf_token="))?.split(";")[0];
if (!csrfCookie) throw new Error("CSRF cookie missing");
const login = await fetch(base + "/api/v1/auth/login", {
  method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf, cookie: csrfCookie, origin },
  body: JSON.stringify({ email, password }),
});
if (!login.ok) throw new Error(`Login ${login.status}`);
const accessCookie = login.headers.getSetCookie().find(value => value.startsWith("access_token="))?.split(";")[0];
if (!accessCookie) throw new Error("Access cookie missing");
const cookie = `${csrfCookie}; ${accessCookie}`;
async function request(path, method = "GET", data) {
  const response = await fetch(base + `/api/v1/${path}`, {
    method, headers: { cookie, ...(method === "GET" ? {} : { "content-type": "application/json", "x-csrf-token": csrf, origin }) },
    body: data === undefined ? undefined : JSON.stringify(data), cache: "no-store",
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  return response.json();
}

let original;
let uploaded;
try {
  const current = await request("users/me/profile");
  original = { avatarUrl: current.profile?.avatarUrl || null, coverUrl: current.profile?.coverUrl || null };
  const contentBase64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScL/nwAAAABJRU5ErkJggg==";
  uploaded = (await request("files/media", "POST", { contentBase64 })).url;
  if (!uploaded?.startsWith("/api/v1/files/media/")) throw new Error("Upload did not return a media URL");
  await request("users/me/profile", "PATCH", { avatarUrl: uploaded, coverUrl: uploaded });
  const updated = await request("users/me/profile");
  if (updated.profile?.avatarUrl !== uploaded || updated.profile?.coverUrl !== uploaded)
    throw new Error("Avatar or cover was not persisted");
  console.log("Avatar and cover upload/update OK");
} finally {
  if (original) await request("users/me/profile", "PATCH", original);
  if (uploaded) await request(`files/media/${uploaded.split("/").at(-1)}`, "DELETE");
  await request("auth/logout", "POST");
}
