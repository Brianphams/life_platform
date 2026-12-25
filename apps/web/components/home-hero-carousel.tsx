"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CaretLeft, CaretRight, Sparkle } from "@phosphor-icons/react";
import { SearchForm } from "./jobs";

type HeroSlide = {
  id: string;
  tabLabel: string;
  badge: string;
  titleLine1: string;
  titleAccent: string;
  titleLine2: string;
  description: string;
  image: string;
  imageMobile: string;
  imageAlt: string;
  primaryCta: { label: string; href: string };
  secondaryCta: { label: string; href: string };
  chips: string[];
};

const HERO_SLIDES: HeroSlide[] = [
  {
    id: "career",
    tabLabel: "Việc làm & Cơ hội",
    badge: "VIỆC LÀM & SỰ NGHIỆP",
    titleLine1: "Cơ hội phù hợp.",
    titleAccent: "Bước tiến",
    titleLine2: "của bạn.",
    description:
      "Khám phá hàng loạt vị trí chất lượng từ doanh nghiệp đã xác thực, chuẩn hóa CV trong 5 phút và kết nối trực tiếp với nhà tuyển dụng.",
    image: "/images/hero/hero-career-skyline.jpg",
    imageMobile: "/images/hero/hero-career-skyline-800w.jpg",
    imageAlt: "Hai chuyên gia Việt Nam trao đổi cơ hội nghề nghiệp trong văn phòng hiện đại",
    primaryCta: { label: "Khám phá việc làm", href: "/jobs" },
    secondaryCta: { label: "Tạo CV miễn phí", href: "/cv-builder" },
    chips: ["React", "TypeScript", "Product", "UI/UX", "Python AI", "Kinh doanh"],
  },
  {
    id: "ai-coach",
    tabLabel: "Luyện phỏng vấn AI",
    badge: "LUYỆN AI & EDU STUDIO",
    titleLine1: "Luyện phỏng vấn thật.",
    titleAccent: "Tự tin",
    titleLine2: "vượt mọi vòng.",
    description:
      "Luyện nói trực tiếp với AI chấm điểm 4 tiêu chí, học Slide tương tác bôi đen hỏi Gia sư AI tức thì và tích lũy huy hiệu kỹ năng xác thực.",
    image: "/images/hero/hero-ai-studio.jpg",
    imageMobile: "/images/hero/hero-ai-studio-800w.jpg",
    imageAlt: "Ứng viên Việt Nam luyện phỏng vấn trực tuyến tại không gian làm việc hiện đại",
    primaryCta: { label: "Bắt đầu Luyện AI ngay", href: "/ai-coach" },
    secondaryCta: { label: "Mở Edu Studio", href: "/career-growth" },
    chips: ["System Design", "Frontend", "Product Manager", "Marketing", "Tài chính"],
  },
  {
    id: "community",
    tabLabel: "Cộng đồng & Doanh nghiệp",
    badge: "CỘNG ĐỒNG CHUYÊN GIA",
    titleLine1: "Mạng lưới chất lượng.",
    titleAccent: "Kết nối",
    titleLine2: "bền vững.",
    description:
      "Theo dõi chuyên gia đầu ngành, tham gia nhóm thảo luận nghề nghiệp, trao đổi tin nhắn trực tiếp và khám phá văn hóa công ty minh bạch.",
    image: "/images/hero/hero-community-hub.jpg",
    imageMobile: "/images/hero/hero-community-hub-800w.jpg",
    imageAlt: "Cộng đồng chuyên gia kết nối và trao đổi tại không gian sáng tạo hiện đại",
    primaryCta: { label: "Khám phá bảng tin", href: "/feed" },
    secondaryCta: { label: "Mở rộng mạng lưới", href: "/network" },
    chips: ["VinaCloud", "FinPay", "MedCare", "Nexus AI", "Khai Minh"],
  },
];

