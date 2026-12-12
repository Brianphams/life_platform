import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../../apps/api/dist/app.js";
import { MysqlPublicRepository } from "../../apps/api/dist/repository.js";
import { parseQuery } from "../../packages/contracts/dist/index.js";
import {
  FixtureRepository,
  activeId,
  expiredId,
  draftId,
  companyId,
} from "./fixtures.mjs";
test("PUB-02/03/09: Nest HTTP public contracts, visibility, failure and readiness", async () => {
  const previousSecret = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "test-only-auth-secret-that-is-long-enough-1234";
  const repo = new FixtureRepository(),
    app = await createApp(repo);
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  try {
    const request = (path) => fetch(`${base}/api/public/v1/${path}`);
    const response = await request("jobs?q=React");
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.items.length, 1);
    assert.equal(data.items[0].id, activeId);
    assert.ok(!JSON.stringify(data).includes("PRIVATE"));
    assert.equal((await request(`jobs/${draftId}`)).status, 404);
    assert.equal((await request("jobs/not-an-id")).status, 404);
    const expired = await (await request(`jobs/${expiredId}`)).json();
    assert.equal(expired.acceptingApplications, false);
    assert.equal((await request("jobs?limit=1000")).status, 400);
    assert.equal((await request("jobs?q[x]=react")).status, 200); // unrecognized query keys are ignored
    assert.equal((await request(`companies/${companyId}`)).status, 200);
    assert.equal((await fetch(`${base}/api/v1/auth/me`)).status, 401);
    assert.equal((await fetch(`${base}/api/v1/notifications`)).status, 401);
    assert.equal(
      (await fetch(`${base}/api/v1/social/connections`)).status,
      401,
    );
    assert.equal(
      (await fetch(`${base}/api/v1/messages/conversations`)).status,
      401,
    );
    const largeJson = await fetch(`${base}/api/v1/users/me/cv`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
      },
      body: JSON.stringify({ contentBase64: "x".repeat(256 * 1024) }),
    });
    assert.equal(largeJson.status, 403); // parsed above the Express default 100KB limit, then CSRF is rejected
    repo.fail = true;
    const failed = await request("jobs");
    assert.equal(failed.status, 503);
    assert.ok(!(await failed.text()).includes("secret"));
    assert.equal((await fetch(`${base}/health`)).status, 200);
    assert.equal((await fetch(`${base}/health/ready`)).status, 503);
  } finally {
    await app.close();
    if (previousSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = previousSecret;
  }
});
test("PUB-03: MySQL repository binds search inputs and never selects user data", async () => {
  const repo = new MysqlPublicRepository(),
    calls = [];
  repo.pool = {
    execute: async (sql, params) => {
      calls.push({ sql, params });
      return [sql.includes("COUNT(*)") ? [{ total: 0 }] : [], []];
    },
    end: async () => {},
  };
  const attack = "React%' OR 1=1 --";
  await repo.jobs(
    parseQuery({ q: attack, location: "Hồ Chí Minh", limit: "10", page: "2" }),
  );
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.ok(!call.sql.includes(attack));
    assert.ok(call.sql.includes("expires_at>UTC_TIMESTAMP"));
    assert.ok(!/password|email|SELECT \*/i.test(call.sql));
    assert.ok(call.params[0].includes("React=%'"));
  }
  assert.match(calls[1].sql, /LIMIT 10 OFFSET 10/);
});
