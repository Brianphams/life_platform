import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Recruitment } from "../../apps/api/dist/domain/recruitment.js";

const SCHEMA_PATH = new URL("../../apps/api/src/domain/schema.json", import.meta.url);
const API_SRC_DIR = path.resolve(new URL("../../apps/api/src", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

function walkTsFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkTsFiles(full));
    else if (full.endsWith(".ts")) out.push(full);
  }
  return out;
}

test("All Database repository calls in apps/api/src reference valid schema tables and valid ORDER BY columns", () => {
  const schema = JSON.parse(readFileSync(SCHEMA_PATH, "utf8"));
  const files = walkTsFiles(API_SRC_DIR);
  const violations = [];

  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const re = /\b(?:this\.db|db|tx)\.(records|record|write|delete)\(\s*["']([a-z0-9_]+)["']\s*(?:,\s*([\s\S]{0,600}?))?\)/g;
    let m;
    while ((m = re.exec(text))) {
      const [, method, table, argsText = ""] = m;
      const line = text.slice(0, m.index).split("\n").length;
      if (!Object.hasOwn(schema, table)) {
        violations.push(`${path.relative(API_SRC_DIR, file)}:${line} db.${method}("${table}") — unknown table in schema.json`);
        continue;
      }
      if (method === "records") {
        const cols = new Set(Object.values(schema[table].fields).map((f) => f.column));
        const obRe = /ORDER BY\s+([^"'`\)]+)/gi;
        let ob;
        while ((ob = obRe.exec(argsText))) {
          const clause = ob[1].replace(/\s+(?:LIMIT|OFFSET)[\s\S]*$/i, "");
          for (const rawCol of clause.split(",")) {
            const col = rawCol.trim().split(/\s+/)[0].replace(/`/g, "");
            if (/^[a-z_][a-z0-9_]*$/i.test(col) && !cols.has(col)) {
              violations.push(
                `${path.relative(API_SRC_DIR, file)}:${line} db.records("${table}") ORDER BY references missing column "${col}"`,
              );
            }
          }
        }
      }
    }
  }

  assert.deepEqual(violations, [], `SQL/Schema violations found:\n${violations.join("\n")}`);
});

test("Recruitment.details queries application_status_history without non-existent id column and degrades gracefully", async () => {
  const recordedCalls = [];
  const mockDb = {
    async record(table, key) {
      recordedCalls.push({ op: "record", table, key });
      if (table === "applications") {
        return {
          id: key.id,
          jobId: "job-1",
          candidateId: "cand-1",
          cvFileId: "cv-1",
          status: "APPLIED",
          assignedHrId: "hr-1",
          candidateSnapshot: { fullName: "Nguyễn Văn A", phone: 912345678, email: "cand@example.com" },
        };
      }
      if (table === "jobs") {
        return { id: "job-1", companyId: "comp-1", title: "Backend Engineer" };
      }
      if (table === "companies") {
        return { id: "comp-1", name: "HMB Test", isVerified: false, verificationTier: "INSTANT" };
      }
      if (table === "company_members") {
        return { companyId: "comp-1", userId: key.userId, role: "RECRUITER" };
      }
      if (table === "cv_files") {
        return { id: "cv-1", fileName: "cv.pdf", fileUrl: "/api/v1/files/a.pdf", fileSize: 12345 };
      }
      if (table === "offers") {
        throw Object.assign(new Error("Simulated transient table error"), { code: "ER_NO_SUCH_TABLE" });
      }
      if (table === "user_profiles") {
        return { userId: key.userId, fullName: key.userId === "hr-1" ? "HR Minh" : "Nguyễn Văn A" };
      }
      if (table === "users") {
        return { id: key.id, username: "nguyenvana" };
      }
      return null;
    },
    async records(table, where, args, suffix = "") {
      recordedCalls.push({ op: "records", table, where, args, suffix });
      if (table === "application_status_history") {
        assert.ok(
          !/\bid\b/i.test(suffix),
          `application_status_history ORDER BY must NOT reference non-existent column id (got: ${suffix})`,
        );
        return [
          {
            applicationId: args[0],
            fromStatus: null,
            toStatus: "APPLIED",
            changedBy: "cand-1",
            note: null,
            changedAt: "2026-12-20T12:00:00.000Z",
          },
        ];
      }
      if (table === "interview_scorecards") {
        throw Object.assign(new Error("Simulated missing scorecards table"), { code: "ER_NO_SUCH_TABLE" });
      }
      return [];
    },
  };

  const svc = new Recruitment(mockDb);
  const recruiterUser = { id: "hr-1", role: "USER" };
  const result = await svc.details(recruiterUser, "app-1");

  assert.equal(result.id, "app-1");
  assert.equal(result.contactMasked, true);
  assert.equal(result.candidateSnapshot.phone, "912****678");
  assert.equal(result.candidateSnapshot.email, "ca***@example.com");
  assert.equal(result.offer, null);
  assert.deepEqual(result.scorecards, []);
  assert.equal(result.statusHistory.length, 1);
  assert.equal(result.assignedHr.fullName, "HR Minh");
});

test("Recruitment.detailsMany enforces bounded concurrency and preserves application order", async () => {
  const svc = new Recruitment({});
  let active = 0;
  let peakActive = 0;
  svc.details = async (_user, id) => {
    active += 1;
    if (active > peakActive) peakActive = active;
    await new Promise((resolve) => setTimeout(resolve, 10));
    active -= 1;
    return { id };
  };

  const ids = Array.from({ length: 12 }, (_, i) => `app-${i}`);
  const out = await svc.detailsMany({ id: "admin-1", role: "ADMIN" }, ids, 4);

  assert.deepEqual(
    out.map((item) => item.id),
    ids,
  );
  assert.ok(peakActive <= 4, `Expected peak concurrency <= 4, got ${peakActive}`);
});
