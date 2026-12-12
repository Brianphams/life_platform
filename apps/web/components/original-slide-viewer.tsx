"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Image as ImageIcon, FilePdf, FilePpt, HighlighterCircle } from "@phosphor-icons/react";
import {
  renderTextWithHighlights,
  type StudyHighlightRecord,
} from "./edu-highlight-assistant";

export type VisualTextBox = {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fontSizePct?: number;
  bold?: boolean;
  color?: string;
  bgColor?: string;
  align?: "left" | "center" | "right";
};

export type VisualMediaItem = {
  url: string;
  x: number;
  y: number;
  w: number;
  h: number;
  alt?: string;
};

export type SlideVisualAsset = {
  kind: "PDF_PAGE" | "IMAGE_OVERLAY" | "PPTX_CANVAS";
  sha256: string;
  assetUrl: string;
  pageNumber?: number;
  aspectRatio?: number;
  bgColor?: string;
  bgImageUrl?: string;
  mediaItems?: VisualMediaItem[];
  textBoxes?: VisualTextBox[];
  hasNativePdfText?: boolean;
  fullPageText?: string;
  sourceFileName?: string;
};

// Module-level PDF document cache so flipping between pages is instant with 0 network re-fetches
const pdfDocPromiseCache = new Map<string, Promise<any>>();

async function loadPdfDocumentCached(assetUrl: string) {
  let promise = pdfDocPromiseCache.get(assetUrl);
  if (!promise) {
    promise = (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      const res = await fetch(assetUrl, { credentials: "same-origin" });
      if (!res.ok) throw new Error(`Không tải được trang PDF gốc (${res.status}).`);
      const buf = await res.arrayBuffer();
      const task = pdfjs.getDocument({ data: new Uint8Array(buf) });
      return task.promise;
    })().catch((err) => {
      pdfDocPromiseCache.delete(assetUrl);
      throw err;
    });
    pdfDocPromiseCache.set(assetUrl, promise);
  }
  return promise;
}

function findMatchingHighlight(
  text: string,
  highlights: StudyHighlightRecord[] | undefined,
): StudyHighlightRecord | null {
  if (!text || !highlights?.length) return null;
  const low = text.trim().toLowerCase();
  if (low.length < 2) return null;
  for (const hl of highlights) {
    const needle = String(hl.selectedText || "").trim().toLowerCase();
    if (needle.length < 3) continue;
    if (low.includes(needle) || (low.length >= 4 && needle.includes(low))) {
      return hl;
    }
  }
  return null;
}

