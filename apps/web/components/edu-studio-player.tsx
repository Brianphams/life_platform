"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowRight,
  BookmarkSimple,
  Cards,
  CheckCircle,
  Exam,
  GitBranch,
  HighlighterCircle,
  Lightning,
  Moon,
  Note,
  Presentation,
  PresentationChart,
  Printer,
  SidebarSimple,
  Sparkle,
  SpeakerHigh,
  SquaresFour,
  StopCircle,
  Sun,
  WarningCircle,
  XCircle,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import {
  EduHighlightAssistant,
  EduHighlightsNotebook,
  type StudyHighlightRecord,
} from "./edu-highlight-assistant";
import {
  KnowledgeTreeView,
  type KnowledgeTreeData,
  type NodeProgressState,
} from "./knowledge-tree-view";
import {
  SlidePresenterModal,
  SlideStageCanvas,
  type PresenterSlide,
} from "./slide-presenter-modal";

export type StudioSlide = PresenterSlide;

export type StudioQuizQuestion = {
  id: string;
  question: string;
  options: string[];
  slideId: string;
  nodeId: string;
  explanation?: string;
};

export type QuizBreakdown = {
  questionIndex: number;
  questionId: string;
  question: string;
  options: string[];
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
  selectedRationale: string;
  slideId: string;
  slideTitle: string;
  nodeId: string;
  nodeTitle: string;
};

type StudioPayload = {
  courseId: string;
  isCustomDeck: boolean;
  title: string;
  skillName: string;
  summary: string;
  durationMinutes: number;
  level: string;
  slides: StudioSlide[];
  knowledgeTree: KnowledgeTreeData;
  quiz: StudioQuizQuestion[];
  nodeStates: Record<string, NodeProgressState>;
  userProgress: { quizScore?: number; badgeAwarded?: boolean } | null;
  highlights?: StudyHighlightRecord[];
  dueNodeIds: string[];
  embeddingMeta?: { indexedCount: number; totalSlides: number; model: string };
};

type DigDeeperResult = {
  explanation: string;
  realWorldExample: string;
  keyTakeaway: string;
  citedSlideId: string;
  citedSlideTitle: string;
  source: "AI" | "FALLBACK";
};

type Props = {
  courseId: string;
  initialSlideId?: string | null;
  initialTab?: "slides" | "tree" | "quiz" | "flashcards";
  onBack: () => void;
  onProgressUpdated?: (badgeAwarded?: boolean) => void;
};

