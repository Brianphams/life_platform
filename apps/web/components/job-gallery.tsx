"use client";
import { useEffect, useState } from "react";
import { CaretLeft, CaretRight, Images, X } from "@phosphor-icons/react";

export function JobGallery({
  images,
  title,
}: {
  images?: string[] | null;
  title: string;
}) {
  const list = Array.isArray(images) ? images.filter(Boolean).slice(0, 6) : [];
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  useEffect(() => {
    if (activeIdx === null) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setActiveIdx(null);
      else if (e.key === "ArrowRight")
        setActiveIdx((i) => (i === null ? null : (i + 1) % list.length));
      else if (e.key === "ArrowLeft")
        setActiveIdx((i) => (i === null ? null : (i - 1 + list.length) % list.length));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeIdx, list.length]);

  if (!list.length) return null;

  return (
    <section className="job-gallery-section" aria-label="Hình ảnh môi trường làm việc">
      <div className="job-gallery-head">
        <h2>
          <Images size={18} weight="duotone" aria-hidden="true" /> Hình ảnh văn phòng &amp; tuyển dụng
        </h2>
        <span>{list.length} ảnh · Bấm để phóng to</span>
      </div>
      <div className={`job-gallery-grid count-${Math.min(list.length, 4)}`}>
        {list.map((src, idx) => (
          <button
            key={`${src}-${idx}`}
            type="button"
            className="job-gallery-thumb"
            onClick={() => setActiveIdx(idx)}
            aria-label={`Xem ảnh ${idx + 1} của ${title}`}
          >
            <img src={src} alt={`${title} — ảnh ${idx + 1}`} loading="lazy" />
          </button>
        ))}
      </div>

      {activeIdx !== null && (
        <div
          className="job-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Xem ảnh phóng to"
          onClick={() => setActiveIdx(null)}
        >
          <div className="job-lightbox-inner" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="job-lightbox-close"
              onClick={() => setActiveIdx(null)}
              aria-label="Đóng ảnh"
            >
              <X size={20} weight="bold" />
            </button>
            {list.length > 1 && (
              <button
                type="button"
                className="job-lightbox-nav is-prev"
                onClick={() => setActiveIdx((activeIdx - 1 + list.length) % list.length)}
                aria-label="Ảnh trước"
              >
                <CaretLeft size={22} weight="bold" />
              </button>
            )}
            <img
              src={list[activeIdx]}
              alt={`${title} — ảnh ${activeIdx + 1}`}
              className="job-lightbox-img"
            />
            {list.length > 1 && (
              <button
                type="button"
                className="job-lightbox-nav is-next"
                onClick={() => setActiveIdx((activeIdx + 1) % list.length)}
                aria-label="Ảnh tiếp theo"
              >
                <CaretRight size={22} weight="bold" />
              </button>
            )}
            <div className="job-lightbox-counter">
              {activeIdx + 1} / {list.length}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
