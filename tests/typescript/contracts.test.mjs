import test from "node:test";
import assert from "node:assert/strict";
import {
  accepting,
  publicJob,
  publicCompany,
  parseQuery,
  siteConfig,
  jobPosting,
  jsonLd,
} from "../../packages/contracts/dist/index.js";
import { jobRow, companyRow } from "./fixtures.mjs";
test("PUB-02: publication and exact expiry boundary", () => {
  const now = Date.parse("2026-10-18T00:00:00Z");
  assert.equal(accepting(jobRow, now), true);
  for (const patch of [
    { status: "DRAFT" },
    { status: "CLOSED" },
    { published_at: null },
    { published_at: "invalid" },
    { published_at: "2099-01-01" },
    { expires_at: "2026-10-18T00:00:00Z" },
    { expires_at: "invalid" },
  ])
    assert.equal(accepting({ ...jobRow, ...patch }, now), false);
  assert.equal(accepting({ ...jobRow, expires_at: null }, now), true);
});
test("PUB-03: public DTO strips private fields and unsafe URLs", () => {
  const company = publicCompany({
    ...companyRow,
    website: "javascript:alert(1)",
  });
  const job = publicJob(
    { ...jobRow, description: "<script>alert(1)</script>React" },
    company,
  );
  assert.equal(company.website, null);
  assert.ok(!("email" in company));
  assert.ok(!("created_by" in job));
  assert.ok(!("email" in job));
  assert.ok(!job.description.includes("<script>"));
  assert.equal(
    publicJob({ ...jobRow, required_skills: "broken" }, company).requiredSkills
      .length,
    0,
  );
});
test("PUB-03: bounded queries reject arrays, negative/fractional/unbounded values", () => {
  for (const value of [
    { q: ["react"] },
    { limit: "101" },
    { page: "-1" },
    { page: "1.5" },
    { page: "1e3" },
    { q: "x".repeat(121) },
    { location: {} },
  ])
    assert.throws(() => parseQuery(value));
  assert.equal(parseQuery({ q: " React ", mine: "true" }).q, "React");
  assert.ok(!("mine" in parseQuery({ mine: "true" })));
});
test("PUB-04: staging defaults noindex, production needs public HTTPS origin", () => {
  assert.equal(siteConfig({}).indexable, false);
  for (const url of [
    "http://talentflow.example",
    "https://localhost",
    "https://user:pass@site.example",
    "https://site.example/path",
  ])
    assert.throws(() => siteConfig({ SITE_URL: url, SEO_INDEXABLE: "true" }));
  assert.equal(
    siteConfig({
      SITE_URL: "https://talentflow.example",
      SEO_INDEXABLE: "true",
    }).indexable,
    true,
  );
});
test("PUB-06: no fabricated address, expired posting, or script breakout", () => {
  const job = publicJob(jobRow, publicCompany(companyRow));
  assert.equal(jobPosting(job, "https://example.org"), null);
  assert.equal(
    jobPosting(
      { ...job, acceptingApplications: false },
      "https://example.org",
      { locality: "Hồ Chí Minh", country: "VN" },
    ),
    null,
  );
  assert.equal(
    jobPosting(job, "https://example.org", {
      locality: "Hồ Chí Minh",
      country: "VN",
    })["@type"],
    "JobPosting",
  );
  assert.ok(
    !jsonLd({ title: "</script><script>alert(1)</script>" }).includes("<"),
  );
});