export function EduStudioPlayer({
  courseId,
  initialSlideId = null,
  initialTab = "slides",
  onBack,
  onProgressUpdated,
}: Props) {
  const [studio, setStudio] = useState<StudioPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const studioSectionRef = useRef<HTMLElement | null>(null);
  const [mode, setMode] = useState<"slides" | "tree" | "quiz" | "flashcards" | "highlights">(initialTab);
  const [slideIdx, setSlideIdx] = useState(0);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [inspectHighlight, setInspectHighlight] = useState<StudyHighlightRecord | null>(null);

  // Dig Deeper (NotebookLM grounded explanation)
  const [digResult, setDigResult] = useState<DigDeeperResult | null>(null);
  const [digPrompt, setDigPrompt] = useState("");
  const [digTargetKey, setDigTargetKey] = useState<string>("");
  const [digLoading, setDigLoading] = useState(false);

  // Main Quiz state
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [quizResult, setQuizResult] = useState<{
    passed: boolean;
    quizScore: number;
    correctCount: number;
    totalCount: number;
    skillAwarded?: string | null;
    breakdown: QuizBreakdown[];
    weakNodeIds: string[];
  } | null>(null);

  // Weak-Spot AI Drill state
  const [drill, setDrill] = useState<{
    drillId: string;
    source: string;
    questions: StudioQuizQuestion[];
  } | null>(null);
  const [drillAnswers, setDrillAnswers] = useState<Record<number, number>>({});
  const [drillResult, setDrillResult] = useState<{
    passed: boolean;
    quizScore: number;
    correctCount: number;
    totalCount: number;
    breakdown: QuizBreakdown[];
  } | null>(null);

  // Presentation & NotebookLM Slide Deck controls
  const [presenterOpen, setPresenterOpen] = useState(false);
  const [slideTheme, setSlideTheme] = useState<"light" | "dark">("light");
  const [slideViewMode, setSlideViewMode] = useState<"ORIGINAL" | "AI_SUMMARY">("ORIGINAL");
  const [filmstripOpen, setFilmstripOpen] = useState(true);
  const [gridOpen, setGridOpen] = useState(false);
  const [speakerNotesOpen, setSpeakerNotesOpen] = useState(false);
  const [narrating, setNarrating] = useState(false);
  const [tutorPanelOpen, setTutorPanelOpen] = useState<boolean>(() =>
    typeof window === "undefined" ? true : window.innerWidth >= 1180,
  );
  const openTutorPanel = useCallback(() => setTutorPanelOpen(true), []);
  const closeTutorPanel = useCallback(() => setTutorPanelOpen(false), []);

  // Flashcard state
  const [cardIdx, setCardIdx] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);

  const stopInlineNarration = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setNarrating(false);
  }, []);

  useEffect(() => () => stopInlineNarration(), [stopInlineNarration]);

  function toggleInlineNarration(slide: StudioSlide) {
    if (narrating) {
      stopInlineNarration();
      return;
    }
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    stopInlineNarration();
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
    utt.onstart = () => setNarrating(true);
    utt.onend = () => setNarrating(false);
    utt.onerror = () => setNarrating(false);
    window.speechSynthesis.speak(utt);
  }

  const loadStudio = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data: StudioPayload = await accountRequest(`career-edu/courses/${courseId}/studio`);
      setStudio(data);
      if (initialSlideId && data.slides?.length) {
        const idx = data.slides.findIndex((s) => s.id === initialSlideId);
        if (idx >= 0) setSlideIdx(idx);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể tải không gian học tập.");
    } finally {
      setLoading(false);
    }
  }, [courseId, initialSlideId]);

  useEffect(() => {
    void loadStudio();
  }, [loadStudio]);

  const slides = studio?.slides || [];
  const activeSlide = slides[slideIdx] || null;
  const nodeStates = studio?.nodeStates || {};

  // Keyboard arrow navigation & F for fullscreen presentation when on Slide tab
  useEffect(() => {
    if (mode !== "slides" || slides.length === 0 || presenterOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight") {
        stopInlineNarration();
        setSlideIdx((i) => Math.min(slides.length - 1, i + 1));
        setDigResult(null);
        setNoteOpen(false);
      } else if (e.key === "ArrowLeft") {
        stopInlineNarration();
        setSlideIdx((i) => Math.max(0, i - 1));
        setDigResult(null);
        setNoteOpen(false);
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        stopInlineNarration();
        setPresenterOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, presenterOpen, slides.length, stopInlineNarration]);

  const weakCount = useMemo(() => {
    return Object.values(nodeStates).filter((n) => n.status === "WEAK" || n.isBookmarked).length;
  }, [nodeStates]);

  function jumpToSlide(slideId: string) {
    const idx = slides.findIndex((s) => s.id === slideId);
    if (idx >= 0) {
      setSlideIdx(idx);
      setMode("slides");
      setDigResult(null);
      setNoteOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  async function saveMilestone(
    slide: StudioSlide,
    action: "SLIDE_MASTERED" | "SLIDE_MARK_WEAK" | "FLASHCARD_KNOWN" | "FLASHCARD_FORGOT",
    note?: string,
  ) {
    if (!studio) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await accountRequest(`career-edu/courses/${studio.courseId}/milestones`, "POST", {
        slideId: slide.id,
        nodeId: slide.nodeId,
        action,
        ...(note !== undefined ? { note } : {}),
      });
      setStudio((prev) => (prev ? { ...prev, nodeStates: res.nodeStates || prev.nodeStates } : prev));
      if (action === "SLIDE_MASTERED") {
        setNotice(`Đã đánh dấu vững mốc "${slide.title}" trên Cây kiến thức.`);
      } else if (action === "SLIDE_MARK_WEAK") {
        setNotice(`Đã tạo mốc cần ôn cho "${slide.title}" và đưa vào hàng đợi ôn tập.`);
        setNoteOpen(false);
      }
      onProgressUpdated?.(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chưa lưu được mốc slide.");
    } finally {
      setBusy(false);
    }
  }

  async function triggerDigDeeper(opts: { slideId?: string; questionIndex?: number; key: string; prompt?: string }) {
    if (!studio) return;
    setDigLoading(true);
    setDigTargetKey(opts.key);
    setError("");
    try {
      const res: DigDeeperResult = await accountRequest(
        `career-edu/courses/${studio.courseId}/dig-deeper`,
        "POST",
        {
          slideId: opts.slideId,
          questionIndex: opts.questionIndex,
          prompt: opts.prompt || "",
        },
      );
      setDigResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể tải giải thích sâu lúc này.");
    } finally {
      setDigLoading(false);
    }
  }

  async function submitMainQuiz() {
    if (!studio) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const arr = studio.quiz.map((_, i) => answers[i] ?? -1);
      const res = await accountRequest(`career-edu/courses/${studio.courseId}/complete`, "POST", {
        answers: arr,
      });
      setQuizResult({
        passed: Boolean(res.passed),
        quizScore: Number(res.quizScore || 0),
        correctCount: Number(res.correctCount || 0),
        totalCount: Number(res.totalCount || studio.quiz.length),
        skillAwarded: res.skillAwarded || null,
        breakdown: Array.isArray(res.breakdown) ? res.breakdown : [],
        weakNodeIds: Array.isArray(res.weakNodeIds) ? res.weakNodeIds : [],
      });
      if (res.nodeStates) {
        setStudio((prev) =>
          prev
            ? {
                ...prev,
                nodeStates: res.nodeStates,
                userProgress: prev.isCustomDeck
                  ? prev.userProgress
                  : {
                      quizScore: Math.max(Number(prev.userProgress?.quizScore || 0), Number(res.quizScore || 0)),
                      badgeAwarded: Boolean(prev.userProgress?.badgeAwarded) || Boolean(res.passed),
                    },
              }
            : prev,
        );
      }
      onProgressUpdated?.(Boolean(res.passed));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể nộp bài kiểm tra.");
    } finally {
      setBusy(false);
    }
  }

  async function startWeakDrill(nodeIds: string[]) {
    if (!studio) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await accountRequest(`career-edu/courses/${studio.courseId}/weak-drill`, "POST", {
        nodeIds,
      });
      setDrill({
        drillId: res.drillId,
        source: res.source,
        questions: Array.isArray(res.questions) ? res.questions : [],
      });
      setDrillAnswers({});
      setDrillResult(null);
      setMode("quiz");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể tạo bộ câu hỏi ôn điểm yếu.");
    } finally {
      setBusy(false);
    }
  }

  async function submitWeakDrill() {
    if (!studio || !drill) return;
    setBusy(true);
    setError("");
    try {
      const arr = drill.questions.map((_, i) => drillAnswers[i] ?? -1);
      const res = await accountRequest(
        `career-edu/courses/${studio.courseId}/weak-drill/submit`,
        "POST",
        { drillId: drill.drillId, answers: arr },
      );
      setDrillResult({
        passed: Boolean(res.passed),
        quizScore: Number(res.quizScore || 0),
        correctCount: Number(res.correctCount || 0),
        totalCount: Number(res.totalCount || drill.questions.length),
        breakdown: Array.isArray(res.breakdown) ? res.breakdown : [],
      });
      if (res.nodeStates) {
        setStudio((prev) => (prev ? { ...prev, nodeStates: res.nodeStates } : prev));
      }
      onProgressUpdated?.(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể chấm bộ ôn tập điểm yếu.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <section className="panel edu-studio-shell" style={{ padding: 32, textAlign: "center", color: "var(--muted)" }}>
        Đang chuẩn bị không gian Slide & Cây kiến thức…
      </section>
    );
  }

  if (!studio) {
    return (
      <section className="panel edu-studio-shell" style={{ padding: 24 }}>
        <p className="form-error">{error || "Không tìm thấy khóa học."}</p>
        <button type="button" className="ciq-toggle-btn" onClick={onBack}>
          ← Quay lại danh sách
        </button>
      </section>
    );
  }

  const activeSlideState = activeSlide ? nodeStates[activeSlide.nodeId] : undefined;
  const activeCardSlide = slides[cardIdx] || slides[0] || null;
  const courseHighlights = studio.highlights || [];
  const activeSlideHighlights = activeSlide
    ? courseHighlights.filter((h) => !h.slideId || h.slideId === activeSlide.id)
    : [];

  return (
    <div className={`edu-split-workspace ${tutorPanelOpen ? "has-tutor" : ""}`}>
      <section ref={studioSectionRef} className="panel edu-studio-shell">
        {/* Studio Top Bar */}
        <div className="edu-studio-head">
          <div>
            <button type="button" className="edu-back-link" onClick={onBack}>
              <ArrowLeft size={14} /> Quay lại danh sách
            </button>
            <h2>{studio.title}</h2>
            <p className="edu-studio-meta">
              {studio.skillName} · {slides.length} slide tương tác · {studio.quiz.length} câu kiểm tra
              {studio.userProgress?.badgeAwarded && " · Đã đạt Huy hiệu"}
            </p>
            {studio.embeddingMeta && studio.embeddingMeta.indexedCount > 0 && (
              <div className="edu-embed-meta-row">
                <span className="edu-embed-pill">
                  <Sparkle size={12} weight="fill" /> Đã lưu Embed (
                  {studio.embeddingMeta.indexedCount}/{studio.embeddingMeta.totalSlides} slide)
                </span>
                {slides.some((s) => Boolean(s.visualAsset)) && (
                  <span className="edu-embed-pill is-visual">
                    Giữ nguyên hình gốc · Bôi đen trực tiếp
                  </span>
                )}
                {slides[0]?.visualAsset?.assetUrl?.startsWith("/edu-decks/") && (
                  <a
                    href={slides[0].visualAsset.assetUrl}
                    download
                    className="edu-embed-pill"
                    style={{ textDecoration: "none", fontWeight: 700 }}
                  >
                    ⬇ Tải PDF tham khảo
                  </a>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            className={`edu-tutor-toggle-btn ${tutorPanelOpen ? "is-open" : ""}`}
            onClick={() => setTutorPanelOpen((v) => !v)}
            aria-pressed={tutorPanelOpen}
          >
            <Sparkle size={15} weight="fill" />
            {tutorPanelOpen ? "Ẩn Gia sư AI" : "Mở Gia sư AI"}
          </button>
        </div>

      {/* 4 Clean Studio Tabs */}
      <div className="ciq-tabs edu-studio-tabs" role="tablist" aria-label="Chế độ học tương tác">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "slides"}
          className={mode === "slides" ? "is-active" : ""}
          onClick={() => setMode("slides")}
        >
          <PresentationChart size={15} /> Slide tương tác ({slides.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "tree"}
          className={mode === "tree" ? "is-active" : ""}
          onClick={() => setMode("tree")}
        >
          <GitBranch size={15} /> Cây kiến thức
          {weakCount > 0 && <span className="edu-weak-count">{weakCount} yếu</span>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "quiz"}
          className={mode === "quiz" ? "is-active" : ""}
          onClick={() => setMode("quiz")}
        >
          <Exam size={15} /> Kiểm tra & Giải thích
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "flashcards"}
          className={mode === "flashcards" ? "is-active" : ""}
          onClick={() => {
            setMode("flashcards");
            setCardFlipped(false);
          }}
        >
          <Cards size={15} /> Thẻ ghi nhớ
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "highlights"}
          className={mode === "highlights" ? "is-active" : ""}
          onClick={() => setMode("highlights")}
        >
          <HighlighterCircle size={15} /> Bôi đậm & Ghi chú
          {courseHighlights.length > 0 && (
            <span className="edu-hl-count">{courseHighlights.length}</span>
          )}
        </button>
      </div>

      {notice && (
        <p role="status" className="company-rag-notice" style={{ marginBottom: 14 }}>
          <CheckCircle size={16} weight="fill" /> {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="form-error" style={{ marginBottom: 14 }}>
          {error}
        </p>
      )}

      {/* ============================================================
          TAB 1: NOTEBOOKLM-STYLE SLIDE DECK WORKSPACE + FULLSCREEN PRESENTER
         ============================================================ */}
      {mode === "slides" && activeSlide && (
        <div className="edu-slide-view">
          {/* Presentation Studio Toolbar */}
          <div className="nlm-slide-toolbar" role="toolbar" aria-label="Công cụ trình chiếu slide">
            <div className="nlm-toolbar-group">
              {activeSlide.visualAsset && (
                <div className="osv-mode-switch" role="group" aria-label="Chế độ hiển thị slide">
                  <button
                    type="button"
                    className={slideViewMode === "ORIGINAL" ? "is-active" : ""}
                    onClick={() => setSlideViewMode("ORIGINAL")}
                  >
                    Slide gốc (Giữ hình)
                  </button>
                  <button
                    type="button"
                    className={slideViewMode === "AI_SUMMARY" ? "is-active" : ""}
                    onClick={() => setSlideViewMode("AI_SUMMARY")}
                  >
                    Tóm tắt AI
                  </button>
                </div>
              )}
              <button
                type="button"
                className={`ciq-toggle-btn ${filmstripOpen ? "is-selected" : ""}`}
                onClick={() => setFilmstripOpen((v) => !v)}
                title="Ẩn/hiện thanh danh sách slide bên trái"
              >
                <SidebarSimple size={15} /> Mục lục
              </button>
              <button
                type="button"
                className={`ciq-toggle-btn ${gridOpen ? "is-selected" : ""}`}
                onClick={() => setGridOpen((v) => !v)}
                title="Xem tất cả slide dạng lưới"
              >
                <SquaresFour size={15} /> Lưới ({slides.length})
              </button>
              <button
                type="button"
                className="ciq-toggle-btn"
                onClick={() => setSlideTheme((t) => (t === "light" ? "dark" : "light"))}
                title="Chuyển nền trình chiếu Sáng / Tối"
              >
                {slideTheme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
                {slideTheme === "dark" ? "Nền sáng" : "Nền tối"}
              </button>
              <button
                type="button"
                className={`ciq-toggle-btn ${speakerNotesOpen ? "is-selected" : ""}`}
                onClick={() => setSpeakerNotesOpen((v) => !v)}
              >
                <Note size={15} /> Lời diễn giả
              </button>
            </div>

            <div className="nlm-toolbar-group">
              <button
                type="button"
                className={`ciq-toggle-btn ${narrating ? "is-selected" : ""}`}
                onClick={() => toggleInlineNarration(activeSlide)}
              >
                {narrating ? <StopCircle size={15} weight="fill" /> : <SpeakerHigh size={15} />}
                {narrating ? "Dừng đọc" : "Nghe thuyết minh"}
              </button>
              <button
                type="button"
                className="ciq-toggle-btn"
                onClick={() => window.print()}
                title="In hoặc lưu toàn bộ bộ Slide dưới dạng PDF ngang 16:9"
              >
                <Printer size={15} /> Xuất PDF
              </button>
              <button
                type="button"
                className="mock-primary-btn"
                onClick={() => {
                  stopInlineNarration();
                  setPresenterOpen(true);
                }}
              >
                <Presentation size={15} weight="fill" /> Trình chiếu
              </button>
            </div>
          </div>

          {gridOpen ? (
            <div className="nlm-inline-grid" role="list" aria-label="Danh sách lưới tất cả slide">
              {slides.map((s, i) => {
                const st = nodeStates[s.nodeId]?.status || "UNSEEN";
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={`nlm-inline-grid-card ${i === slideIdx ? "is-current" : ""}`}
                    onClick={() => {
                      stopInlineNarration();
                      setSlideIdx(i);
                      setGridOpen(false);
                      setDigResult(null);
                      setNoteOpen(false);
                    }}
                  >
                    <div className="nlm-film-top">
                      <span className="mono">{String(i + 1).padStart(2, "0")}</span>
                      <span className={`kt-node-dot is-${st.toLowerCase()}`} />
                    </div>
                    <strong>{s.title}</strong>
                    <p>{s.summary}</p>
                    {s.sourceRef && <small>{s.sourceRef}</small>}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className={`nlm-deck-workspace ${filmstripOpen ? "has-filmstrip" : ""}`}>
              {filmstripOpen && (
                <aside className="nlm-filmstrip" aria-label="Thanh chọn nhanh từng slide">
                  {slides.map((s, i) => {
                    const st = nodeStates[s.nodeId]?.status || "UNSEEN";
                    return (
                      <button
                        key={s.id}
                        type="button"
                        className={`nlm-film-item ${i === slideIdx ? "is-current" : ""}`}
                        onClick={() => {
                          stopInlineNarration();
                          setSlideIdx(i);
                          setDigResult(null);
                          setNoteOpen(false);
                        }}
                      >
                        <div className="nlm-film-top">
                          <span className="mono">{String(i + 1).padStart(2, "0")}</span>
                          <span className={`kt-node-dot is-${st.toLowerCase()}`} />
                        </div>
                        <span className="nlm-film-title">{s.title}</span>
                      </button>
                    );
                  })}
                </aside>
              )}

              <div className="edu-slide-stage nlm-stage-host">
                <SlideStageCanvas
                  slide={activeSlide}
                  index={slideIdx}
                  total={slides.length}
                  nodeState={activeSlideState}
                  theme={slideTheme}
                  viewMode={slideViewMode}
                  showMilestonePrompt={true}
                  isFullscreen={false}
                  highlights={activeSlideHighlights}
                  onClickHighlight={(hl) => setInspectHighlight(hl)}
                />
              </div>
            </div>
          )}

          {/* Subtle Highlight-to-Ask-AI Tip Bar */}
          <div className="edu-hl-tip-bar">
            <HighlighterCircle size={15} weight="duotone" />
            <span>
              Mẹo: <strong>Bôi đen</strong> bất kỳ từ, thuật ngữ hoặc đoạn nào trên Slide / Bài kiểm tra để bật thanh <strong>Giải thích AI</strong>, lấy ví dụ hoặc tô sáng lưu sổ tay.
            </span>
          </div>

          {/* Optional Speaker Notes Panel */}
          {speakerNotesOpen && (
            <div className="nlm-inline-notes">
              <div className="nlm-inline-notes-head">
                <strong>Lời thuyết minh diễn giả — Slide {slideIdx + 1}</strong>
                <button
                  type="button"
                  className="ciq-toggle-btn"
                  onClick={() => toggleInlineNarration(activeSlide)}
                >
                  {narrating ? <StopCircle size={14} weight="fill" /> : <SpeakerHigh size={14} />}
                  {narrating ? "Dừng đọc" : "Đọc lời này"}
                </button>
              </div>
              <p>{activeSlide.speakerNotes || activeSlide.summary}</p>
            </div>
          )}

          {/* Slide Navigation & Milestone Progress Dots */}
          <div className="edu-slide-nav-bar">
            <button
              type="button"
              className="ciq-toggle-btn"
              disabled={slideIdx === 0}
              onClick={() => {
                stopInlineNarration();
                setSlideIdx((i) => Math.max(0, i - 1));
                setDigResult(null);
                setNoteOpen(false);
              }}
            >
              <ArrowLeft size={14} /> Slide trước
            </button>

            <div className="edu-slide-dots" role="tablist" aria-label="Các mốc slide">
              {slides.map((s, idx) => {
                const st = nodeStates[s.nodeId]?.status || "UNSEEN";
                return (
                  <button
                    key={s.id}
                    type="button"
                    title={`Slide ${idx + 1}: ${s.title}`}
                    aria-label={`Slide ${idx + 1}: ${s.title}`}
                    className={`edu-slide-dot is-${st.toLowerCase()} ${idx === slideIdx ? "is-current" : ""}`}
                    onClick={() => {
                      stopInlineNarration();
                      setSlideIdx(idx);
                      setDigResult(null);
                      setNoteOpen(false);
                    }}
                  />
                );
              })}
            </div>

            {slideIdx < slides.length - 1 ? (
              <button
                type="button"
                className="mock-primary-btn"
                onClick={() => {
                  stopInlineNarration();
                  setSlideIdx((i) => Math.min(slides.length - 1, i + 1));
                  setDigResult(null);
                  setNoteOpen(false);
                }}
              >
                Slide tiếp <ArrowRight size={14} />
              </button>
            ) : (
              <button
                type="button"
                className="mock-primary-btn"
                onClick={() => {
                  stopInlineNarration();
                  setMode("quiz");
                }}
              >
                Làm bài kiểm tra <ArrowRight size={14} />
              </button>
            )}
          </div>

          {/* Slide Milestone Controls + NotebookLM Dig Deeper */}
          <div className="edu-slide-actions">
            <button
              type="button"
              className="ciq-toggle-btn"
              disabled={busy}
              onClick={() => void saveMilestone(activeSlide, "SLIDE_MASTERED")}
            >
              <CheckCircle size={15} weight="fill" /> Đã nắm vững slide này
            </button>
            <button
              type="button"
              className={`ciq-bookmark-btn ${activeSlideState?.isBookmarked ? "is-saved" : ""}`}
              disabled={busy}
              onClick={() => {
                setNoteDraft(activeSlideState?.userMilestoneNote || "");
                setNoteOpen((v) => !v);
              }}
            >
              <BookmarkSimple size={15} weight={activeSlideState?.isBookmarked ? "fill" : "regular"} />
              {activeSlideState?.isBookmarked ? "Sửa mốc cần ôn" : "Tạo mốc cần ôn"}
            </button>
            <button
              type="button"
              className="ciq-toggle-btn"
              disabled={digLoading}
              onClick={() =>
                void triggerDigDeeper({
                  slideId: activeSlide.id,
                  key: `slide:${activeSlide.id}`,
                })
              }
            >
              <Sparkle size={15} weight="fill" />
              {digLoading && digTargetKey === `slide:${activeSlide.id}`
                ? "Đang phân tích…"
                : "Giải thích sâu thêm"}
            </button>
          </div>

          {noteOpen && (
            <div className="edu-note-drawer">
              <label htmlFor="edu-milestone-note">Ghi chú điểm cần nhớ / điểm còn yếu cho mốc này:</label>
              <div className="edu-note-row">
                <input
                  id="edu-milestone-note"
                  type="text"
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="VD: Hay quên bước hỏi lại TCO trước khi phản hồi giá…"
                  maxLength={350}
                />
                <button
                  type="button"
                  className="mock-primary-btn"
                  disabled={busy}
                  onClick={() => void saveMilestone(activeSlide, "SLIDE_MARK_WEAK", noteDraft)}
                >
                  Lưu mốc vào Cây
                </button>
              </div>
            </div>
          )}

          {digResult && digTargetKey === `slide:${activeSlide.id}` && (
            <div className="edu-dig-box" role="region" aria-live="polite">
              <div className="edu-dig-head">
                <span>
                  <Sparkle size={14} weight="fill" /> Giải thích sâu bám sát Slide: {digResult.citedSlideTitle}
                </span>
              </div>
              <p>{digResult.explanation}</p>
              <div className="edu-dig-example">
                <span>Ví dụ thực tế</span>
                <p>{digResult.realWorldExample}</p>
              </div>
              <p className="edu-dig-takeaway">
                <strong>Ghi nhớ nhanh:</strong> {digResult.keyTakeaway}
              </p>
              <form
                className="edu-note-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!digPrompt.trim()) return;
                  void triggerDigDeeper({
                    slideId: activeSlide.id,
                    key: `slide:${activeSlide.id}`,
                    prompt: digPrompt.trim(),
                  });
                  setDigPrompt("");
                }}
              >
                <input
                  type="text"
                  value={digPrompt}
                  onChange={(e) => setDigPrompt(e.target.value)}
                  placeholder="Hỏi thêm về slide này (VD: Cho ví dụ trong ngành của tôi)…"
                  maxLength={280}
                />
                <button type="submit" className="ciq-toggle-btn" disabled={digLoading}>
                  Hỏi tiếp
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ============================================================
          TAB 2: KNOWLEDGE TREE & WEAK-SPOT MAP
         ============================================================ */}
      {mode === "tree" && (
        <KnowledgeTreeView
          tree={studio.knowledgeTree}
          nodeStates={nodeStates}
          busy={busy}
          onOpenSlide={jumpToSlide}
          onDrillNodes={(ids) => void startWeakDrill(ids)}
        />
      )}

      {/* ============================================================
          TAB 3: QUIZ WITH DETAILED PER-QUESTION EXPLANATIONS & DRILL
         ============================================================ */}
      {mode === "quiz" && (
        <div className="edu-quiz-panel">
          {drill ? (
            <div className="edu-drill-wrap">
              <div className="edu-drill-banner">
                <div>
                  <strong>Bộ câu hỏi ôn tập riêng cho các mốc yếu</strong>
                  <p>Câu hỏi tình huống mới bám sát các slide bạn vừa làm sai hoặc đánh dấu cần ôn.</p>
                </div>
                <button
                  type="button"
                  className="ciq-toggle-btn"
                  onClick={() => {
                    setDrill(null);
                    setDrillResult(null);
                  }}
                >
                  Quay lại bài kiểm tra chính
                </button>
              </div>

              {drillResult && (
                <div className={`edu-result-banner ${drillResult.passed ? "is-pass" : "is-fail"}`}>
                  <div>
                    <strong>
                      Kết quả luyện điểm yếu: {drillResult.quizScore}% ({drillResult.correctCount}/
                      {drillResult.totalCount} câu đúng)
                    </strong>
                    <p>
                      {drillResult.passed
                        ? "Các mốc kiến thức đã được nâng điểm trên Cây kiến thức và giãn lịch ôn tập."
                        : "Xem phần giải thích ngay bên dưới từng câu sai và mở lại slide gốc để nắm chắc bản chất."}
                    </p>
                  </div>
                </div>
              )}

              {drill.questions.map((q, qIdx) => {
                const fb = drillResult?.breakdown[qIdx] || null;
                return (
                  <fieldset key={q.id} className="edu-quiz-question">
                    <legend>
                      Câu {qIdx + 1}: {q.question}
                    </legend>
                    <div className="edu-quiz-options-list">
                      {q.options.map((opt, optIdx) => {
                        const checked = drillAnswers[qIdx] === optIdx;
                        const optCls = fb
                          ? optIdx === fb.correctIndex
                            ? "is-correct"
                            : optIdx === fb.selectedIndex && !fb.isCorrect
                              ? "is-wrong"
                              : ""
                          : "";
                        return (
                          <label key={optIdx} className={`edu-quiz-option ${optCls}`}>
                            <input
                              type="radio"
                              name={`drill-${qIdx}`}
                              disabled={Boolean(drillResult)}
                              checked={checked}
                              onChange={() =>
                                setDrillAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))
                              }
                            />
                            <span>{opt}</span>
                          </label>
                        );
                      })}
                    </div>

                    {fb && (
                      <div className={`edu-explain-box ${fb.isCorrect ? "is-ok" : "is-bad"}`}>
                        <div className="edu-explain-head">
                          {fb.isCorrect ? (
                            <>
                              <CheckCircle size={16} weight="fill" /> Chính xác
                            </>
                          ) : (
                            <>
                              <XCircle size={16} weight="fill" /> Chưa chính xác
                            </>
                          )}
                        </div>
                        {!fb.isCorrect && (
                          <p className="edu-explain-wrong">{fb.selectedRationale}</p>
                        )}
                        <p className="edu-explain-core">{fb.explanation}</p>
                        <div className="edu-explain-actions">
                          <button
                            type="button"
                            className="edu-cite-btn"
                            onClick={() => jumpToSlide(fb.slideId)}
                          >
                            <PresentationChart size={14} /> Xem lại Slide: {fb.slideTitle} →
                          </button>
                        </div>
                      </div>
                    )}
                  </fieldset>
                );
              })}

              {!drillResult ? (
                <button
                  type="button"
                  className="mock-primary-btn"
                  disabled={busy}
                  onClick={() => void submitWeakDrill()}
                >
                  {busy ? "Đang chấm bài…" : "Nộp bài luyện điểm yếu"}
                </button>
              ) : (
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="mock-primary-btn"
                    onClick={() => {
                      setDrill(null);
                      setDrillResult(null);
                      setQuizResult(null);
                      setAnswers({});
                    }}
                  >
                    Làm lại bài kiểm tra nhận Huy hiệu
                  </button>
                  <button type="button" className="ciq-toggle-btn" onClick={() => setMode("tree")}>
                    Xem Cây kiến thức đã cập nhật
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              {quizResult && (
                <div className={`edu-result-banner ${quizResult.passed ? "is-pass" : "is-fail"}`}>
                  <div>
                    <strong>
                      {quizResult.passed
                        ? `Chúc mừng! Bạn đạt ${quizResult.quizScore}% (${quizResult.correctCount}/${quizResult.totalCount} câu đúng)${
                            quizResult.skillAwarded
                              ? ` và nhận Huy hiệu "${quizResult.skillAwarded}"`
                              : ""
                          }`
                        : `Bạn đạt ${quizResult.quizScore}% (${quizResult.correctCount}/${quizResult.totalCount} câu đúng — cần tối thiểu 70% để nhận huy hiệu)`}
                    </strong>
                    <p>
                      {quizResult.passed
                        ? "Toàn bộ mốc kiến thức đã được cập nhật vào Cây kiến thức và lên lịch ôn tập giãn cách."
                        : "Xem giải thích chi tiết từng câu sai ngay bên dưới, mở lại Slide nguồn hoặc luyện bộ câu hỏi mới cho các mốc yếu."}
                    </p>
                  </div>
                  <div className="edu-result-actions">
                    {!quizResult.passed && quizResult.breakdown.some((b) => !b.isCorrect) && (
                      <>
                        <button
                          type="button"
                          className="ciq-toggle-btn"
                          onClick={() => {
                            const firstWrong = quizResult.breakdown.find((b) => !b.isCorrect);
                            if (firstWrong) jumpToSlide(firstWrong.slideId);
                          }}
                        >
                          <PresentationChart size={15} /> Ôn lại Slide bị sai
                        </button>
                        <button
                          type="button"
                          className="mock-primary-btn"
                          disabled={busy}
                          onClick={() => void startWeakDrill(quizResult.weakNodeIds)}
                        >
                          <Lightning size={15} weight="fill" /> Luyện bộ câu hỏi mới cho điểm yếu
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="ciq-toggle-btn"
                      onClick={() => {
                        setQuizResult(null);
                        setAnswers({});
                        setDigResult(null);
                      }}
                    >
                      <ArrowCounterClockwise size={14} /> Làm lại
                    </button>
                  </div>
                </div>
              )}

              {studio.quiz.map((q, qIdx) => {
                const fb = quizResult?.breakdown[qIdx] || null;
                const digKey = `quiz:${qIdx}`;
                return (
                  <fieldset key={q.id || qIdx} className="edu-quiz-question">
                    <legend>
                      Câu {qIdx + 1}: {q.question}
                    </legend>
                    <div className="edu-quiz-options-list">
                      {q.options.map((opt, optIdx) => {
                        const checked = answers[qIdx] === optIdx;
                        const optCls = fb
                          ? optIdx === fb.correctIndex
                            ? "is-correct"
                            : optIdx === fb.selectedIndex && !fb.isCorrect
                              ? "is-wrong"
                              : ""
                          : "";
                        return (
                          <label key={optIdx} className={`edu-quiz-option ${optCls}`}>
                            <input
                              type="radio"
                              name={`main-q-${qIdx}`}
                              disabled={Boolean(quizResult)}
                              checked={checked}
                              onChange={() =>
                                setAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))
                              }
                            />
                            <span>{opt}</span>
                          </label>
                        );
                      })}
                    </div>

                    {fb && (
                      <div className={`edu-explain-box ${fb.isCorrect ? "is-ok" : "is-bad"}`}>
                        <div className="edu-explain-head">
                          {fb.isCorrect ? (
                            <>
                              <CheckCircle size={16} weight="fill" /> Chính xác
                            </>
                          ) : (
                            <>
                              <XCircle size={16} weight="fill" /> Chưa chính xác
                            </>
                          )}
                        </div>
                        {!fb.isCorrect && (
                          <p className="edu-explain-wrong">{fb.selectedRationale}</p>
                        )}
                        <p className="edu-explain-core">{fb.explanation}</p>
                        <div className="edu-explain-actions">
                          <button
                            type="button"
                            className="edu-cite-btn"
                            onClick={() => jumpToSlide(fb.slideId)}
                          >
                            <PresentationChart size={14} /> Xem lại Slide: {fb.slideTitle} →
                          </button>
                          <button
                            type="button"
                            className="ciq-toggle-btn"
                            disabled={digLoading}
                            onClick={() =>
                              void triggerDigDeeper({
                                slideId: fb.slideId,
                                questionIndex: qIdx,
                                key: digKey,
                              })
                            }
                          >
                            <Sparkle size={14} weight="fill" />
                            {digLoading && digTargetKey === digKey
                              ? "Đang giải thích…"
                              : "Giải thích dễ hiểu hơn"}
                          </button>
                        </div>

                        {digResult && digTargetKey === digKey && (
                          <div className="edu-dig-inline">
                            <p>{digResult.explanation}</p>
                            <p className="edu-dig-takeaway">
                              <strong>Ví dụ thực tế:</strong> {digResult.realWorldExample}
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </fieldset>
                );
              })}

              {!quizResult && studio.quiz.length > 0 && (
                <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="mock-primary-btn"
                    disabled={busy}
                    onClick={() => void submitMainQuiz()}
                  >
                    {busy
                      ? "Đang chấm điểm…"
                      : studio.isCustomDeck
                        ? "Nộp bài & Xem giải thích"
                        : "Nộp bài & Nhận Huy hiệu"}
                  </button>
                  <button
                    type="button"
                    className="ciq-toggle-btn"
                    onClick={() => setMode("slides")}
                  >
                    Xem lại Slide trước khi nộp
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ============================================================
          TAB 4: ACTIVE RECALL FLASHCARDS LINKED TO KNOWLEDGE TREE
         ============================================================ */}
      {mode === "flashcards" && activeCardSlide && (
        <div className="edu-flashcard-wrap">
          <div className="edu-fc-top">
            <span className="mono">
              Thẻ {cardIdx + 1} / {slides.length}
            </span>
            <span>Mốc: {activeCardSlide.title}</span>
          </div>

          <button
            type="button"
            className={`edu-flashcard ${cardFlipped ? "is-flipped" : ""}`}
            onClick={() => setCardFlipped((v) => !v)}
          >
            <span className="edu-fc-side-tag">
              {cardFlipped ? "Đáp án cốt lõi" : "Câu hỏi gợi nhớ — Bấm để lật"}
            </span>
            <p className="edu-fc-text">
              {cardFlipped ? activeCardSlide.flashcard.back : activeCardSlide.flashcard.front}
            </p>
          </button>

          <div className="edu-fc-actions">
            <button
              type="button"
              className="ciq-toggle-btn"
              disabled={busy}
              onClick={async () => {
                await saveMilestone(activeCardSlide, "FLASHCARD_FORGOT");
                setCardFlipped(false);
                setCardIdx((i) => (i + 1) % slides.length);
              }}
            >
              <WarningCircle size={15} weight="fill" /> Còn quên — Đánh dấu yếu
            </button>
            <button
              type="button"
              className="mock-primary-btn"
              disabled={busy}
              onClick={async () => {
                await saveMilestone(activeCardSlide, "FLASHCARD_KNOWN");
                setCardFlipped(false);
                setCardIdx((i) => (i + 1) % slides.length);
              }}
            >
              <CheckCircle size={15} weight="fill" /> Đã nhớ chắc
            </button>
            <button
              type="button"
              className="ciq-toggle-btn"
              onClick={() => jumpToSlide(activeCardSlide.id)}
            >
              Xem Slide gốc →
            </button>
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 5: SAVED HIGHLIGHTS & AI EXPLANATIONS NOTEBOOK
         ============================================================ */}
      {mode === "highlights" && (
        <EduHighlightsNotebook
          courseId={studio.courseId}
          highlights={courseHighlights}
          slides={slides.map((s) => ({ id: s.id, order: s.order, title: s.title }))}
          onJumpToSlide={jumpToSlide}
          onInspectHighlight={(hl) => setInspectHighlight(hl)}
          onHighlightsChanged={(next) =>
            setStudio((prev) => (prev ? { ...prev, highlights: next } : prev))
          }
        />
      )}

      {/* Fullscreen NotebookLM Presentation Overlay */}
      {presenterOpen && slides.length > 0 && (
        <SlidePresenterModal
          deckTitle={studio.title}
          slides={slides}
          initialIndex={slideIdx}
          initialTheme={slideTheme === "light" ? "dark" : slideTheme}
          nodeStates={nodeStates}
          busy={busy}
          onIndexChange={(nextIdx) => setSlideIdx(nextIdx)}
          onMarkMilestone={(sl, action) => void saveMilestone(sl, action)}
          onClose={() => setPresenterOpen(false)}
        />
      )}

      {/* Printable 16:9 Landscape Slide Deck (hidden on screen, shown only via @media print) */}
      <div className="nlm-print-deck" aria-hidden="true">
        {slides.map((sl, i) => (
          <div key={`print-${sl.id}`} className="nlm-print-page">
            <SlideStageCanvas
              slide={sl}
              index={i}
              total={slides.length}
              theme="light"
              showMilestonePrompt={false}
              isFullscreen={false}
            />
          </div>
        ))}
      </div>
      </section>

      {/* Side-by-Side Live Streaming AI Tutor & Highlight Floating Toolbar */}
      <EduHighlightAssistant
        courseId={studio.courseId}
        activeSlideId={activeSlide?.id || null}
        activeSlideTitle={activeSlide?.title || ""}
        activeSlideOrder={activeSlide?.order || slideIdx + 1}
        totalSlides={slides.length}
        activeNodeId={activeSlide?.nodeId || null}
        containerRef={studioSectionRef}
        highlights={courseHighlights}
        activeInspectHighlight={inspectHighlight}
        panelOpen={tutorPanelOpen}
        onOpenPanel={openTutorPanel}
        onClosePanel={closeTutorPanel}
        onClearInspectHighlight={() => setInspectHighlight(null)}
        onHighlightsChanged={(next, updatedNodeStates) => {
          setStudio((prev) =>
            prev
              ? {
                  ...prev,
                  highlights: next,
                  ...(updatedNodeStates ? { nodeStates: updatedNodeStates } : {}),
                }
              : prev,
          );
          if (updatedNodeStates) onProgressUpdated?.(false);
        }}
      />
    </div>
  );
}
