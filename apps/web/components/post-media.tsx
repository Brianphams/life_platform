"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export function PostMedia({
  urls,
  author,
}: {
  urls?: string[] | null;
  author: string;
}) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (openIndex === null || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenIndex(null);
      if (event.key === "ArrowRight")
        setOpenIndex((index) =>
          index === null ? null : (index + 1) % (urls?.length || 1),
        );
      if (event.key === "ArrowLeft")
        setOpenIndex((index) =>
          index === null
            ? null
            : (index - 1 + (urls?.length || 1)) % (urls?.length || 1),
        );
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [openIndex, urls?.length]);

  if (!Array.isArray(urls) || urls.length === 0) return null;

  const visibleUrls = urls.slice(0, 4);
  const extraCount = urls.length > 4 ? urls.length - 4 : 0;

  return (
    <>
      <div
        className={`post-media-grid post-media-count-${Math.min(urls.length, 4)}`}
      >
        {visibleUrls.map((url, index) => {
          const isMoreTile = index === 3 && extraCount > 0;
          return (
            <button
              className={`post-media-tile ${isMoreTile ? "has-more-overlay" : ""}`}
              type="button"
              key={`${url}-${index}`}
              onClick={() => setOpenIndex(index)}
              aria-label={`Mở ảnh ${index + 1} của ${author}`}
            >
              <img
                src={url}
                alt={`Ảnh ${index + 1} trong bài viết của ${author}`}
                loading="lazy"
                decoding="async"
              />
              {isMoreTile && (
                <span className="post-media-more-badge" aria-hidden="true">
                  +{extraCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {openIndex !== null &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="post-media-lightbox"
            role="dialog"
            aria-modal="true"
            aria-label="Xem ảnh bài viết"
            onClick={() => setOpenIndex(null)}
            onTouchStart={(event) => {
              touchStartX.current = event.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(event) => {
              if (touchStartX.current === null || urls.length <= 1) return;
              const endX = event.changedTouches[0]?.clientX ?? touchStartX.current;
              const delta = endX - touchStartX.current;
              touchStartX.current = null;
              if (Math.abs(delta) > 45) {
                setOpenIndex((curr) => {
                  if (curr === null) return null;
                  return delta < 0
                    ? (curr + 1) % urls.length
                    : (curr - 1 + urls.length) % urls.length;
                });
              }
            }}
          >
            <div className="post-media-lb-bar" onClick={(e) => e.stopPropagation()}>
              <span className="post-media-counter">
                {openIndex + 1} / {urls.length}
              </span>
              <button
                type="button"
                className="post-media-close"
                onClick={() => setOpenIndex(null)}
                aria-label="Đóng ảnh"
              >
                ✕
              </button>
            </div>

            {urls.length > 1 && (
              <button
                type="button"
                className="post-media-nav post-media-prev"
                onClick={(event) => {
                  event.stopPropagation();
                  setOpenIndex((openIndex - 1 + urls.length) % urls.length);
                }}
                aria-label="Ảnh trước"
              >
                ‹
              </button>
            )}
            <img
              src={urls[openIndex]}
              alt={`Ảnh ${openIndex + 1} trong bài viết của ${author}`}
              onClick={(event) => event.stopPropagation()}
            />
            {urls.length > 1 && (
              <button
                type="button"
                className="post-media-nav post-media-next"
                onClick={(event) => {
                  event.stopPropagation();
                  setOpenIndex((openIndex + 1) % urls.length);
                }}
                aria-label="Ảnh tiếp theo"
              >
                ›
              </button>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
