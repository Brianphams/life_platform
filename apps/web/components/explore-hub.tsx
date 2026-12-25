"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Compass,
  Crown,
  Sparkle,
  Briefcase,
  Buildings,
  GraduationCap,
  Hash,
  ArrowUpRight,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";

type ExploreData = {
  trendingTags: { tag: string; count: number }[];
  featuredCompanies: {
    id: string;
    name: string;
    industry?: string | null;
    address?: string | null;
    isVerified?: boolean;
    activeJobCount: number;
    knowledgeCount: number;
  }[];
  featuredJobs: {
    id: string;
    title: string;
    companyId: string;
    companyName: string;
    location?: string | null;
    level?: string;
    isRemote?: boolean;
    isSponsored?: boolean;
    isVipAd?: boolean;
    adTier?: "VIP" | "SPONSORED" | null;
    adPinned?: boolean;
    adCampaignId?: string | null;
    requiredSkills: string[];
  }[];
  courses: {
    id: string;
    title: string;
    skillName: string;
    durationMinutes: number;
    level: string;
    summary?: string;
  }[];
};

export function ExploreHub() {
  const [data, setData] = useState<ExploreData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    accountRequest("explore")
      .then((res) => setData(res))
      .catch((e) =>
        setError(e instanceof Error ? e.message : "Không tải được mục Khám phá."),
      );
  }, []);

  return (
    <div className="portal-container">
      <nav className="portal-breadcrumb" aria-label="Đường dẫn">
        <Link href="/">Trang chủ</Link>
        <span>/</span>
        <span>Trung tâm Khám phá</span>
      </nav>
      <header className="portal-header">
        <div className="portal-title-row">
          <div>
            <p className="eyebrow">KHÁM PHÁ</p>
            <h1 className="portal-title">Khám phá</h1>
            <p className="portal-desc">
              Chủ đề nổi bật, doanh nghiệp đang tuyển dụng, cơ hội việc làm và
              các khóa kỹ năng thực tế.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Link className="btn btn-primary" href="/cv-builder">
              Tạo CV
            </Link>
            <Link className="btn btn-outline" href="/workspace">
              Doanh nghiệp
            </Link>
          </div>
        </div>
      </header>

      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}

      {data && (
        <div className="explore-grid">
          <section className="panel">
            <div className="explore-section-head">
              <h2>
                <Hash size={20} /> Chủ đề đang thịnh hành
              </h2>
              <Link href="/feed">Bảng tin →</Link>
            </div>
            <div className="explore-tag-cloud">
              {data.trendingTags.map((t) => (
                <Link
                  key={t.tag}
                  href={`/search?q=${encodeURIComponent(t.tag.replace(/^#/, ""))}`}
                  className="explore-tag-pill"
                >
                  <strong>{t.tag}</strong>
                  <span>{formatDotNumber(t.count)} bài</span>
                </Link>
              ))}
            </div>
          </section>

          <section className="panel">
            <div className="explore-section-head">
              <h2>
                <Buildings size={20} /> Doanh nghiệp nổi bật
              </h2>
              <Link href="/jobs">Xem tất cả →</Link>
            </div>
            <div className="explore-cards-list">
              {data.featuredCompanies.map((c) => (
                <Link
                  key={c.id}
                  href={`/company/${c.id}`}
                  className="explore-item-card"
                >
                  <div>
                    <strong>
                      {c.name}{" "}
                      {c.isVerified && (
                        <span className="verified-check-badge">✓</span>
                      )}
                    </strong>
                    <p>
                      {c.industry || "Công nghệ"} · {c.activeJobCount} vị trí mở
                    </p>
                    <small className="rag-chip">
                      <Sparkle size={13} weight="fill" /> Hỏi đáp nhanh về công ty
                    </small>
                  </div>
                  <ArrowUpRight size={18} />
                </Link>
              ))}
            </div>
          </section>

          <section className="panel">
            <div className="explore-section-head">
              <h2>
                <Briefcase size={20} /> Cơ hội Việc làm Đề xuất
              </h2>
              <Link href="/jobs">Tìm việc →</Link>
            </div>
            <div className="explore-cards-list">
              {data.featuredJobs.map((j) => (
                <Link
                  key={j.id}
                  href={`/jobs/${j.id}`}
                  className={`explore-item-card ${j.isVipAd ? "is-sponsored is-vip-ad" : j.isSponsored ? "is-sponsored" : ""}`}
                  onClick={() => {
                    if (j.adCampaignId) {
                      void accountRequest(
                        `workspace/campaigns/${j.adCampaignId}/click`,
                        "POST",
                      ).catch(() => {});
                    }
                  }}
                >
                  <div>
                    {j.isVipAd ? (
                      <span className="vip-ad-badge is-compact" style={{ marginBottom: 6 }}>
                        <Crown size={12} weight="fill" />
                        <span>VIP · Tin ưu tiên hàng đầu</span>
                      </span>
                    ) : j.isSponsored ? (
                      <span className="sponsored-ad-badge is-compact" style={{ marginBottom: 6 }}>
                        <Sparkle size={12} weight="fill" />
                        <span>Tin nổi bật · Tài trợ</span>
                      </span>
                    ) : null}
                    <strong>{j.title}</strong>
                    <p>
                      {j.companyName} · {j.location || "Linh hoạt"}{" "}
                      {j.isRemote ? "· Remote/Hybrid" : ""}
                    </p>
                  </div>
                  <ArrowUpRight size={18} />
                </Link>
              ))}
            </div>
          </section>

          <section className="panel">
            <div className="explore-section-head">
              <h2>
                <GraduationCap size={20} /> Lộ trình Career Edu & Huy hiệu Kỹ năng
              </h2>
              <Link href="/career-growth">Học ngay →</Link>
            </div>
            <div className="explore-cards-list">
              {data.courses.map((course) => (
                <Link
                  key={course.id}
                  href="/career-growth"
                  className="explore-item-card"
                >
                  <div>
                    <strong>{course.title}</strong>
                    <p>
                      Kỹ năng xác thực: <b>{course.skillName}</b> ·{" "}
                      {course.durationMinutes} phút
                    </p>
                  </div>
                  <Compass size={18} />
                </Link>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
