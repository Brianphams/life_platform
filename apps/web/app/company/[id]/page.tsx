import "../../company-intel.css";
import { notFound } from "next/navigation";
import { jsonLd } from "@talentflow/contracts";
import { company, jobs } from "../../../lib/data";
import { metadata, site } from "../../../lib/seo";
import { JobList, Pagination } from "../../../components/jobs";
import { CompanyQaWidget } from "../../../components/company-qa-widget";
import { formatDotNumber } from "../../../lib/format";
export const dynamic = "force-dynamic";
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
export async function generateMetadata({ params, searchParams }: Props) {
  const data = await company((await params).id);
  if (!data) notFound();
  const raw = (await searchParams).page;
  const page =
    typeof raw === "string" &&
    /^\d+$/.test(raw) &&
    Number(raw) > 1 &&
    Number(raw) <= 100000
      ? Number(raw)
      : 1;
  return metadata(
    `Việc làm tại ${data.name}`,
    data.description.slice(0, 155),
    `/company/${data.id}${page > 1 ? "?page=" + page : ""}`,
    data.description.length >= 20,
  );
}
export default async function CompanyPage({ params, searchParams }: Props) {
  const data = await company((await params).id);
  if (!data) notFound();
  const input = await searchParams,
    raw = typeof input.page === "string" ? Number(input.page) : 1;
  const page = Number.isSafeInteger(raw) && raw > 0 && raw <= 100000 ? raw : 1;
  const openings = await jobs(
    new URLSearchParams({ companyId: data.id, page: String(page) }),
  );
  const { origin } = site();
  const companyUrl = `${origin}/company/${encodeURIComponent(data.id)}`;
  const companySchema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: data.name,
        url: companyUrl,
        ...(data.description ? { description: data.description } : {}),
        ...(data.industry ? { industry: data.industry } : {}),
        ...(data.website ? { sameAs: [data.website] } : {}),
        ...(data.address
          ? {
              address: {
                "@type": "PostalAddress",
                streetAddress: data.address,
              },
            }
          : {}),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Việc làm",
            item: `${origin}/jobs`,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: data.name,
            item: companyUrl,
          },
        ],
      },
    ],
  };
  return (
    <section className="section">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(companySchema) }}
      />
      <p className="eyebrow">NHÀ TUYỂN DỤNG</p>
      <h1>{data.name}</h1>
      <p className="intro">
        {data.industry}
        {data.address ? ` · ${data.address}` : ""}
      </p>
      <div className="prose">
        <p>{data.description || "Công ty chưa cập nhật giới thiệu."}</p>
        {data.website && (
          <a
            href={data.website}
            rel="nofollow noopener noreferrer"
            target="_blank"
          >
            Website công ty ↗
          </a>
        )}
        <p>
          <a href="/workspace">Không gian quản trị doanh nghiệp & HR →</a>
        </p>
      </div>
      <CompanyQaWidget companyId={data.id} companyName={data.name} />
      <div className="section-heading">
        <h2>Vị trí đang tuyển</h2>
        <span>{formatDotNumber(openings.pagination.total)} công việc</span>
      </div>
      <JobList data={openings} />
      <Pagination
        data={openings}
        params={new URLSearchParams()}
        path={`/company/${data.id}`}
      />
    </section>
  );
}
