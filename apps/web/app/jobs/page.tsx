import type { Metadata } from "next";
import { jobs } from "../../lib/data";
import { formatDotNumber } from "../../lib/format";
import { metadata } from "../../lib/seo";
import { JobList, Pagination, SearchForm } from "../../components/jobs";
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
  const raw = typeof input.page === "string" ? Number(input.page) : 1;
  const page = Number.isSafeInteger(raw) && raw >= 1 && raw <= 100000 ? raw : 1;
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (location) params.set("location", location);
  if (page > 1) params.set("page", String(page));
  return { q, location, params };
}
export async function generateMetadata({
  searchParams,
}: Props): Promise<Metadata> {
  const { q, location, params } = parameters(await searchParams);
  return metadata(
    q ? `Việc làm ${q}` : "Tìm việc làm",
    "Khám phá các vị trí đang tuyển và tìm công việc phù hợp với kỹ năng, địa điểm của bạn.",
    `/jobs${params.size ? "?" + params : ""}`,
    !q && !location,
  );
}
export default async function Jobs({ searchParams }: Props) {
  const { q, location, params } = parameters(await searchParams),
    data = await jobs(params);
  return (
    <section className="section">
      <p className="eyebrow">CƠ HỘI ĐANG MỞ</p>
      <h1>Tìm công việc tiếp theo.</h1>
      <SearchForm q={q} location={location} />
      <div className="results-label">
        <span>{formatDotNumber(data.pagination.total)} việc làm đang tuyển</span>
        <span>Mới đăng trước</span>
      </div>
      <JobList data={data} />
      <Pagination data={data} params={params} />
    </section>
  );
}
