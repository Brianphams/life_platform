"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { accountRequest } from "../lib/account";
import { formatVnd } from "../lib/format";
type Company = { id: string; name: string };
type Job = {
  id: string;
  companyId: string;
  title: string;
  status: string;
  location: string | null;
};
export function RecruiterDashboard() {
  const [companies, setCompanies] = useState<Company[]>([]),
    [jobs, setJobs] = useState<Job[]>([]),
    [error, setError] = useState(""),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [created, setCreated] = useState(false),
    [salaryNegotiable, setSalaryNegotiable] = useState(false),
    [minSalaryStr, setMinSalaryStr] = useState(""),
    [maxSalaryStr, setMaxSalaryStr] = useState("");
  async function load() {
    const [organizations, postings] = await Promise.all([
      accountRequest("companies?mine=true"),
      accountRequest("recruiter/jobs"),
    ]);
    setCompanies(organizations);
    setJobs(postings);
  }
  useEffect(() => {
    load()
      .catch((cause) =>
        setError(
          cause instanceof Error
            ? cause.message
            : "Không thể tải không gian tuyển dụng.",
        ),
      )
      .finally(() => setReady(true));
  }, []);
  async function createCompany(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      await accountRequest(
        "companies",
        "POST",
        Object.fromEntries(new FormData(form)),
      );
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Không thể tạo công ty.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function createJob(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    const data = Object.fromEntries(new FormData(form));
    try {
      await accountRequest("jobs", "POST", {
        ...data,
        companyId: companies[0].id,
        isRemote: data.isRemote === "true",
        requiredSkills: String(data.requiredSkills || "")
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean),
        minSalary: salaryNegotiable ? null : data.minSalary ? Number(data.minSalary) : null,
        maxSalary: salaryNegotiable ? null : data.maxSalary ? Number(data.maxSalary) : null,
        status: "ACTIVE",
      });
      form.reset();
      setSalaryNegotiable(false);
      setMinSalaryStr("");
      setMaxSalaryStr("");
      await load();
      setCreated(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể đăng tin.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="account-page">
      <h1>Không gian tuyển dụng</h1>
      <p>Quản lý công ty, tin tuyển dụng và hồ sơ ứng viên.</p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {created && <p role="status">Đã đăng tin tuyển dụng.</p>}
      {!ready && <p role="status">Đang tải dữ liệu…</p>}
      {ready && !error && !companies.length && (
        <form className="account-form recruiter-form" onSubmit={createCompany}>
          <h2>Tạo hồ sơ công ty</h2>
          <label>
            Tên công ty
            <input name="name" required maxLength={255} />
          </label>
          <label>
            Ngành nghề
            <input name="industry" maxLength={255} />
          </label>
          <label>
            Website
            <input name="website" type="url" />
          </label>
          <label>
            Giới thiệu
            <textarea name="description" rows={4} maxLength={10000} />
          </label>
          <button disabled={busy}>{busy ? "Đang lưu…" : "Tạo công ty"}</button>
        </form>
      )}
      {ready && !!companies.length && (
        <>
          <section className="recruiter-section">
            <h2>Đăng vị trí</h2>
            <form className="account-form recruiter-form" onSubmit={createJob}>
              <label>
                Tên vị trí
                <input name="title" required maxLength={255} />
              </label>
              <label>
                Mô tả
                <textarea
                  name="description"
                  rows={6}
                  required
                  maxLength={50000}
                />
              </label>
              <div className="form-columns">
                <label>
                  Hình thức
                  <select name="jobType">
                    <option value="FULL_TIME">Toàn thời gian</option>
                    <option value="PART_TIME">Bán thời gian</option>
                    <option value="CONTRACT">Hợp đồng</option>
                    <option value="INTERNSHIP">Thực tập</option>
                  </select>
                </label>
                <label>
                  Cấp bậc
                  <input name="level" defaultValue="MID" required />
                </label>
              </div>
              <div className="form-columns">
                <label>
                  Địa điểm
                  <input name="location" />
                </label>
                <label>
                  Kỹ năng, cách nhau bằng dấu phẩy
                  <input name="requiredSkills" />
                </label>
              </div>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={salaryNegotiable}
                  onChange={(e) => setSalaryNegotiable(e.target.checked)}
                />{" "}
                Lương thỏa thuận (không hiển thị con số cố định)
              </label>
              {!salaryNegotiable && (
                <div className="form-columns">
                  <label>
                    Lương tối thiểu (VND · để trống nếu thỏa thuận)
                    <input
                      name="minSalary"
                      type="number"
                      min="0"
                      inputMode="numeric"
                      className="salary-input"
                      placeholder="VD: 20.000.000"
                      value={minSalaryStr}
                      onChange={(e) => setMinSalaryStr(e.target.value)}
                    />
                    {Number(minSalaryStr) > 0 && (
                      <small className="salary-dot-preview">
                        Hiển thị: {formatVnd(minSalaryStr)}
                      </small>
                    )}
                  </label>
                  <label>
                    Lương tối đa (VND)
                    <input
                      name="maxSalary"
                      type="number"
                      min="0"
                      inputMode="numeric"
                      className="salary-input"
                      placeholder="VD: 35.000.000"
                      value={maxSalaryStr}
                      onChange={(e) => setMaxSalaryStr(e.target.value)}
                    />
                    {Number(maxSalaryStr) > 0 && (
                      <small className="salary-dot-preview">
                        Hiển thị: {formatVnd(maxSalaryStr)}
                      </small>
                    )}
                  </label>
                </div>
              )}
              <button disabled={busy}>
                {busy ? "Đang đăng…" : "Đăng tin tuyển dụng"}
              </button>
            </form>
          </section>
          <section className="recruiter-section">
            <h2>Tin tuyển dụng</h2>
            {!jobs.length ? (
              <p>Chưa có tin tuyển dụng.</p>
            ) : (
              <ul className="application-list">
                {jobs.map((job) => (
                  <li key={job.id}>
                    <div>
                      <strong>{job.title}</strong>
                      <p>{job.location || "Chưa ghi địa điểm"}</p>
                    </div>
                    <span>{job.status}</span>
                    <Link href={`/applications/job/${job.id}`}>Xem hồ sơ</Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </section>
  );
}
