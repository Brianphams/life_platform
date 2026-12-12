"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { accountRequest } from "../lib/account";
import { formatVnd } from "../lib/format";
type Company = { id: string; name: string };
export function JobCreate() {
  const router = useRouter(),
    [companies, setCompanies] = useState<Company[]>([]),
    [salaryNegotiable, setSalaryNegotiable] = useState(false),
    [minSalaryStr, setMinSalaryStr] = useState(""),
    [maxSalaryStr, setMaxSalaryStr] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    void accountRequest("companies?mine=true")
      .then(setCompanies)
      .catch((cause) =>
        setError(
          cause instanceof Error ? cause.message : "Không tải được công ty.",
        ),
      );
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const skills = String(form.get("requiredSkills") || "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean);
      const job = await accountRequest("jobs", "POST", {
        companyId: form.get("companyId"),
        title: form.get("title"),
        description: form.get("description"),
        location: form.get("location"),
        jobType: form.get("jobType"),
        level: form.get("level"),
        category: form.get("category"),
        isRemote: form.get("isRemote") === "on",
        minSalary: salaryNegotiable ? null : Number(form.get("minSalary")) || null,
        maxSalary: salaryNegotiable ? null : Number(form.get("maxSalary")) || null,
        salaryCurrency: "VND",
        requiredSkills: skills,
        status: "ACTIVE",
      });
      router.push(`/jobs/${job.id}`);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Không thể tạo tin tuyển dụng.",
      );
      setBusy(false);
    }
  }
  return (
    <section className="account-page">
      <p className="eyebrow">TUYỂN DỤNG LIFE</p>
      <h1>Đăng tin tuyển dụng</h1>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!companies.length ? (
        <div className="panel">
          <p>
            Trước tiên, hãy tạo hồ sơ công ty trong bảng điều khiển nhà tuyển
            dụng.
          </p>
          <a className="button" href="/recruiter/dashboard">
            Mở bảng điều khiển
          </a>
        </div>
      ) : (
        <form className="account-form" onSubmit={submit}>
          <label>
            Công ty
            <select name="companyId" required>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Chức danh
            <input name="title" maxLength={180} required />
          </label>
          <label>
            Mô tả công việc
            <textarea name="description" rows={10} required maxLength={20000} />
          </label>
          <div className="form-columns">
            <label>
              Địa điểm
              <input name="location" maxLength={160} />
            </label>
            <label>
              Loại công việc
              <select name="jobType">
                <option value="FULL_TIME">Toàn thời gian</option>
                <option value="PART_TIME">Bán thời gian</option>
                <option value="CONTRACT">Hợp đồng</option>
                <option value="INTERNSHIP">Thực tập</option>
              </select>
            </label>
            <label>
              Cấp bậc
              <select name="level">
                <option value="ENTRY">Mới vào nghề</option>
                <option value="MID">Trung cấp</option>
                <option value="SENIOR">Cao cấp</option>
                <option value="LEAD">Quản lý</option>
              </select>
            </label>
            <label>
              Danh mục
              <input name="category" maxLength={120} />
            </label>
          </div>
          <label>
            Kỹ năng yêu cầu, phân tách bằng dấu phẩy
            <input name="requiredSkills" maxLength={1000} />
          </label>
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
          <label className="check-row">
            <input name="isRemote" type="checkbox" /> Có thể làm việc từ xa
          </label>
          <button disabled={busy}>{busy ? "Đang đăng…" : "Đăng tin"}</button>
        </form>
      )}
    </section>
  );
}