function PdfPageStage({
  asset,
  highlights,
  onClickHighlight,
}: {
  asset: SlideVisualAsset;
  highlights?: StudyHighlightRecord[];
  onClickHighlight?: (hl: StudyHighlightRecord) => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const [stageWidth, setStageWidth] = useState(820);
  const [pageRatio, setPageRatio] = useState(asset.aspectRatio || 16 / 9);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [hasNativeTextItems, setHasNativeTextItems] = useState(asset.hasNativePdfText !== false);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w >= 200) setStageWidth(w);
    };
    update();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let activeRenderTask: any = null;
    let activeTextLayer: any = null;

    async function renderPage() {
      setLoading(true);
      setErr("");
      try {
        const pdfjs = await import("pdfjs-dist");
        const doc = await loadPdfDocumentCached(asset.assetUrl);
        if (cancelled) return;
        const pageNum = Math.max(1, Math.min(doc.numPages, asset.pageNumber || 1));
        const page = await doc.getPage(pageNum);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const natRatio = baseViewport.width / Math.max(1, baseViewport.height);
        setPageRatio(natRatio);

        const cssScale = Math.max(0.4, stageWidth / baseViewport.width);
        const viewport = page.getViewport({ scale: cssScale });
        const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        activeRenderTask = page.render({ canvasContext: ctx, viewport });
        await activeRenderTask.promise;
        if (cancelled) return;

        // Build aligned transparent native PDF TextLayer for crisp drag-to-select ("bôi đen")
        const textContent = await page.getTextContent();
        if (cancelled) return;
        const nativeChars = (textContent.items || [])
          .map((it: any) => (typeof it?.str === "string" ? it.str.trim() : ""))
          .join("").length;
        setHasNativeTextItems(nativeChars >= 12);

        const layerDiv = textLayerRef.current;
        if (layerDiv) {
          layerDiv.innerHTML = "";
          layerDiv.style.width = `${Math.floor(viewport.width)}px`;
          layerDiv.style.height = `${Math.floor(viewport.height)}px`;
          layerDiv.style.setProperty("--scale-factor", String(cssScale));
          layerDiv.style.setProperty("--total-scale-factor", String(cssScale));

          if (nativeChars >= 12 && typeof pdfjs.TextLayer === "function") {
            activeTextLayer = new pdfjs.TextLayer({
              textContentSource: textContent,
              container: layerDiv,
              viewport,
            });
            await activeTextLayer.render();
          }
        }
        setLoading(false);
      } catch (e: any) {
        if (cancelled || e?.name === "RenderingCancelledException") return;
        setErr(e instanceof Error ? e.message : "Chưa hiển thị được trang PDF gốc.");
        setLoading(false);
      }
    }

    void renderPage();
    return () => {
      cancelled = true;
      try {
        activeRenderTask?.cancel?.();
        activeTextLayer?.cancel?.();
      } catch {
        // ignore
      }
    };
  }, [asset.assetUrl, asset.pageNumber, stageWidth]);

  // Apply saved highlight tints onto matching spans inside the PDF TextLayer
  useEffect(() => {
    const layerDiv = textLayerRef.current;
    if (!layerDiv || !hasNativeTextItems) return;
    const spans = Array.from(layerDiv.querySelectorAll("span"));
    for (const sp of spans) {
      sp.classList.remove("osv-hl-span", "is-yellow", "is-green", "is-red", "is-blue");
      sp.onclick = null;
      const match = findMatchingHighlight(sp.textContent || "", highlights);
      if (match) {
        sp.classList.add("osv-hl-span", `is-${match.color.toLowerCase()}`);
        sp.title = match.aiAnswer
          ? "Bấm để xem lại giải thích AI & ghi chú"
          : "Bấm để xem ghi chú highlight";
        sp.onclick = (ev) => {
          ev.stopPropagation();
          onClickHighlight?.(match);
        };
      }
    }
  }, [highlights, hasNativeTextItems, loading, onClickHighlight]);

  return (
    <div
      ref={hostRef}
      className="osv-pdf-stage"
      style={{ aspectRatio: String(pageRatio) }}
    >
      <canvas ref={canvasRef} className="osv-pdf-canvas" />
      <div
        ref={textLayerRef}
        className="osv-text-layer textLayer"
        aria-label="Lớp chữ gốc trên trang PDF có thể bôi đen"
      />
      {/* Scanned PDF fallback: overlay OCR selectable boxes on top of canvas */}
      {!hasNativeTextItems && Array.isArray(asset.textBoxes) && asset.textBoxes.length > 0 && (
        <div className="osv-ocr-overlay" aria-label="Lớp chữ OCR có thể bôi đen">
          {asset.textBoxes.map((box, i) => {
            const hl = findMatchingHighlight(box.text, highlights);
            return (
              <span
                key={i}
                className={`osv-ocr-box ${hl ? `osv-hl-span is-${hl.color.toLowerCase()}` : ""}`}
                style={{
                  left: `${box.x}%`,
                  top: `${box.y}%`,
                  width: `${box.w}%`,
                  minHeight: `${box.h}%`,
                }}
                onClick={hl ? (ev) => { ev.stopPropagation(); onClickHighlight?.(hl); } : undefined}
              >
                {box.text}
              </span>
            );
          })}
        </div>
      )}
      {loading && (
        <div className="osv-loading-badge">Đang dựng trang PDF gốc sắc nét…</div>
      )}
      {err && <div className="osv-error-box">{err}</div>}
    </div>
  );
}

