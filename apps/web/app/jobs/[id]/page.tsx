import Link from "next/link";
import { notFound } from "next/navigation";
import { job } from "../../../lib/data";
import { metadata, site } from "../../../lib/seo";
import { salary } from "../../../components/jobs";
import { jobPosting, jsonLd } from "@talentflow/contracts";
import { ApplicationForm } from "../../../components/application-form";
import { ReportTriggerButton } from "../../../components/report-dialog";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };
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
  return (
    <section className="section">
      <nav className="breadcrumb" aria-label="Đường dẫn">
        <Link href="/jobs">Việc làm</Link>
        <span aria-hidden="true">/</span>
        <span>{data.title}</span>
      </nav>
      <div className="detail-header">
        <p className="eyebrow">
          {data.acceptingApplications ? "ĐANG TUYỂN" : "ĐÃ HẾT HẠN"}
        </p>
        <h1>{data.title}</h1>
        <Link href={`/company/${data.company.id}`}>{data.company.name} ↗</Link>
      </div>
      <div className="detail-grid">
        <article className="prose">
          <h2>Mô tả công việc</h2>
          <p>{data.description || "Nhà tuyển dụng chưa cập nhật mô tả."}</p>
          <h2>Kỹ năng yêu cầu</h2>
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
          <h2>Thông tin công việc</h2>
          <dl>
            <dt>Mức lương</dt>
            <dd>{salary(data)}</dd>
            <dt>Địa điểm</dt>
            <dd>{data.location || "Chưa cập nhật"}</dd>
            <dt>Cấp bậc</dt>
            <dd>{data.level}</dd>
            <dt>Hình thức</dt>
            <dd>
              {data.jobType}
              {data.isRemote ? " · Từ xa" : ""}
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
              <ApplicationForm jobId={data.id} />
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
