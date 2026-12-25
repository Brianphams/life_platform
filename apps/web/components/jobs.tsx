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
    return "Thỏa thuận";
  const number = (v: number) => formatDotNumber(v);
  return `${job.minSalary === null ? "Đến " : number(job.minSalary)}${job.minSalary !== null && job.maxSalary !== null ? " - " : ""}${job.maxSalary !== null ? number(job.maxSalary) : "+"} ${job.salaryCurrency}`;
}

export function compactSalary(job: Job) {
  if (job.minSalary === null && job.maxSalary === null) return "Thỏa thuận";
  const isVnd = !job.salaryCurrency || job.salaryCurrency.toUpperCase() === "VND";
  if (isVnd) {
    const toTrieu = (v: number) => {
      if (v >= 1_000_000) {
        const m = Math.round((v / 1_000_000) * 10) / 10;
        return formatDotNumber(m, 1);
      }
      return formatDotNumber(v);
    };
    const suffix =
      (job.minSalary ?? 0) >= 1_000_000 || (job.maxSalary ?? 0) >= 1_000_000
        ? " triệu"
        : " ₫";
    if (job.minSalary !== null && job.maxSalary !== null) {
      return `${toTrieu(job.minSalary)} - ${toTrieu(job.maxSalary)}${suffix}`;
    }
    if (job.minSalary !== null) return `Từ ${toTrieu(job.minSalary)}${suffix}`;
    return `Đến ${toTrieu(job.maxSalary!)}${suffix}`;
  }
  return salary(job);
}

const LEVEL_LABELS: Record<string, string> = {
  ENTRY: "Fresher",
  JUNIOR: "Junior",
  MID: "Middle",
  SENIOR: "Senior",
  LEAD: "Lead / QL",
  MANAGER: "Quản lý",
};

function isJobSoonExpiring(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  const diff = Date.parse(expiresAt) - Date.now();
  return diff > 0 && diff <= 7 * 86_400_000;
}

export function JobList({ data }: { data: Page<Job> }) {
  if (!data.items.length)
    return (
      <div className="empty-state">
        <h2>Chưa có việc làm phù hợp</h2>
        <p>Thử từ khóa khác hoặc mở rộng lĩnh vực / địa điểm tìm kiếm.</p>
        <Link href="/jobs" className="view-all-link">
          Xem tất cả việc làm →
        </Link>
      </div>
    );
  return (
    <div className="st-jobs-grid">
      {data.items.map((job, idx) => {
        const isVip = Boolean(job.isVipAd);
        const isSponsored = Boolean(job.isSponsored);
        const isUrgent = Boolean(job.isUrgent) || isJobSoonExpiring(job.expiresAt);
        const isVerifiedBiz =
          Boolean(job.company.isVerified) ||
          job.company.verificationTier === "BUSINESS_VERIFIED";
        const isVerifiedDomain = job.company.verificationTier === "DOMAIN_VERIFIED";
        const isFeatured =
          !isVip &&
          (isSponsored || (isVerifiedBiz && Number(job.authenticityScore || 0) >= 85));
        const mediaCount = Array.isArray(job.mediaUrls) ? job.mediaUrls.length : 0;
        const levelLabel = job.level ? LEVEL_LABELS[job.level] || job.level : null;
        const visibleSkills = job.requiredSkills.slice(0, 3);
        const extraSkillCount = Math.max(0, job.requiredSkills.length - 3);

        return (
          <article
            className={`st-job-card ${isVip ? "is-vip" : ""}`}
            key={job.id}
          >
            {/* Header: Logo + Title/Company + Subtle Top-Right Tag */}
            <div className="st-job-head">
              <Link
                href={`/company/${job.company.id}`}
                className="st-job-logo"
                style={
                  job.company.logoUrl
                    ? undefined
                    : { background: logoColor(idx), color: "#fff" }
                }
                aria-label={job.company.name}
              >
                {job.company.logoUrl ? (
                  <img src={job.company.logoUrl} alt={job.company.name} loading="lazy" />
                ) : (
                  <span>{job.company.name.slice(0, 2).toUpperCase()}</span>
                )}
              </Link>

              <div className="st-job-title-wrap">
                <div className="st-job-title-top">
                  <h3 className="st-job-title">
                    <Link href={`/jobs/${job.id}`} title={job.title}>
                      {job.title}
                    </Link>
                  </h3>
                  {(isVip || isUrgent || isFeatured) && (
                    <div className="st-job-flags">
                      {isVip && <span className="st-job-flag is-vip">TOP</span>}
                      {!isVip && isUrgent && <span className="st-job-flag is-urgent">Gấp</span>}
                      {!isVip && !isUrgent && isFeatured && (
                        <span className="st-job-flag is-featured">Nổi bật</span>
                      )}
                    </div>
                  )}
                </div>

                <div className="st-job-company-line">
                  <Link
                    href={`/company/${job.company.id}`}
                    className="st-job-company-name"
                    title={job.company.name}
                  >
                    {job.company.name}
                  </Link>
                  {(isVerifiedBiz || isVerifiedDomain) && (
                    <span
                      className={`st-job-verified ${isVerifiedBiz ? "is-biz" : "is-domain"}`}
                      title={
                        isVerifiedBiz
                          ? "Doanh nghiệp đã xác thực MST & pháp lý"
                          : "Đã xác thực Email tên miền công ty"
                      }
                    >
                      ✓ {isVerifiedBiz ? "Xác thực" : "Email"}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Middle: Consistent Skills / Level Row (never leaves awkward blank void) */}
            <ul className="st-job-tags" aria-label="Kỹ năng & cấp bậc">
              {visibleSkills.map((skill, index) => (
                <li key={`${skill}-${index}`} className="st-job-tag">
                  {skill}
                </li>
              ))}
              {extraSkillCount > 0 && (
                <li className="st-job-tag is-more">+{extraSkillCount}</li>
              )}
              {levelLabel && (
                <li className="st-job-tag is-level">{levelLabel}</li>
              )}
              {job.isRemote && (
                <li className="st-job-tag is-remote">Linh hoạt</li>
              )}
              {!visibleSkills.length && !levelLabel && !job.isRemote && (
                <li className="st-job-tag">Toàn thời gian</li>
              )}
            </ul>

            {/* Footer: Salary + Location + Heart */}
            <div className="st-job-foot">
              <div className="st-job-meta">
                <span className="st-job-salary st-tabular">{compactSalary(job)}</span>
                <span className="st-job-dot" aria-hidden="true">·</span>
                <span className="st-job-loc" title={job.location || ""}>
                  {job.location || "Toàn quốc"}
                </span>
                {mediaCount > 0 && (
                  <span className="st-job-media-cnt" title={`${mediaCount} hình ảnh môi trường làm việc`}>
                    · {mediaCount} ảnh
                  </span>
                )}
              </div>
              <div className="st-job-save">
                <SaveJobButton jobId={job.id} />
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
