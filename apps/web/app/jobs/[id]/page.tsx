import Link from "next/link";
import { notFound } from "next/navigation";
import { job } from "../../../lib/data";
import { metadata, site } from "../../../lib/seo";
import { compactSalary, salary } from "../../../components/jobs";
import { jobPosting, jsonLd } from "@talentflow/contracts";
import { ApplicationForm } from "../../../components/application-form";
import { ReportTriggerButton } from "../../../components/report-dialog";
import { SaveJobButton } from "../../../components/save-job-button";
import { JobGallery } from "../../../components/job-gallery";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

const JOB_TYPE_LABELS: Record<string, string> = {
  FULL_TIME: "Toàn thời gian",
  PART_TIME: "Bán thời gian",
  CONTRACT: "Hợp đồng / Freelance",
  INTERNSHIP: "Thực tập",
};
const LEVEL_LABELS: Record<string, string> = {
  ENTRY: "Fresher / Mới vào nghề",
  JUNIOR: "Junior",
  MID: "Middle / Chuyên viên",
  SENIOR: "Senior / Chuyên gia",
  LEAD: "Trưởng nhóm / Lead",
  MANAGER: "Quản lý / Giám đốc",
};

export async function generateMetadata({ params }: Props) {
  const data = await job((await params).id);
  if (!data) notFound();
  return metadata(
    `${data.title} - ${data.company.name}`,
    data.description.slice(0, 155),
    `/jobs/${data.id}`,
    data.acceptingApplications,
  );
}
export default async function Detail({ params }: Props) {
  const data = await job((await params).id);
  if (!data) notFound();
  const schema = jobPosting(data, site().origin);
  const tier = data.company.verificationTier || (data.company.isVerified ? "BUSINESS_VERIFIED" : "INSTANT");
  const tierBadge =
    tier === "BUSINESS_VERIFIED"
      ? { label: "✓ Doanh nghiệp đã xác thực MST & Pháp lý", color: "#059669", bg: "rgba(16,185,129,0.12)" }
      : tier === "DOMAIN_VERIFIED"
        ? { label: "✓ Đã xác thực Email Công ty", color: "#0284c7", bg: "rgba(14,165,233,0.12)" }
        : tier === "TRUSTED_RECRUITER"
          ? { label: "Nhà tuyển dụng Uy tín", color: "#7c3aed", bg: "rgba(124,58,237,0.12)" }
          : { label: "Tin đăng nhanh · Chưa xác thực pháp lý", color: "#b45309", bg: "rgba(245,158,11,0.12)" };
  return (
    <section className="section">
      <nav className="breadcrumb" aria-label="Đường dẫn">
        <Link href="/jobs">Việc làm</Link>
        <span aria-hidden="true">/</span>
        <span>{data.title}</span>
      </nav>

      <div className="job-detail-hero">
        <div className="job-detail-hero-top">
          <div className="job-detail-hero-badges">
            <span className={`topcv-badge ${data.acceptingApplications ? "is-top" : ""}`}>
              {data.acceptingApplications ? "ĐANG TUYỂN" : "ĐÃ HẾT HẠN"}
            </span>
            {data.isUrgent && <span className="topcv-badge is-urgent">GẤP</span>}
            {data.isVipAd && <span className="topcv-badge is-hot">HOT</span>}
            <span
              className="job-detail-tier-pill"
              style={{ color: tierBadge.color, background: tierBadge.bg }}
            >
              {tierBadge.label}
            </span>
          </div>

          <div className="job-detail-title-row">
            <div>
              <h1>{data.title}</h1>
              <Link href={`/company/${data.company.id}`} className="job-detail-company-link">
                {data.company.name}
                {data.company.sizeRange ? ` · ${data.company.sizeRange}` : ""} ↗
              </Link>
            </div>
            <div className="job-detail-hero-actions">
              <SaveJobButton jobId={data.id} showLabel />
            </div>
          </div>
        </div>

        <div className="job-detail-stats-strip">
          <div className="job-stat-box">
            <span>Mức lương</span>
            <strong className="is-highlight">{compactSalary(data)}</strong>
          </div>
          <div className="job-stat-box">
            <span>Địa điểm</span>
            <strong>{data.location || "Toàn quốc"}</strong>
          </div>
          <div className="job-stat-box">
            <span>Cấp bậc</span>
            <strong>{LEVEL_LABELS[data.level] || data.level}</strong>
          </div>
          <div className="job-stat-box">
            <span>Hình thức làm việc</span>
            <strong>
              {JOB_TYPE_LABELS[data.jobType] || data.jobType}
              {data.isRemote ? " · Linh hoạt" : ""}
            </strong>
          </div>
        </div>
      </div>

      {(tier === "INSTANT" || data.softWarningNote) && (
        <div
          role="note"
          style={{
            marginBottom: 16,
            padding: "12px 14px",
            borderRadius: 12,
            border: "1px solid rgba(245, 158, 11, 0.4)",
            background: "rgba(245, 158, 11, 0.1)",
            fontSize: 13.5,
          }}
        >
          <strong>Lưu ý an toàn tuyển dụng:</strong>{" "}
          {data.softWarningNote ||
            "Đơn vị đăng tin hiện chưa hoàn tất xác thực Email công ty / Mã số thuế. HMB Life khuyến nghị ứng viên tìm hiểu kỹ trước khi phỏng vấn và tuyệt đối KHÔNG chuyển tiền, đặt cọc hoặc nạp tiền làm nhiệm vụ."}
        </div>
      )}
      <div className="detail-grid">
        <article className="prose">
          <JobGallery images={data.mediaUrls} title={data.title} />
          <h2>Mô tả công việc &amp; Yêu cầu</h2>
          <div className="job-description-body">
            {data.description || "Nhà tuyển dụng chưa cập nhật mô tả."}
          </div>
          <h2>Kỹ năng chuyên môn yêu cầu</h2>
          {data.requiredSkills.length ? (
            <ul className="skills">
              {data.requiredSkills.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          ) : (
            <p>Chưa có kỹ năng được liệt kê riêng.</p>
          )}
        </article>
        <aside className="summary">
          <h2>Thông tin chi tiết</h2>
          <dl>
            <dt>Thu nhập chi tiết</dt>
            <dd>{salary(data)}</dd>
            <dt>Địa điểm</dt>
            <dd>{data.location || "Chưa cập nhật"}</dd>
            <dt>Cấp bậc</dt>
            <dd>{LEVEL_LABELS[data.level] || data.level}</dd>
            <dt>Hình thức</dt>
            <dd>
              {JOB_TYPE_LABELS[data.jobType] || data.jobType}
              {data.isRemote ? " · Từ xa / Hybrid" : ""}
            </dd>
            {data.expiresAt && (
              <>
                <dt>Hạn ứng tuyển</dt>
                <dd>
                  {new Date(data.expiresAt).toLocaleDateString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })}
                </dd>
              </>
            )}
          </dl>
          {data.acceptingApplications ? (
            <>
              <ApplicationForm jobId={data.id} companyVerificationTier={tier} />
              <Link
                className="job-prep-cta"
                href={`/career-growth?mode=mock&jobId=${encodeURIComponent(data.id)}&companyId=${encodeURIComponent(data.company.id)}`}
              >
                Chuẩn bị phỏng vấn vị trí này →
              </Link>
              <p style={{ marginTop: 10, fontSize: 13 }}>
                <Link href="/applications">
                  Theo dõi trạng thái tại danh sách ứng tuyển →
                </Link>
              </p>
            </>
          ) : (
            <p className="notice">
              Tin đã hết hạn nhận hồ sơ.{" "}
              <Link href="/jobs">Khám phá cơ hội khác</Link>.
            </p>
          )}
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
            <ReportTriggerButton
              targetType="JOB"
              targetId={data.id}
              targetPreview={`${data.title} — ${data.company.name}`}
              label="Báo cáo tin tuyển dụng này"
            />
          </div>
        </aside>
      </div>
      {schema && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd(schema) }}
        />
      )}
    </section>
  );
}
