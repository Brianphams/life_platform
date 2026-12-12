"use client";
import { useEffect, useState } from "react";

export function PostMedia({
  urls,
  author,
}: {
  urls?: string[] | null;
  author: string;
}) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  useEffect(() => {
    if (openIndex === null) return;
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
    return () => window.removeEventListener("keydown", onKey);
  }, [openIndex, urls?.length]);
  if (!Array.isArray(urls) || urls.length === 0) return null;
  return (
    <>
      <div
        className={`post-media-grid post-media-count-${Math.min(urls.length, 4)}`}
      >
        {urls.map((url, index) => (
          <button
            className="post-media-tile"
            type="button"
            key={`${url}-${index}`}
            onClick={() => setOpenIndex(index)}
            aria-label={`Mở ảnh ${index + 1} của ${author}`}
          >
            <img
              src={url}
              alt={`Ảnh ${index + 1} trong bài viết của ${author}`}
              loading="lazy"
            />
          </button>
        ))}
      </div>
      {openIndex !== null && (
        <div
          className="post-media-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Xem ảnh bài viết"
          onClick={() => setOpenIndex(null)}
        >
          <button
            type="button"
            className="post-media-close"
            onClick={() => setOpenIndex(null)}
            aria-label="Đóng ảnh"
          >
            ✕
          </button>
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
          <span className="post-media-counter">
            {openIndex + 1}/{urls.length}
          </span>
        </div>
      )}
    </>
  );
}
