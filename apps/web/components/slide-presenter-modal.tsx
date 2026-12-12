"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookmarkSimple,
  CheckCircle,
  Clock,
  CornersOut,
  Lightbulb,
  Moon,
  Note,
  Pause,
  Play,
  SpeakerHigh,
  SquaresFour,
  StopCircle,
  Sun,
  X,
} from "@phosphor-icons/react";
import type { NodeProgressState } from "./knowledge-tree-view";
import {
  renderTextWithHighlights,
  type StudyHighlightRecord,
} from "./edu-highlight-assistant";
import {
  OriginalSlideViewer,
  type SlideVisualAsset,
} from "./original-slide-viewer";

export type PresenterSlide = {
  id: string;
  order: number;
  nodeId: string;
  layout: "CONCEPT" | "FRAMEWORK" | "COMPARE" | "CASE_STUDY";
  title: string;
  subtitle?: string;
  summary: string;
  bullets: string[];
  speakerNotes?: string;
  sourceRef?: string;
  visualAsset?: SlideVisualAsset;
  visualData?: {
    steps?: string[];
    doList?: string[];
    dontList?: string[];
    highlight?: string;
    statValue?: string;
    statLabel?: string;
  };
  milestonePrompt: string;
  flashcard: {
    front: string;
    back: string;
  };
};

export const SLIDE_LAYOUT_LABELS: Record<PresenterSlide["layout"], string> = {
  CONCEPT: "Khái niệm cốt lõi",
  FRAMEWORK: "Quy trình từng bước",
  COMPARE: "So sánh thực chiến",
  CASE_STUDY: "Tình huống & Số liệu",
};

/**
 * Shared 16:9 Presentation Slide Canvas used in both Studio inline stage,
 * Fullscreen Presenter Mode, and Printable Landscape PDF Export.
 */
