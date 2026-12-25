"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";

type Saved = {
  jobId: string;
  job: {
    id: string;
    title: string;
    location?: string;
    level: string;
    company_name: string;
    min_salary?: number | null;
    max_salary?: number | null;
    salary_currency?: string;
    tags?: string[];
    postedDate?: string;
  } | null;
};

type Alert = {
  id: string;
  keyword?: string | null;
  frequency: string;
  isActive: boolean;
  filters?: { location?: string };
};

export function SavedJobs() {
  const [jobs, setJobs] = useState<Saved[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [tab, setTab] = useState<"saved" | "alerts" | "applied">("saved");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [toastMessage, setToastMessage] = useState("");

  function showToast(msg: string) {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(""), 3500);
  }

  async function load() {
    try {
      const [saved, notifications] = await Promise.all([
        accountRequest("users/me/saved-jobs"),
        accountRequest("job-alerts"),
      ]);
      setJobs(Array.isArray(saved) ? saved : []);
      setAlerts(Array.isArray(notifications) ? notifications : []);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không tải được danh sách việc làm quan tâm.",
      );
    }
  }

  useEffect(() => {
    load().catch((e) =>
      setError(e instanceof Error ? e.message : "Không thể tải dữ liệu."),
    );
  }, []);

  async function createAlert(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      values = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError("");
    try {
      await accountRequest("job-alerts", "POST", {
        keyword: values.keyword,
        filters: { location: values.location },
        frequency: values.frequency,
      });
      form.reset();
      await load();
      showToast("Đã tạo cảnh báo việc làm thành công!");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Chưa lưu được thay đổi. Vui lòng thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function mutate(
    id: string,
    method: "PATCH" | "DELETE",
    body?: unknown,
  ) {
    setBusy(true);
    setError("");
    try {
      await accountRequest(`job-alerts/${id}`, method, body);
      await load();
      showToast("Đã cập nhật cảnh báo việc làm.");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Chưa lưu được thay đổi. Vui lòng thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function unsave(id: string) {
    setBusy(true);
    setError("");
    try {
      await accountRequest(`jobs/${id}/save`, "DELETE");
      await load();
      showToast("Đã bỏ quan tâm công việc thành công.");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Chưa lưu được thay đổi. Vui lòng thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }

  const getCompanyInitials = (company: string) => {
    return (
      company
        .split(" ")
        .map((w) => w[0])
        .slice(0, 2)
        .join("")
        .toUpperCase() || "CT"
    );
  };

  return (
    <div className="portal-container">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="portal-toast" role="status">
          <svg
            width="18"
            height="18"
            fill="none"
            stroke="#34d399"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.5"
              d="M5 13l4 4L19 7"
            />
          </svg>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header & Breadcrumb */}
      <div className="portal-header">
        <nav className="portal-breadcrumb" aria-label="Đường dẫn">
          <Link href="/" className="hover:text-brand-600 transition-colors">
            Trang chủ
          </Link>
          <span>/</span>
          <span style={{ color: "var(--ink)", fontWeight: 600 }}>
            Quản lý việc làm
          </span>
        </nav>

        <div className="portal-title-row">
          <div>
            <div className="portal-title-group">
              <h1 className="portal-title">Việc làm quan tâm &amp; Cảnh báo</h1>
              <span className="portal-badge">
                {formatDotNumber(jobs.length)} công việc đã đánh dấu
              </span>
            </div>
            <p className="portal-desc">
              Theo dõi danh sách các cơ hội nghề nghiệp bạn quan tâm, quản lý
              các thông báo tự động và chuẩn bị ứng tuyển với hồ sơ tối ưu nhất.
            </p>
          </div>

          <div className="portal-actions">
            <Link
              href="/jobs"
              className="btn btn-primary"
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <svg
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
              <span>Tìm thêm việc làm</span>
            </Link>
          </div>
        </div>
      </div>

      {error && (
        <div className="form-error" role="alert" style={{ marginBottom: 20 }}>
          {error}
        </div>
      )}

      {/* Tabs Row */}
      <div className="saved-tabs-row" aria-label="Quản lý việc làm">
        <button
          type="button"
          className={`saved-tab-btn ${tab === "saved" ? "active" : ""}`}
          aria-pressed={tab === "saved"}
          onClick={() => setTab("saved")}
        >
          <svg
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"
            />
          </svg>
          <span>Việc làm quan tâm</span>
          <span className="saved-tab-count">{jobs.length}</span>
        </button>

        <button
          type="button"
          className={`saved-tab-btn ${tab === "alerts" ? "active" : ""}`}
          aria-pressed={tab === "alerts"}
          onClick={() => setTab("alerts")}
        >
          <svg
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
            />
          </svg>
          <span>Cảnh báo việc làm</span>
          <span className="saved-tab-count">{alerts.length}</span>
        </button>

        <button
          type="button"
          className={`saved-tab-btn ${tab === "applied" ? "active" : ""}`}
          aria-pressed={tab === "applied"}
          onClick={() => setTab("applied")}
        >
          <svg
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <span>Đã ứng tuyển</span>
        </button>
      </div>

      {/* Tab 1: Saved Jobs Grid */}
      {tab === "saved" && (
        <section>
          {jobs.length > 0 ? (
            <div className="saved-jobs-grid">
              {jobs.map(({ job, jobId }) => {
                if (!job) return null;
                const initials = getCompanyInitials(job.company_name);
                return (
                  <article key={jobId} className="saved-job-card-elevated">
                    <div>
                      <div className="job-card-top">
                        <div className="company-avatar-box">{initials}</div>
                        <div className="job-card-title-group">
                          <h3>
                            <Link
                              href={`/jobs/${job.id}`}
                              className="hover:text-brand-600 transition-colors"
                            >
                              {job.title}
                            </Link>
                          </h3>
                          <div className="job-card-company">
                            {job.company_name} • {job.location || "Linh hoạt"}
                          </div>
                        </div>
                      </div>

                      <div className="job-salary-badge">
                        {job.min_salary != null || job.max_salary != null
                          ? `${job.min_salary != null ? formatDotNumber(job.min_salary) : "Đến"}${job.min_salary != null && job.max_salary != null ? " - " : " "}${job.max_salary != null ? formatDotNumber(job.max_salary) : "+"} ${job.salary_currency || "VND"}`
                          : "Lương thỏa thuận"}
                      </div>

                      <div className="job-tags-row">
                        <span className="job-tag-pill">{job.level}</span>
                        {(job.tags || []).map((t) => (
                          <span key={t} className="job-tag-pill">
                            {t}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="job-card-footer">
                      <span className="job-posted-time">
                        {job.postedDate || "Đã lưu gần đây"}
                      </span>
                      <div className="job-footer-actions">
                        <button
                          type="button"
                          className="btn btn-outline"
                          style={{ padding: "6px 12px", fontSize: 12 }}
                          disabled={busy}
                          onClick={() => unsave(jobId)}
                        >
                          Bỏ lưu
                        </button>
                        <Link
                          href={`/jobs/${job.id}`}
                          className="btn btn-primary"
                          style={{ padding: "6px 14px", fontSize: 12 }}
                        >
                          Ứng tuyển ngay
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div
              className="alert-form-card"
              style={{ textAlign: "center", padding: "60px 20px" }}
            >
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: "50%",
                  background: "var(--brand-50)",
                  color: "var(--brand-600)",
                  margin: "0 auto 16px",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                <svg
                  width="28"
                  height="28"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"
                  />
                </svg>
              </div>
              <h3>Chưa có việc làm nào được lưu</h3>
              <p style={{ maxWidth: 400, margin: "0 auto 20px" }}>
                Khi bạn thấy các vị trí hấp dẫn, nhấn nút lưu trên thẻ việc làm
                để dễ dàng quay lại ứng tuyển bất cứ lúc nào.
              </p>
              <Link href="/jobs" className="btn btn-primary">
                Khám phá việc làm nổi bật
              </Link>
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Job Alerts (Cảnh báo việc làm) */}
      {tab === "alerts" && (
        <div className="alerts-layout">
          {/* Create Alert Card */}
          <div className="alert-form-card">
            <h3>Tạo thông báo tự động</h3>
            <p>
              Nhận email ngay khi có việc làm mới phù hợp với tiêu chí của bạn.
            </p>

            <form
              onSubmit={createAlert}
              style={{ display: "flex", flexDirection: "column", gap: 14 }}
            >
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: 13,
                    fontWeight: 600,
                    marginBottom: 4,
                  }}
                >
                  Từ khóa công việc
                </label>
                <input
                  name="keyword"
                  className="input-field"
                  placeholder="Ví dụ: React, Golang, DevOps..."
                  required
                />
              </div>

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: 13,
                    fontWeight: 600,
                    marginBottom: 4,
                  }}
                >
                  Địa điểm làm việc
                </label>
                <input
                  name="location"
                  className="input-field"
                  placeholder="Hà Nội, TP. Hồ Chí Minh, Remote..."
                />
              </div>

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: 13,
                    fontWeight: 600,
                    marginBottom: 4,
                  }}
                >
                  Tần suất gửi thông báo
                </label>
                <select name="frequency" className="input-field">
                  <option value="DAILY">Hàng ngày (Khuyên dùng)</option>
                  <option value="WEEKLY">Hàng tuần</option>
                  <option value="INSTANT">Ngay khi có tin mới</option>
                </select>
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy}
                style={{ marginTop: 6 }}
              >
                {busy ? "Đang xử lý..." : "Thiết lập cảnh báo"}
              </button>
            </form>
          </div>

          {/* Existing Alerts List */}
          <div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 14,
              }}
            >
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>
                Cảnh báo đang hoạt động
              </h3>
              <span style={{ fontSize: 12, color: "var(--muted)" }}>
                {formatDotNumber(alerts.length)} cảnh báo được cài đặt
              </span>
            </div>

            <div className="alert-items-list">
              {alerts.length > 0 ? (
                alerts.map((alert) => (
                  <div key={alert.id} className="alert-item-card">
                    <div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          marginBottom: 4,
                        }}
                      >
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize: 15,
                            color: "var(--ink)",
                          }}
                        >
                          {alert.keyword || "Tất cả việc làm công nghệ"}
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 6,
                            background: alert.isActive ? "#ecfdf5" : "#f1f5f9",
                            color: alert.isActive ? "#059669" : "#64748b",
                          }}
                        >
                          {alert.isActive ? "Đang theo dõi" : "Đã tạm dừng"}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: "var(--muted)" }}>
                        {alert.filters?.location || "Toàn quốc"} •{" "}
                        {alert.frequency === "DAILY"
                          ? "Gửi hàng ngày"
                          : "Gửi hàng tuần"}
                      </div>
                    </div>

                    <div
                      style={{ display: "flex", alignItems: "center", gap: 10 }}
                    >
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ padding: "6px 12px", fontSize: 12 }}
                        disabled={busy}
                        onClick={() =>
                          mutate(alert.id, "PATCH", {
                            isActive: !alert.isActive,
                          })
                        }
                      >
                        {alert.isActive ? "Tạm dừng" : "Kích hoạt"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{
                          padding: "6px 10px",
                          fontSize: 12,
                          color: "#dc2626",
                        }}
                        disabled={busy}
                        onClick={() => mutate(alert.id, "DELETE")}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="tf-empty">
                  <h3>Chưa có cảnh báo việc làm</h3>
                  <p>
                    Thêm từ khóa và địa điểm ở biểu mẫu để theo dõi cơ hội bạn
                    quan tâm.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === "applied" && (
        <section className="tf-empty">
          <h2>Theo dõi hồ sơ ứng tuyển</h2>
          <p>
            Xem các đơn đã nộp, phản hồi và lịch phỏng vấn trong trang hồ sơ ứng
            tuyển.
          </p>
          <Link className="button saved-applied-cta" href="/applications" aria-label="Xem hồ sơ đã ứng tuyển">
            Đã ứng tuyển
          </Link>
        </section>
      )}
    </div>
  );
}
