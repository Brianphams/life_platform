import {
  accepting,
  publicCompany,
  publicJob,
  pageOf,
} from "../../packages/contracts/dist/index.js";
export const companyId = "11111111-1111-4111-8111-111111111111";
export const activeId = "22222222-2222-4222-8222-222222222222";
export const expiredId = "33333333-3333-4333-8333-333333333333";
export const draftId = "44444444-4444-4444-8444-444444444444";
export const companyRow = {
  id: companyId,
  name: "Công ty Kiểm thử",
  description: "Dữ liệu tổng hợp chỉ dùng trong kiểm thử tự động.",
  industry: "Công nghệ",
  address: "Hồ Chí Minh",
  website: "https://example.org",
  email: "PRIVATE@example.org",
};
export const jobRow = {
  id: activeId,
  title: "React Developer",
  description: "Xây dựng sản phẩm với React và TypeScript.",
  company_id: companyId,
  status: "ACTIVE",
  published_at: "2020-01-01T00:00:00Z",
  expires_at: "2099-01-01T00:00:00Z",
  required_skills: ["React", "TypeScript"],
  is_remote: 0,
  job_type: "FULL_TIME",
  level: "MID",
  location: "Hồ Chí Minh",
  min_salary: 20000000,
  max_salary: 35000000,
  salary_currency: "VND",
  created_by: "PRIVATE",
  email: "PRIVATE@example.org",
};
export class FixtureRepository {
  fail = false;
  records = [
    jobRow,
    { ...jobRow, id: expiredId, expires_at: "2021-01-01T00:00:00Z" },
    { ...jobRow, id: draftId, status: "DRAFT" },
  ];
  constructor(extra = 0) {
    for (let i = 0; i < extra; i++)
      this.records.push({
        ...jobRow,
        id: `55555555-5555-4555-8555-${String(i).padStart(12, "0")}`,
        title: `PHP Engineer ${i}`,
      });
  }
  check() {
    if (this.fail)
      throw new Error("Database unavailable with secret connection string");
  }
  async ready() {
    this.check();
  }
  async close() {}
  async jobs(q) {
    this.check();
    const all = this.records.filter(
      (r) =>
        accepting(r) &&
        (!q.companyId || r.company_id === q.companyId) &&
        (!q.q || r.title.toLowerCase().includes(q.q.toLowerCase())) &&
        (!q.location || r.location.includes(q.location)),
    );
    return pageOf(
      all
        .slice((q.page - 1) * q.limit, q.page * q.limit)
        .map((r) => publicJob(r, publicCompany(companyRow))),
      all.length,
      q,
    );
  }
  async job(id) {
    this.check();
    const row = this.records.find((r) => r.id === id && r.status === "ACTIVE");
    return row ? publicJob(row, publicCompany(companyRow)) : null;
  }
  async company(id) {
    this.check();
    return id === companyId ? publicCompany(companyRow) : null;
  }
  async companies(q) {
    this.check();
    return pageOf(q.page === 1 ? [publicCompany(companyRow)] : [], 1, q);
  }
}