export function SlideStageCanvas({
  slide,
  index,
  total,
  nodeState,
  theme = "light",
  showMilestonePrompt = true,
  isFullscreen = false,
  viewMode = "ORIGINAL",
  highlights,
  onClickHighlight,
}: {
  slide: PresenterSlide;
  index: number;
  total: number;
  nodeState?: NodeProgressState;
  theme?: "light" | "dark";
  showMilestonePrompt?: boolean;
  isFullscreen?: boolean;
  viewMode?: "ORIGINAL" | "AI_SUMMARY";
  highlights?: StudyHighlightRecord[];
  onClickHighlight?: (hl: StudyHighlightRecord) => void;
}) {
  if (slide.visualAsset && viewMode !== "AI_SUMMARY") {
    return (
      <OriginalSlideViewer
        asset={slide.visualAsset}
        index={index}
        total={total}
        slideTitle={slide.title}
        isFullscreen={isFullscreen}
        highlights={highlights}
        onClickHighlight={onClickHighlight}
      />
    );
  }

  const safeSummary = typeof slide.summary === "string" ? slide.summary : "";
  const extraBullets = (Array.isArray(slide.bullets) ? slide.bullets : [])
    .filter((b): b is string => typeof b === "string" && b.trim().length > 0)
    .filter((b) => b.trim().toLowerCase() !== safeSummary.trim().toLowerCase());
  const rawHighlight =
    typeof slide.visualData?.highlight === "string" ? slide.visualData.highlight : "";
  const showHighlight =
    rawHighlight.trim().length > 0 &&
    rawHighlight.trim().toLowerCase() !== safeSummary.trim().toLowerCase();
  const safeSteps = Array.isArray(slide.visualData?.steps)
    ? slide.visualData.steps.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    : [];
  const safeDoList = Array.isArray(slide.visualData?.doList)
    ? slide.visualData.doList.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    : [];
  const safeDontList = Array.isArray(slide.visualData?.dontList)
    ? slide.visualData.dontList.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    : [];
  const safeStatValue =
    typeof slide.visualData?.statValue === "string" || typeof slide.visualData?.statValue === "number"
      ? String(slide.visualData.statValue)
      : "";
  const safeStatLabel =
    typeof slide.visualData?.statLabel === "string" ? slide.visualData.statLabel : "";
  const progressPct = total > 0 ? Math.round(((index + 1) / total) * 100) : 100;

  return (
    <article
      className={`nlm-slide-canvas is-theme-${theme} is-layout-${slide.layout.toLowerCase()} ${
        isFullscreen ? "is-fullscreen-canvas" : ""
      }`}
    >
      {/* Top Meta Strip */}
      <div className="nlm-canvas-top">
        <div className="nlm-canvas-top-left">
          <span className="edu-slide-counter mono">
            {String(index + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
          </span>
          <span className="edu-slide-layout-label">{SLIDE_LAYOUT_LABELS[slide.layout]}</span>
        </div>
        {nodeState && nodeState.status !== "UNSEEN" && (
          <span className={`kt-status-pill is-${nodeState.status.toLowerCase()}`}>
            {nodeState.status === "MASTERED"
              ? "Đã vững"
              : nodeState.status === "WEAK"
                ? "Điểm yếu"
                : "Đang ôn"}
          </span>
        )}
      </div>

      {/* Main Content Area */}
      <div className="nlm-canvas-body">
        <div className="nlm-canvas-header">
          {slide.subtitle && <p className="nlm-slide-subtitle">{slide.subtitle}</p>}
          <h3 className="edu-slide-title">
            {renderTextWithHighlights(slide.title, highlights, onClickHighlight)}
          </h3>
          <p className="edu-slide-summary">
            {renderTextWithHighlights(safeSummary, highlights, onClickHighlight)}
          </p>
        </div>

        {slide.layout === "FRAMEWORK" && safeSteps.length >= 2 ? (
          <div className="edu-steps-grid">
            {safeSteps.map((step, i) => (
              <div key={i} className="edu-step-card">
                <span className="edu-step-num mono">{String(i + 1).padStart(2, "0")}</span>
                <p>{renderTextWithHighlights(step, highlights, onClickHighlight)}</p>
              </div>
            ))}
          </div>
        ) : slide.layout === "COMPARE" && (safeDoList.length > 0 || safeDontList.length > 0) ? (
          <div className="edu-compare-grid">
            <div className="edu-compare-col is-do">
              <h4>Nên áp dụng</h4>
              <ul>
                {safeDoList.map((item, i) => (
                  <li key={i}>{renderTextWithHighlights(item, highlights, onClickHighlight)}</li>
                ))}
              </ul>
            </div>
            <div className="edu-compare-col is-dont">
              <h4>Lỗi cần tránh</h4>
              <ul>
                {safeDontList.map((item, i) => (
                  <li key={i}>{renderTextWithHighlights(item, highlights, onClickHighlight)}</li>
                ))}
              </ul>
            </div>
          </div>
        ) : slide.layout === "CASE_STUDY" && safeStatValue ? (
          <div className="nlm-case-grid">
            <div className="nlm-stat-spotlight">
              <span className="nlm-stat-value mono">{safeStatValue}</span>
              {safeStatLabel && <span className="nlm-stat-label">{safeStatLabel}</span>}
            </div>
            {extraBullets.length > 0 && (
              <ul className="edu-slide-bullets">
                {extraBullets.map((b, i) => (
                  <li key={i}>{renderTextWithHighlights(b, highlights, onClickHighlight)}</li>
                ))}
              </ul>
            )}
          </div>
        ) : extraBullets.length > 0 ? (
          <ul className="edu-slide-bullets">
            {extraBullets.map((b, i) => (
              <li key={i}>{renderTextWithHighlights(b, highlights, onClickHighlight)}</li>
            ))}
          </ul>
        ) : null}

        {showHighlight && (
          <div className="edu-slide-highlight">
            <Lightbulb size={16} weight="fill" />
            <span>{rawHighlight}</span>
          </div>
        )}
      </div>

      {/* Footer: Milestone Prompt + Source Citation + Progress Bar */}
      <div className="nlm-canvas-footer">
        {showMilestonePrompt && !isFullscreen && (
          <div className="edu-milestone-prompt">
            <span>Mốc tự kiểm tra:</span> {slide.milestonePrompt}
          </div>
        )}
        <div className="nlm-canvas-foot-meta">
          <span className="nlm-source-cite">
            {slide.sourceRef ? `Nguồn: ${slide.sourceRef}` : `Slide ${index + 1}`}
          </span>
          <span className="mono nlm-progress-pct">{progressPct}%</span>
        </div>
        <div className="nlm-progress-rail" aria-hidden="true">
          <div className="nlm-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
      </div>
    </article>
  );
}

type ModalProps = {
  deckTitle: string;
  slides: PresenterSlide[];
  initialIndex: number;
  initialTheme?: "light" | "dark";
  nodeStates: Record<string, NodeProgressState>;
  busy?: boolean;
  onIndexChange: (idx: number) => void;
  onMarkMilestone: (slide: PresenterSlide, action: "SLIDE_MASTERED" | "SLIDE_MARK_WEAK") => void;
  onClose: () => void;
};

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function SlidePresenterModal({
  deckTitle,
  slides,
  initialIndex,
  initialTheme = "dark",
  nodeStates,
  busy = false,
  onIndexChange,
  onMarkMilestone,
  onClose,
}: ModalProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [idx, setIdx] = useState(initialIndex);
  const [theme, setTheme] = useState<"light" | "dark">(initialTheme);
  const [showNotes, setShowNotes] = useState(true);
  const [showGrid, setShowGrid] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const activeSlide = slides[idx] || slides[0];
  const autoPlayRef = useRef(autoPlay);
  autoPlayRef.current = autoPlay;

  const stopVoice = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setSpeaking(false);
  }, []);

  const speakSlide = useCallback(
    (slide: PresenterSlide, slideIndex: number) => {
      stopVoice();
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const script =
        slide.speakerNotes?.trim() ||
        `${slide.title}. ${slide.summary}. ${slide.bullets.slice(0, 2).join(". ")}`;
      const utt = new SpeechSynthesisUtterance(script);
      utt.lang = "vi-VN";
      utt.rate = 1.02;
      const voices = window.speechSynthesis.getVoices();
      const viVoice =
        voices.find((v) => /vi[-_]?vn/i.test(v.lang) && /natural|neural|online|hoaimy|namminh/i.test(v.name)) ||
        voices.find((v) => /^vi\b/i.test(v.lang));
      if (viVoice) utt.voice = viVoice;

      utt.onstart = () => setSpeaking(true);
      utt.onend = () => {
        setSpeaking(false);
        if (autoPlayRef.current && slideIndex < slides.length - 1) {
          const nextIdx = slideIndex + 1;
          setIdx(nextIdx);
          onIndexChange(nextIdx);
          window.setTimeout(() => {
            if (autoPlayRef.current && slides[nextIdx]) {
              speakSlide(slides[nextIdx], nextIdx);
            }
          }, 450);
        } else {
          setAutoPlay(false);
        }
      };
      utt.onerror = () => {
        setSpeaking(false);
        setAutoPlay(false);
      };
      window.speechSynthesis.speak(utt);
    },
    [onIndexChange, slides, stopVoice],
  );

  // Sync parent index
  const goTo = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(slides.length - 1, next));
      stopVoice();
      setAutoPlay(false);
      setIdx(clamped);
      onIndexChange(clamped);
    },
    [onIndexChange, slides.length, stopVoice],
  );

  // Request browser Fullscreen safely on mount (non-fatal fallback if denied)
  useEffect(() => {
    const el = rootRef.current;
    if (el && typeof el.requestFullscreen === "function" && !document.fullscreenElement) {
      el.requestFullscreen().catch(() => {});
    }
    const timer = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => {
      window.clearInterval(timer);
      stopVoice();
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [stopVoice]);

  // Keyboard shortcuts: Left/Right/Space, N (notes), G (grid), V (voice), Esc (exit)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") {
        e.preventDefault();
        setShowGrid(false);
        goTo(idx + 1);
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        setShowGrid(false);
        goTo(idx - 1);
      } else if (e.key === "n" || e.key === "N") {
        setShowNotes((v) => !v);
      } else if (e.key === "g" || e.key === "G") {
        setShowGrid((v) => !v);
      } else if (e.key === "v" || e.key === "V") {
        if (speaking) {
          stopVoice();
          setAutoPlay(false);
        } else if (activeSlide) {
          speakSlide(activeSlide, idx);
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeSlide, goTo, idx, onClose, speakSlide, speaking, stopVoice]);

  if (!activeSlide) return null;
  const activeState = nodeStates[activeSlide.nodeId];

  return (
    <div
      ref={rootRef}
      className={`nlm-presenter-overlay is-theme-${theme}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Trình chiếu slide: ${deckTitle}`}
    >
      {/* Top Bar */}
      <header className="nlm-presenter-topbar">
        <div className="nlm-presenter-title-wrap">
          <span className="nlm-presenter-live-dot" />
          <strong>{deckTitle}</strong>
          <span className="mono nlm-presenter-timer">
            <Clock size={13} /> {formatClock(elapsedSec)}
          </span>
        </div>

        <div className="nlm-presenter-top-actions">
          <button
            type="button"
            className={`nlm-p-btn ${showGrid ? "is-active" : ""}`}
            onClick={() => setShowGrid((v) => !v)}
            title="Xem lưới tất cả slide (G)"
          >
            <SquaresFour size={15} /> Lưới ({slides.length})
          </button>
          <button
            type="button"
            className={`nlm-p-btn ${showNotes ? "is-active" : ""}`}
            onClick={() => setShowNotes((v) => !v)}
            title="Bật/tắt lời thuyết minh diễn giả (N)"
          >
            <Note size={15} /> Lời diễn giả
          </button>
          <button
            type="button"
            className="nlm-p-btn"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            title="Chuyển nền trình chiếu Sáng / Tối"
          >
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            {theme === "dark" ? "Nền sáng" : "Nền tối"}
          </button>
          <button
            type="button"
            className="nlm-p-btn"
            onClick={() => {
              const el = rootRef.current;
              if (!document.fullscreenElement && el?.requestFullscreen) {
                el.requestFullscreen().catch(() => {});
              } else if (document.fullscreenElement) {
                document.exitFullscreen().catch(() => {});
              }
            }}
            title="Toàn màn hình (F)"
          >
            <CornersOut size={15} />
          </button>
          <button
            type="button"
            className="nlm-p-btn is-close"
            onClick={onClose}
            aria-label="Thoát trình chiếu"
          >
            <X size={16} /> Thoát
          </button>
        </div>
      </header>

      {/* Center Stage or Slide Sorter Grid */}
      <div className={`nlm-presenter-body ${showNotes && !showGrid ? "has-notes" : ""}`}>
        {showGrid ? (
          <div className="nlm-sorter-grid" role="list" aria-label="Tất cả các slide">
            {slides.map((s, i) => {
              const st = nodeStates[s.nodeId]?.status || "UNSEEN";
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`nlm-sorter-card ${i === idx ? "is-current" : ""}`}
                  onClick={() => {
                    setShowGrid(false);
                    goTo(i);
                  }}
                >
                  <div className="nlm-sorter-card-top">
                    <span className="mono">{String(i + 1).padStart(2, "0")}</span>
                    <span className={`kt-node-dot is-${st.toLowerCase()}`} />
                  </div>
                  <strong>{s.title}</strong>
                  <p>{s.summary}</p>
                </button>
              );
            })}
          </div>
        ) : (
          <>
            <div className="nlm-presenter-stage-wrap">
              <SlideStageCanvas
                slide={activeSlide}
                index={idx}
                total={slides.length}
                nodeState={activeState}
                theme={theme}
                showMilestonePrompt={false}
                isFullscreen={true}
              />
            </div>

            {showNotes && (
              <aside className="nlm-presenter-notes" aria-label="Lời thuyết minh diễn giả">
                <div className="nlm-notes-head">
                  <span>Lời thuyết minh diễn giả</span>
                  <span className="mono">Slide {idx + 1}</span>
                </div>
                <p className="nlm-notes-script">
                  {activeSlide.speakerNotes || activeSlide.summary}
                </p>
                <div className="nlm-notes-prompt">
                  <strong>Câu hỏi tự kiểm tra:</strong>
                  <p>{activeSlide.milestonePrompt}</p>
                </div>
                {activeState?.userMilestoneNote && (
                  <div className="nlm-notes-personal">
                    <strong>Ghi chú của bạn:</strong>
                    <p>{activeState.userMilestoneNote}</p>
                  </div>
                )}
              </aside>
            )}
          </>
        )}
      </div>

      {/* Bottom Floating Presenter Dock */}
      <footer className="nlm-presenter-dock">
        <div className="nlm-dock-group">
          <button
            type="button"
            className="nlm-p-btn"
            disabled={idx === 0}
            onClick={() => goTo(idx - 1)}
          >
            <ArrowLeft size={15} /> Trước
          </button>
          <span className="mono nlm-dock-counter">
            {idx + 1} / {slides.length}
          </span>
          <button
            type="button"
            className="nlm-p-btn"
            disabled={idx >= slides.length - 1}
            onClick={() => goTo(idx + 1)}
          >
            Tiếp <ArrowRight size={15} />
          </button>
        </div>

        <div className="nlm-dock-group">
          <button
            type="button"
            className={`nlm-p-btn ${speaking && !autoPlay ? "is-active" : ""}`}
            onClick={() => {
              if (speaking) {
                stopVoice();
                setAutoPlay(false);
              } else {
                setAutoPlay(false);
                speakSlide(activeSlide, idx);
              }
            }}
          >
            {speaking ? <StopCircle size={15} weight="fill" /> : <SpeakerHigh size={15} />}
            {speaking ? "Dừng đọc" : "Đọc slide"}
          </button>
          <button
            type="button"
            className={`nlm-p-btn ${autoPlay ? "is-primary" : ""}`}
            onClick={() => {
              if (autoPlay) {
                setAutoPlay(false);
                stopVoice();
              } else {
                setAutoPlay(true);
                speakSlide(activeSlide, idx);
              }
            }}
          >
            {autoPlay ? <Pause size={15} weight="fill" /> : <Play size={15} weight="fill" />}
            {autoPlay ? "Đang trình chiếu tự động" : "Tự chạy có thuyết minh"}
          </button>
        </div>

        <div className="nlm-dock-group">
          <button
            type="button"
            className="nlm-p-btn"
            disabled={busy}
            onClick={() => onMarkMilestone(activeSlide, "SLIDE_MASTERED")}
          >
            <CheckCircle size={15} weight="fill" /> Đã vững
          </button>
          <button
            type="button"
            className={`nlm-p-btn ${activeState?.isBookmarked ? "is-warn" : ""}`}
            disabled={busy}
            onClick={() => onMarkMilestone(activeSlide, "SLIDE_MARK_WEAK")}
          >
            <BookmarkSimple size={15} weight={activeState?.isBookmarked ? "fill" : "regular"} />
            {activeState?.isBookmarked ? "Đã lưu mốc yếu" : "Đánh dấu cần ôn"}
          </button>
        </div>
      </footer>
    </div>
  );
}
