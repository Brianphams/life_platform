import Link from "next/link";
import type { Metadata } from "next";
import { jobs } from "../../lib/data";
import { formatDotNumber } from "../../lib/format";
import { metadata } from "../../lib/seo";
import { JobList, Pagination, SearchForm } from "../../components/jobs";
import { JobsTaxonomyBar } from "../../components/jobs-taxonomy-bar";
export const dynamic = "force-dynamic";
type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
function parameters(input: Record<string, string | string[] | undefined>) {
  const q = typeof input.q === "string" ? input.q.trim().slice(0, 120) : "";
  const location =
    typeof input.location === "string"
      ? input.location.trim().slice(0, 100)
      : "";
  const domainId =
    typeof input.domainId === "string" && /^[a-z0-9-]{36}$/i.test(input.domainId.trim())
      ? input.domainId.trim()
      : "";
  const subdomainId =
    typeof input.subdomainId === "string" && /^[a-z0-9-]{36}$/i.test(input.subdomainId.trim())
      ? input.subdomainId.trim()
      : "";
  const raw = typeof input.page === "string" ? Number(input.page) : 1;
  const page = Number.isSafeInteger(raw) && raw >= 1 && raw <= 100000 ? raw : 1;
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (location) params.set("location", location);
  if (domainId) params.set("domainId", domainId);
  if (subdomainId) params.set("subdomainId", subdomainId);
  if (page > 1) params.set("page", String(page));
  return { q, location, domainId, subdomainId, params };
}
export async function generateMetadata({
  searchParams,
}: Props): Promise<Metadata> {
  const { q, location, params } = parameters(await searchParams);
  return metadata(
    q ? `Việc làm ${q}` : "Tìm việc làm",
    "Khám phá các vị trí đang tuyển đã xác thực và tìm công việc phù hợp với kỹ năng, địa điểm của bạn.",
    `/jobs${params.size ? "?" + params : ""}`,
    !q && !location,
  );
}
export default async function Jobs({ searchParams }: Props) {
  const { q, location, domainId, subdomainId, params } = parameters(
      await searchParams,
    ),
    data = await jobs(params);
  return (
    <section className="section">
      <div className="jobs-page-head">
        <div>
          <p className="eyebrow">CƠ HỘI ĐANG MỞ · ĐÃ XÁC THỰC</p>
          <h1>Tìm công việc tiếp theo.</h1>
        </div>
        <aside className="jobs-employer-cta" aria-label="Dành cho nhà tuyển dụng">
          <div className="jobs-employer-cta-copy">
            <strong>Bạn là Nhà tuyển dụng?</strong>
            <span>Đăng tin nhanh trong 60s · Sàng lọc CV bằng AI</span>
          </div>
          <Link href="/recruiter/jobs/new" className="button jobs-employer-cta-btn">
            <span className="jobs-employer-cta-plus" aria-hidden="true">+</span>
            <span>Đăng tin tuyển dụng</span>
          </Link>
        </aside>
      </div>
      <SearchForm q={q} location={location} />
      <JobsTaxonomyBar
        q={q}
        location={location}
        domainId={domainId}
        subdomainId={subdomainId}
      />
      <div className="results-label">
        <span>{formatDotNumber(data.pagination.total)} việc làm đã xác thực đang tuyển</span>
        <span>Ưu tiên nổi bật &amp; mới đăng</span>
      </div>
      <JobList data={data} />
      <Pagination data={data} params={params} />
    </section>
  );
}