export function HomeHeroCarousel() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [deferredReady, setDeferredReady] = useState(false);
  const [isLitePerf, setIsLitePerf] = useState(false);

  useEffect(() => {
    const syncTier = () => {
      setIsLitePerf(document.documentElement.dataset.perfTier === "lite");
    };
    syncTier();
    window.addEventListener("life:perf-tier", syncTier);
    const idleTimer = window.setTimeout(() => setDeferredReady(true), 1200);
    return () => {
      window.removeEventListener("life:perf-tier", syncTier);
      window.clearTimeout(idleTimer);
    };
  }, []);

  useEffect(() => {
    if (paused || isLitePerf) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 6800);
    return () => window.clearInterval(timer);
  }, [paused, isLitePerf]);

  const active = HERO_SLIDES[index];

  const goPrev = () =>
    setIndex((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);
  const goNext = () =>
    setIndex((prev) => (prev + 1) % HERO_SLIDES.length);

  return (
    <section
      className="home-hero-showcase"
      aria-label="Điểm nổi bật HMB Life"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onKeyDown={(e) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          goPrev();
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          goNext();
        }
      }}
    >
      {/* Hover-revealed Left / Right Slide Arrows */}
      <button
        type="button"
        className="home-hero-nav-btn is-prev"
        onClick={goPrev}
        aria-label="Slide trước"
        title="Slide trước"
      >
        <CaretLeft size={22} weight="bold" aria-hidden="true" />
      </button>
      <button
        type="button"
        className="home-hero-nav-btn is-next"
        onClick={goNext}
        aria-label="Slide tiếp theo"
        title="Slide tiếp theo"
      >
        <CaretRight size={22} weight="bold" aria-hidden="true" />
      </button>
      {/* Full-Bleed Background Slide Layers */}
      <div className="home-hero-slides-bg" aria-hidden="true">
        {HERO_SLIDES.map((slide, idx) => {
          const shouldRenderImg = idx === 0 || idx === index || deferredReady;
          return (
            <div
              key={slide.id}
              className={`home-hero-bg-layer ${idx === index ? "is-active" : ""}`}
            >
              {shouldRenderImg && (
                <img
                  src={isLitePerf ? slide.imageMobile : slide.image}
                  srcSet={`${slide.imageMobile} 800w, ${slide.image} 1376w`}
                  sizes="100vw"
                  width={1376}
                  height={768}
                  loading={idx === 0 ? "eager" : "lazy"}
                  decoding="async"
                  fetchPriority={idx === 0 ? "high" : "low"}
                  alt={slide.imageAlt}
                />
              )}
            </div>
          );
        })}
        <div className="home-hero-scrim" />
      </div>

      {/* Foreground Editorial Content */}
      <div className="home-hero-inner">
        <div className="home-hero-copy">
          <div className="home-hero-pill-badge">
            <span className="home-hero-pill-dot" />
            <span>{active.badge}</span>
          </div>

          <h1 className="home-hero-title">
            {active.titleLine1}
            <br />
            <span className="home-hero-title-accent">{active.titleAccent}</span>{" "}
            {active.titleLine2}
          </h1>

          <p className="home-hero-desc">{active.description}</p>

          {/* Always-accessible Job Search Bar floating over Hero */}
          <div className="home-hero-search-dock">
            <SearchForm />
          </div>

          {/* Quick Action CTAs + Skill Chips */}
          <div className="home-hero-cta-row">
            <Link href={active.primaryCta.href} className="home-hero-cta-primary">
              <Sparkle size={17} weight="fill" />
              <span>{active.primaryCta.label}</span>
              <ArrowRight size={16} weight="bold" />
            </Link>
            <Link href={active.secondaryCta.href} className="home-hero-cta-ghost">
              <span>{active.secondaryCta.label}</span>
            </Link>
          </div>

          <div className="home-hero-chips-row">
            <span className="home-hero-chips-label">Tìm nhanh:</span>
            {active.chips.map((chip) => (
              <Link
                key={chip}
                href={`/search?q=${encodeURIComponent(chip)}`}
                className="home-hero-chip"
              >
                {chip} <span>↗</span>
              </Link>
            ))}
          </div>
        </div>

        {/* Minimalist Centered Dot Indicators */}
        <div className="home-hero-dots" role="tablist" aria-label="Chuyển ảnh nền trang chủ">
          {HERO_SLIDES.map((slide, idx) => (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={idx === index}
              aria-label={`Slide ${idx + 1}: ${slide.tabLabel}`}
              title={slide.tabLabel}
              className={`home-hero-dot ${idx === index ? "is-active" : ""}`}
              onClick={() => setIndex(idx)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
