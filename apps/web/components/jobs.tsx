import Link from "next/link";
import type { Job, Page } from "@talentflow/contracts";
import { formatDotNumber } from "../lib/format";
import { SaveJobButton } from "./save-job-button";

const LOGO_COLORS = [
  "var(--logo-dark)",
  "var(--logo-red)",
  "var(--logo-purple)",
  "var(--logo-orange)",
  "var(--logo-teal)",
  "var(--logo-blue)",
];

function logoColor(index: number) {
  return LOGO_COLORS[index % LOGO_COLORS.length];
}

export function salary(job: Job) {
  if (job.minSalary === null && job.maxSalary === null)
    return "Lương thỏa thuận";
  const number = (v: number) => formatDotNumber(v);
  return `${job.minSalary === null ? "Đến " : number(job.minSalary)}${job.minSalary !== null && job.maxSalary !== null ? " - " : ""}${job.maxSalary !== null ? number(job.maxSalary) : "+"} ${job.salaryCurrency}`;
}

export function JobList({ data }: { data: Page<Job> }) {
  if (!data.items.length)
    return (
      <div className="empty-state">
        <h2>Chưa có việc làm phù hợp</h2>
        <p>Thử từ khóa khác hoặc mở rộng địa điểm tìm kiếm.</p>
        <Link href="/jobs" className="view-all-link">
          Xem tất cả việc làm →
        </Link>
      </div>
    );
  return (
    <div className="job-cards-grid">
      {data.items.map((job, idx) => {
        const isVip = Boolean(job.isVipAd);
        const isSponsored = Boolean(job.isSponsored);
        return (
        <article
          className={`job-card ${isVip ? "job-card-vip is-vip-ad" : isSponsored ? "job-card-sponsored" : ""}`}
          key={job.id}
        >
          {(isVip || isSponsored) && (
            <div className={`job-card-ad-strip ${isVip ? "is-vip" : "is-standard"}`}>
              {isVip ? (
                <>
                  <span className="vip-ad-badge">
                    <svg width="13" height="13" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
                      <path d="M248,80a28,28,0,1,0-51.12,15.77l-26.79,33L146,73.4a28,28,0,1,0-36.06,0L85.91,128.74l-26.79-33a28,28,0,1,0-26.6,12L47,194.63A16,16,0,0,0,62.78,208H193.22A16,16,0,0,0,209,194.63l14.47-86.85A28,28,0,0,0,248,80Z" />
                    </svg>
                    <span>VIP · Đề xuất hàng đầu</span>
                  </span>
                  <span className="vip-ad-subtag">Ghim Top · Phản hồi nhanh</span>
                </>
              ) : (
                <>
                  <span className="sponsored-ad-badge">
                    <svg width="12" height="12" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
                      <path d="M208,144a15.78,15.78,0,0,1-10.42,14.94l-51.65,19-19,51.61a15.92,15.92,0,0,1-29.88,0L78,178l-51.62-19a15.92,15.92,0,0,1,0-29.88l51.65-19,19-51.61a15.92,15.92,0,0,1,29.88,0l19,51.65,51.61,19A15.78,15.78,0,0,1,208,144Z" />
                    </svg>
                    <span>Được tài trợ · Tin nổi bật</span>
                  </span>
                </>
              )}
            </div>
          )}
          <div className="job-card-body">
            <div className="job-card-top">
              <div className="job-card-company">
                <div
                  className="company-logo"
                  style={
                    job.company.logoUrl
                      ? { background: "#fff", border: "1px solid var(--line)", padding: 0, overflow: "hidden" }
                      : { background: logoColor(idx) }
                  }
                  aria-hidden="true"
                >
                  {job.company.logoUrl ? (
                    <img
                      src={job.company.logoUrl}
                      alt=""
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  ) : (
                    job.company.name.slice(0, 2).toUpperCase()
                  )}
                </div>
                <div>
                  <h4 className="company-name">
                    <Link href={`/company/${job.company.id}`}>
                      {job.company.name}
                    </Link>
                  </h4>
                  <h3 className="job-title">
                    <Link href={`/jobs/${job.id}`}>{job.title}</Link>
                  </h3>
                </div>
              </div>
              <div className="job-salary-badge">
                <span>{salary(job)}</span>
              </div>
            </div>
            <div className="job-meta-row">
              <span className="meta-location">
                <svg
                  width="16"
                  height="16"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                  />
                </svg>
                {job.location || "Địa điểm chưa cập nhật"}
              </span>
              <span className="meta-level">{job.level}</span>
              <span className="meta-type">
                <span className="meta-type-dot" />
                {job.isRemote ? "Linh hoạt" : "Toàn thời gian"}
              </span>
            </div>
            <ul className="job-skills" aria-label="Kỹ năng yêu cầu">
              {job.requiredSkills.slice(0, 5).map((skill, index) => (
                <li key={`${skill}-${index}`}>{skill}</li>
              ))}
            </ul>
          </div>
          <div className="job-card-footer">
            <span className="job-posted">
              {isVip ? "Ưu tiên tuyển gấp" : "Đăng gần đây"}
            </span>
            <div className="job-card-actions">
              <SaveJobButton jobId={job.id} />
              <Link
                href={`/jobs/${job.id}`}
                className={`apply-btn ${isVip ? "apply-btn-vip" : ""}`}
              >
                {isVip ? "Ứng tuyển ưu tiên" : "Ứng tuyển"}
              </Link>
            </div>
          </div>
        </article>
        );
      })}
    </div>
  );
}

export function SearchForm({
  q = "",
  location = "",
}: {
  q?: string;
  location?: string;
}) {
  return (
    <form className="search-form" action="/jobs" method="get">
      <div className="search-field">
        <svg
          className="search-icon"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
          />
        </svg>
        <div className="search-field-inner">
          <label htmlFor="query">Vị trí hoặc kỹ năng</label>
          <input
            id="query"
            name="q"
            defaultValue={q}
            maxLength={120}
            placeholder="React, PHP, Product Designer…"
          />
        </div>
      </div>
      <div className="search-divider" />
      <div className="search-field">
        <svg
          className="search-icon"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
          />
          <path
            d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
          />
        </svg>
        <div className="search-field-inner">
          <label htmlFor="location">Địa điểm</label>
          <input
            id="location"
            name="location"
            defaultValue={location}
            maxLength={100}
            placeholder="Hồ Chí Minh, Hà Nội…"
          />
        </div>
      </div>
      <button type="submit" className="search-submit">
        <span>Tìm việc làm</span>
        <svg
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            d="M14 5l7 7m0 0l-7 7m7-7H3"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2.5"
          />
        </svg>
      </button>
    </form>
  );
}

export function Pagination({
  data,
  params,
  path = "/jobs",
}: {
  data: Page<Job>;
  params: URLSearchParams;
  path?: string;
}) {
  const { page, totalPages } = data.pagination;
  const href = (value: number) => {
    const copy = new URLSearchParams(params);
    copy.set("page", String(value));
    return `${path}?${copy}`;
  };
  if (totalPages < 2) return null;
  return (
    <nav className="pagination" aria-label="Phân trang">
      {page > 1 ? <Link href={href(page - 1)}>← Trang trước</Link> : <span />}
      <span>
        Trang {page} / {totalPages}
      </span>
      {page < totalPages ? (
        <Link href={href(page + 1)}>Trang sau →</Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
