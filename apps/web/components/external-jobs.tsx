"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";

type ExternalJob = {
  id: string;
  source: string;
  title: string;
  company: string;
  salary?: string | null;
  location?: string | null;
  url: string;
  skills: string[];
  crawledAt: string;
};
type PageData = {
  items: ExternalJob[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};
type Screening = {
  score: number;
  verdict: string;
  strengths: string[];
  gaps: string[];
  suggestion: string;
  keywords_matched: string[];
  keywords_missing: string[];
};

async function publicRequest<T>(path: string): Promise<T> {
  const response = await fetch(`/api/v1/${path}`, { cache: "no-store" });
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      typeof data.message === "string"
        ? data.message
        : "Không thể tải việc làm ngoài.",
    );
  return data as T;
}

export function ExternalJobs() {
  const [data, setData] = useState<PageData | null>(null);
  const [saved, setSaved] = useState<string[]>([]);
  const [filters, setFilters] = useState({
    q: "",
    location: "",
    source: "",
    savedOnly: false,
  });
  const [activeFilters, setActiveFilters] = useState(filters);
  const [page, setPage] = useState(1);
  const [admin, setAdmin] = useState(false);
  const [keywords, setKeywords] = useState("developer, react, python");
  const [openScreen, setOpenScreen] = useState("");
  const [cvText, setCvText] = useState("");
  const [screening, setScreening] = useState<Screening | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), limit: "20" });
    for (const [key, value] of Object.entries(activeFilters))
      if (typeof value === "string" && value) params.set(key, value);
    if (activeFilters.savedOnly) params.set("savedOnly", "true");
    const result = await publicRequest<PageData>(`external-jobs?${params}`);
    setData(result);
  }, [activeFilters, page]);
  useEffect(() => {
    void load().catch((cause) =>
      setError(
        cause instanceof Error ? cause.message : "Không tải được việc làm.",
      ),
    );
  }, [load]);
  useEffect(() => {
    void (async () => {
      const me = await fetch("/api/v1/auth/me", { cache: "no-store" });
      if (!me.ok) return;
      const user = await me.json();
      setAdmin(user.role === "ADMIN");
      const ids = await fetch("/api/v1/external-jobs/saved/ids", {
        cache: "no-store",
      });
      if (ids.ok) setSaved(await ids.json());
    })().catch(() => undefined);
  }, []);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setActiveFilters(filters);
    setError("");
  }
  async function toggleSaved(job: ExternalJob) {
    setBusy(true);
    setError("");
    try {
      const isSaved = saved.includes(job.id);
      await accountRequest(
        `external-jobs/${job.id}/save`,
        isSaved ? "DELETE" : "POST",
      );
      setSaved((current) =>
        isSaved ? current.filter((id) => id !== job.id) : [...current, job.id],
      );
      if (activeFilters.savedOnly) await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Không cập nhật được danh sách đã lưu.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function screenJob(
    event: FormEvent<HTMLFormElement>,
    job: ExternalJob,
  ) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setScreening(null);
    try {
      const result = await accountRequest(
        `external-jobs/${job.id}/screen`,
        "POST",
        { cv: cvText },
      );
      setScreening(result);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Không phân tích được CV.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function crawl(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await accountRequest("external-jobs/crawl", "POST", {
        keywords: keywords
          .split(",")
          .map((word) => word.trim())
          .filter(Boolean),
      });
      setNotice(
        "Đã yêu cầu đồng bộ việc làm. Danh sách sẽ được cập nhật sau khi xử lý xong.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Không thể đồng bộ nguồn việc làm.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="external-page">
      <header className="external-heading">
        <div>
          <p className="eyebrow">MỞ RỘNG CƠ HỘI</p>
          <h1>Việc làm tổng hợp</h1>
          <p>
            Khám phá vị trí từ các nguồn tuyển dụng bên ngoài. Kiểm tra thông
            tin tại trang tuyển dụng gốc trước khi ứng tuyển.
          </p>
        </div>
      </header>
      {notice && (
        <p role="status" className="panel">
          {notice}
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {admin && (
        <details className="external-crawl">
          <summary>Quản trị nguồn việc làm</summary>
          <form onSubmit={crawl}>
            <label>
              Từ khóa, phân tách bằng dấu phẩy
              <input
                value={keywords}
                onChange={(event) => setKeywords(event.target.value)}
                maxLength={600}
              />
            </label>
            <button disabled={busy}>Đưa vào hàng đợi đồng bộ</button>
          </form>
        </details>
      )}
      <form className="external-search" onSubmit={search}>
        <label>
          Từ khóa
          <input
            value={filters.q}
            onChange={(event) =>
              setFilters({ ...filters, q: event.target.value })
            }
            maxLength={120}
            placeholder="Vị trí, công ty hoặc kỹ năng"
          />
        </label>
        <label>
          Địa điểm
          <input
            value={filters.location}
            onChange={(event) =>
              setFilters({ ...filters, location: event.target.value })
            }
            maxLength={100}
            placeholder="Hà Nội, TP. Hồ Chí Minh"
          />
        </label>
        <label>
          Nguồn
          <select
            value={filters.source}
            onChange={(event) =>
              setFilters({ ...filters, source: event.target.value })
            }
          >
            <option value="">Tất cả nguồn</option>
            <option value="topcv">TopCV</option>
            <option value="vietnamworks">VietnamWorks</option>
            <option value="itviec">ITviec</option>
            <option value="careerviet">CareerViet</option>
          </select>
        </label>
        <label className="external-saved-filter">
          <input
            type="checkbox"
            checked={filters.savedOnly}
            onChange={(event) => {
              setFilters({ ...filters, savedOnly: event.target.checked });
              setPage(1);
            }}
          />{" "}
          Chỉ mục đã lưu
        </label>
        <button>Tìm việc</button>
      </form>
      <div className="external-results-label">
        <span>{formatDotNumber(data?.pagination.total ?? 0)} vị trí</span>
        <span>Được đồng bộ gần đây</span>
      </div>
      {!data?.items.length ? (
        <div className="feed-empty">
          <h2>Chưa tìm thấy việc làm</h2>
          <p>Thử từ khóa hoặc địa điểm khác, hoặc bỏ bộ lọc đã lưu.</p>
        </div>
      ) : (
        <div className="external-list">
          {data.items.map((job) => (
            <article className="external-card" key={job.id}>
              <div className="external-card-mark" aria-hidden="true">
                {job.company.slice(0, 1).toUpperCase()}
              </div>
              <div className="external-card-body">
                <div className="external-meta">
                  <span>{job.source}</span>
                  <time dateTime={job.crawledAt}>
                    Cập nhật{" "}
                    {new Intl.DateTimeFormat("vi-VN", {
                      dateStyle: "medium",
                    }).format(new Date(job.crawledAt))}
                  </time>
                </div>
                <h2>{job.title}</h2>
                <p className="external-company">{job.company}</p>
                <p className="external-detail">
                  {job.location || "Chưa có địa điểm"}
                  {job.salary ? ` · ${job.salary}` : ""}
                </p>
                {job.skills?.length > 0 && (
                  <ul className="skills">
                    {job.skills.slice(0, 6).map((skill) => (
                      <li key={skill}>{skill}</li>
                    ))}
                  </ul>
                )}
                <div className="external-actions">
                  <a
                    className="button"
                    href={job.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Xem tại nguồn <span aria-hidden="true">↗</span>
                  </a>
                  <button
                    className="secondary"
                    type="button"
                    disabled={busy}
                    onClick={() => void toggleSaved(job)}
                  >
                    {saved.includes(job.id)
                      ? "Đã lưu · Bỏ lưu"
                      : "Lưu việc làm"}
                  </button>
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => {
                      setOpenScreen(openScreen === job.id ? "" : job.id);
                      setScreening(null);
                    }}
                  >
                    Đối chiếu CV
                  </button>
                </div>
                {openScreen === job.id && (
                  <form
                    className="external-screen"
                    onSubmit={(event) => void screenJob(event, job)}
                  >
                    <label>
                      Văn bản CV
                      <textarea
                        value={cvText}
                        onChange={(event) => setCvText(event.target.value)}
                        placeholder="Dán nội dung CV để phân tích, tối đa 200.000 ký tự"
                        maxLength={200000}
                        rows={8}
                      />
                    </label>
                    <p>
                      Nội dung chỉ được gửi tới dịch vụ phân tích để tạo kết
                      quả, không được lưu vào hồ sơ ứng tuyển.
                    </p>
                    <button disabled={busy || !cvText.trim()}>
                      {busy ? "Đang phân tích…" : "Phân tích mức độ phù hợp"}
                    </button>
                    {screening && (
                      <div className="external-screen-result">
                        <strong>
                          {screening.score}/100 · {screening.verdict}
                        </strong>
                        <p>{screening.suggestion}</p>
                        {screening.keywords_matched.length > 0 && (
                          <p>
                            Kỹ năng phù hợp:{" "}
                            {screening.keywords_matched.join(", ")}
                          </p>
                        )}
                        {screening.keywords_missing.length > 0 && (
                          <p>
                            Cần bổ sung: {screening.keywords_missing.join(", ")}
                          </p>
                        )}
                      </div>
                    )}
                  </form>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      {data && data.pagination.totalPages > 1 && (
        <nav className="pagination" aria-label="Phân trang">
          <button
            className="secondary"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            ← Trước
          </button>
          <span>
            Trang {page} / {data.pagination.totalPages}
          </span>
          <button
            className="secondary"
            disabled={page >= data.pagination.totalPages}
            onClick={() => setPage(page + 1)}
          >
            Tiếp →
          </button>
        </nav>
      )}
    </section>
  );
}