function ImageOverlayStage({
  asset,
  highlights,
  onClickHighlight,
}: {
  asset: SlideVisualAsset;
  highlights?: StudyHighlightRecord[];
  onClickHighlight?: (hl: StudyHighlightRecord) => void;
}) {
  const ratio = asset.aspectRatio && asset.aspectRatio > 0.3 ? asset.aspectRatio : 16 / 9;
  const boxes = Array.isArray(asset.textBoxes) ? asset.textBoxes : [];

  return (
    <div className="osv-image-stage" style={{ aspectRatio: String(ratio) }}>
      <img
        src={asset.assetUrl}
        alt={asset.sourceFileName || "Ảnh slide gốc"}
        className="osv-original-img"
        draggable={false}
      />
      {boxes.length > 0 && (
        <div className="osv-ocr-overlay" aria-label="Lớp chữ bôi đen trên ảnh slide gốc">
          {boxes.map((box, i) => {
            const hl = findMatchingHighlight(box.text, highlights);
            return (
              <span
                key={i}
                className={`osv-ocr-box ${hl ? `osv-hl-span is-${hl.color.toLowerCase()}` : ""}`}
                style={{
                  left: `${box.x}%`,
                  top: `${box.y}%`,
                  width: `${box.w}%`,
                  minHeight: `${box.h}%`,
                }}
                onClick={
                  hl
                    ? (ev) => {
                        ev.stopPropagation();
                        onClickHighlight?.(hl);
                      }
                    : undefined
                }
              >
                {box.text}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PptxCanvasStage({
  asset,
  highlights,
  onClickHighlight,
}: {
  asset: SlideVisualAsset;
  highlights?: StudyHighlightRecord[];
  onClickHighlight?: (hl: StudyHighlightRecord) => void;
}) {
  const ratio = asset.aspectRatio && asset.aspectRatio > 0.3 ? asset.aspectRatio : 16 / 9;
  const mediaItems = useMemo(() => asset.mediaItems || [], [asset.mediaItems]);
  const textBoxes = useMemo(() => asset.textBoxes || [], [asset.textBoxes]);

  return (
    <div
      className="osv-pptx-stage"
      style={{
        aspectRatio: String(ratio),
        backgroundColor: asset.bgColor || "#ffffff",
      }}
    >
      {asset.bgImageUrl && (
        <img
          src={asset.bgImageUrl}
          alt=""
          className="osv-pptx-bg-img"
          draggable={false}
        />
      )}

      {/* Original embedded slide images preserved at exact PowerPoint coordinates */}
      {mediaItems.map((m, idx) => (
        <div
          key={`media-${idx}`}
          className="osv-pptx-media"
          style={{
            left: `${m.x}%`,
            top: `${m.y}%`,
            width: `${m.w}%`,
            height: `${m.h}%`,
          }}
        >
          <img src={m.url} alt={m.alt || `Hình ${idx + 1}`} draggable={false} />
        </div>
      ))}

      {/* Original text boxes preserved at exact coordinates with full native drag-selection */}
      {textBoxes.map((tb, idx) => {
        const fontCqw = Math.max(1.2, Math.min(4.2, tb.fontSizePct || 1.8));
        return (
          <div
            key={`tb-${idx}`}
            className="osv-pptx-textbox"
            style={{
              left: `${tb.x}%`,
              top: `${tb.y}%`,
              width: `${tb.w}%`,
              minHeight: `${tb.h}%`,
              fontSize: `clamp(11px, ${fontCqw}cqw, 36px)`,
              fontWeight: tb.bold ? 600 : 400,
              color: tb.color || "#111827",
              backgroundColor: tb.bgColor || "transparent",
              textAlign: tb.align || "left",
            }}
          >
            {tb.text.split("\n").map((line, li) => (
              <p key={li}>
                {renderTextWithHighlights(line, highlights, onClickHighlight)}
              </p>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Renders the untouched Original Visual Slide (PDF Canvas + TextLayer,
 * Image + OCR Selectable Text Overlay, or Preserved PPTX Media + Selectable Text Canvas)
 * while enabling seamless drag-to-highlight ("bôi đen") right over the slide.
 */
export function OriginalSlideViewer({
  asset,
  index,
  total,
  slideTitle,
  isFullscreen = false,
  highlights,
  onClickHighlight,
}: {
  asset: SlideVisualAsset;
  index: number;
  total: number;
  slideTitle?: string;
  isFullscreen?: boolean;
  highlights?: StudyHighlightRecord[];
  onClickHighlight?: (hl: StudyHighlightRecord) => void;
}) {
  const isPptxSource =
    asset.kind === "PPTX_CANVAS" ||
    Boolean(asset.sourceFileName && /\.pptx$/i.test(asset.sourceFileName));
  const kindMeta = isPptxSource
    ? { icon: FilePpt, label: `PowerPoint gốc · Slide ${asset.pageNumber || index + 1}` }
    : asset.kind === "PDF_PAGE"
      ? { icon: FilePdf, label: `PDF gốc · Trang ${asset.pageNumber || index + 1}` }
      : { icon: ImageIcon, label: `Ảnh slide gốc` };
  const KindIcon = kindMeta.icon;

  return (
    <article
      className={`osv-shell ${isFullscreen ? "is-fullscreen" : ""}`}
      aria-label={slideTitle || `Slide gốc ${index + 1}`}
    >
      <div className="osv-stage-frame">
        {asset.kind === "PDF_PAGE" ? (
          <PdfPageStage
            asset={asset}
            highlights={highlights}
            onClickHighlight={onClickHighlight}
          />
        ) : asset.kind === "PPTX_CANVAS" ? (
          <PptxCanvasStage
            asset={asset}
            highlights={highlights}
            onClickHighlight={onClickHighlight}
          />
        ) : (
          <ImageOverlayStage
            asset={asset}
            highlights={highlights}
            onClickHighlight={onClickHighlight}
          />
        )}
      </div>

      <div className="osv-caption-bar">
        <span className="osv-caption-left">
          <KindIcon size={15} weight="duotone" />
          <strong>
            {String(index + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
          </strong>
          <span>· {kindMeta.label}</span>
          {asset.sourceFileName && (
            <span className="osv-source-name">({asset.sourceFileName})</span>
          )}
        </span>
        <span className="osv-caption-hint">
          <HighlighterCircle size={14} weight="fill" /> Giữ nguyên hình gốc · Bôi đen trực tiếp để hỏi AI
        </span>
      </div>
    </article>
  );
}
