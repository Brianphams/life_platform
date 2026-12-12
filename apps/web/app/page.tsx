import Link from "next/link";
import { jsonLd } from "@talentflow/contracts";
import { jobs } from "../lib/data";
import { formatDotNumber } from "../lib/format";
import { metadata, site } from "../lib/seo";
import { JobList } from "../components/jobs";
import { HomeHeroCarousel } from "../components/home-hero-carousel";

export const dynamic = "force-dynamic";

export const generateMetadata = () =>
  metadata(
    "Cơ hội nghề nghiệp của bạn",
    "Tìm việc làm, khám phá công ty và chuẩn bị hồ sơ cho bước tiến tiếp theo cùng HMB Life.",
    "/",
  );

type FeaturedCompany = {
  id: string;
  name: string;
  industry?: string | null;
  address?: string | null;
  description?: string | null;
  logoUrl?: string | null;
  coverUrl?: string | null;
  isVerified?: boolean;
  sizeRange?: string | null;
  openJobsCount: number;
  followerCount: number;
};

async function fetchHomeHighlights(): Promise<{
  featuredCompanies: FeaturedCompany[];
}> {
  const origin = process.env.PUBLIC_API_ORIGIN || "http://127.0.0.1:3001";
  try {
    const res = await fetch(`${origin}/api/v1/public-highlights`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error("not ok");
    return (await res.json()) as {
      featuredCompanies: FeaturedCompany[];
    };
  } catch {
    return {
      featuredCompanies: [],
    };
  }
}

export default async function Home() {
  const [data, highlights] = await Promise.all([
    jobs(new URLSearchParams({ limit: "6" })).catch(() => ({
      items: [],
      pagination: { page: 1, pageSize: 6, total: 0, totalPages: 1 },
    })),
    fetchHomeHighlights(),
  ]);

  const { origin } = site();
  const homeSchema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${origin}/#organization`,
        name: "HMB Life",
        url: origin,
        description:
          "Nền tảng kết nối nghề nghiệp, xây dựng hồ sơ và tuyển dụng chuyên nghiệp.",
      },
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        url: origin,
        name: "HMB Life",
        inLanguage: "vi-VN",
        publisher: { "@id": `${origin}/#organization` },
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${origin}/search?q={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(homeSchema) }}
      />

      {/* BAND 1: Full-Bleed Sliding Editorial Hero Banner */}
      <HomeHeroCarousel />

      {/* BAND 2: Featured Verified Enterprises (Warm Stone Contrast Band) */}
      {highlights.featuredCompanies.length > 0 && (
        <section className="home-companies-band">
          <div className="home-band-inner">
            <div className="jobs-header">
              <div>
                <div className="jobs-header-badge">
                  <span className="jobs-header-dot" />
                  <span>Doanh nghiệp nổi bật</span>
                </div>
                <h2 className="jobs-heading">Các tổ chức đang tuyển dụng</h2>
                <p className="jobs-subheading">
                  Khám phá văn hóa làm việc, quy trình phỏng vấn thực tế và vị trí đang mở
                </p>
              </div>
              <Link href="/search?q=a&type=companies" className="view-all-link">
                <span>Khám phá doanh nghiệp</span>
                <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path d="M14 5l7 7m0 0l-7 7m7-7H3" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
                </svg>
              </Link>
            </div>

            <div className="home-companies-grid">
              {highlights.featuredCompanies.map((company) => (
                <Link
                  key={company.id}
                  href={`/company/${company.id}`}
                  className="home-company-card"
                >
                  <div className="home-company-cover">
                    {company.coverUrl ? (
                      <img src={company.coverUrl} alt="" loading="lazy" />
                    ) : null}
                    {company.isVerified && (
                      <span className="home-company-verified-tag">Đã xác thực</span>
                    )}
                  </div>
                  <div className="home-company-body">
                    <div className="home-company-logo">
                      {company.logoUrl ? (
                        <img src={company.logoUrl} alt={company.name} />
                      ) : (
                        <span>{company.name.slice(0, 2).toUpperCase()}</span>
                      )}
                    </div>
                    <h3>{company.name}</h3>
                    <p className="home-company-ind">
                      {company.industry || "Doanh nghiệp công nghệ"}
                      {company.address ? ` · ${company.address}` : ""}
                    </p>
                    <div className="home-company-foot">
                      <span className="home-company-jobs-pill">
                        {formatDotNumber(company.openJobsCount)} vị trí đang mở
                      </span>
                      <span className="home-company-followers">
                        {formatDotNumber(company.followerCount)} theo dõi
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* BAND 3: Latest Job Opportunities (Crisp Elevated Band) */}
      <section className="jobs-section home-jobs-band" id="jobs-section">
        <div className="jobs-section-inner">
          <div className="jobs-header">
            <div>
              <div className="jobs-header-badge">
                <span className="jobs-header-dot" />
                <span>Tuyển dụng hàng đầu</span>
              </div>
              <h2 className="jobs-heading">Những cơ hội mới</h2>
              <p className="jobs-subheading">
                Cập nhật liên tục những vị trí việc làm có mức đãi ngộ tốt nhất
              </p>
            </div>
            <div className="jobs-controls">
              <div className="jobs-filter-tabs hide-mobile">
                <Link href="/jobs" className="filter-tab">
                  Tất cả
                </Link>
                <Link href="/jobs?q=Developer" className="filter-tab">
                  IT / Phần mềm
                </Link>
                <Link href="/jobs?q=Designer" className="filter-tab">
                  Thiết kế
                </Link>
                <Link href="/jobs?q=Product" className="filter-tab">
                  Sản phẩm
                </Link>
                <Link href="/jobs?q=Marketing" className="filter-tab">
                  Marketing
                </Link>
              </div>
              <Link href="/jobs" className="view-all-link">
                <span>Xem tất cả việc làm</span>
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
                    strokeWidth="2"
                  />
                </svg>
              </Link>
            </div>
          </div>
          <JobList data={data} />
        </div>
      </section>

      {/* BAND 4: Deep Editorial AI Ecosystem Showcase (High-Contrast Dark Band) */}
      <section className="home-ecosystem-band">
        <div className="home-band-inner">
          <div className="home-eco-header">
            <div>
              <span className="home-eco-eyebrow">HỆ SINH THÁI SỰ NGHIỆP AI</span>
              <h2>Tăng tốc bứt phá với bộ công cụ thực chiến</h2>
              <p>
                Từ chuẩn hóa CV, học Slide tương tác bôi đen hỏi AI đến luyện phỏng vấn giọng nói theo ngành — tất cả trong một nền tảng.
              </p>
            </div>
            <Link href="/pricing" className="home-eco-plan-link">
              Xem các gói AI &amp; Doanh nghiệp →
            </Link>
          </div>

          <div className="home-eco-cards">
            <Link href="/ai-coach" className="home-eco-card">
              <span className="home-eco-tag">01 · Phỏng vấn AI</span>
              <h3>Luyện phỏng vấn bằng Giọng nói</h3>
              <p>
                Trả lời trực tiếp bằng micro hoặc văn bản, AI chấm 4 tiêu chí chuyên sâu, phân tích tốc độ nói &amp; đề xuất bài học bù 5 phút.
              </p>
              <span className="home-eco-cta">Bắt đầu luyện ngay →</span>
            </Link>

            <Link href="/career-growth?tab=edu" className="home-eco-card">
              <span className="home-eco-tag">02 · Edu Studio</span>
              <h3>Học Slide gốc &amp; Bôi đen hỏi Gia sư AI</h3>
              <p>
                Tải lên PDF hoặc PowerPoint giữ nguyên hình ảnh &amp; bảng biểu, bôi đen trực tiếp bất kỳ thuật ngữ nào để AI giải thích streaming.
              </p>
              <span className="home-eco-cta">Mở Edu Studio →</span>
            </Link>

            <Link href="/cv-builder" className="home-eco-card">
              <span className="home-eco-tag">03 · CV Studio</span>
              <h3>Tạo CV chuẩn ATS trong 5 phút</h3>
              <p>
                Hơn 20 mẫu CV chuẩn quốc tế, xem trước trực tiếp, chấm điểm tương thích JD và xuất PDF sắc nét sẵn sàng ứng tuyển.
              </p>
              <span className="home-eco-cta">Tạo CV miễn phí →</span>
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
