"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BookmarkSimple,
  BookOpen,
  CaretDown,
  CaretUp,
  ChatsCircle,
  CheckCircle,
  GitBranch,
  GraduationCap,
  Lightning,
  PlayCircle,
  Plus,
  PresentationChart,
  RocketLaunch,
  Sparkle,
  Trash,
  Trophy,
} from "@phosphor-icons/react";
import { accountRequest } from "../lib/account";
import { formatDotNumber } from "../lib/format";
import { EduStudioPlayer } from "./edu-studio-player";
import { MockInterviewStudio } from "./mock-interview-studio";
import { OnboardingCoachWidget } from "./onboarding-coach-widget";
import { StudyDeckCreator } from "./study-deck-creator";

type NodeSummary = {
  weakCount: number;
  reviewingCount: number;
  masteredCount: number;
  dueCount: number;
};

type CourseModule = { id: string; title: string; content: string };
type QuizItem = { question: string; options: string[]; answerIndex: number };
type Course = {
  id: string;
  title: string;
  category?: string;
  skillName: string;
  durationMinutes: number;
  level: string;
  summary?: string;
  modules: CourseModule[];
  quiz: QuizItem[];
  userProgress?: {
    status: string;
    quizScore?: number;
    badgeAwarded?: boolean;
  } | null;
  nodeSummary?: NodeSummary;
};

type CustomStudyDeck = {
  id: string;
  title: string;
  skillName: string;
  summary?: string;
  slideCount: number;
  quizCount: number;
  createdAt?: string;
  nodeSummary?: NodeSummary;
};

type ReviewQueueItem = {
  courseId: string;
  courseTitle: string;
  skillName: string;
  isCustomDeck: boolean;
  nodeId: string;
  slideId: string;
  slideTitle: string;
  status: string;
  masteryScore: number;
  wrongCount: number;
  userMilestoneNote: string | null;
  nextReviewAt: string | null;
};

type OnboardingItem = {
  id: string;
  companyName: string;
  jobTitle: string;
  status: string;
  progress: number;
  startDate: string;
  checklist: { id: string; label: string; done: boolean }[];
  milestones306090: {
    phase: string;
    title: string;
    goal: string;
    completed: boolean;
  }[];
};

type Insights = {
  readiness: number;
  completeness: number;
  skillCoverage: number;
  missingSkills: { skill: string; demand: number }[];
  tips: string[];
};

type CatalogIndustry = {
  code: string;
  label: string;
  shortLabel: string;
  roleGroups: string;
  questionCount: number;
  courseCount: number;
};

type CatalogLevel = {
  code: string;
  label: string;
  shortLabel: string;
  yearsHint: string;
  focus: string;
  questionCount: number;
};

type CatalogType = {
  code: string;
  label: string;
  questionCount: number;
};

type InterviewCatalog = {
  totalQuestions: number;
  industries: CatalogIndustry[];
  levels: CatalogLevel[];
  questionTypes: CatalogType[];
};

type InterviewQuestion = {
  id: string;
  industry: string;
  roleGroup: string;
  level: string;
  questionType: string;
  questionText: string;
  intent: string;
  answerFramework: string;
  rubric: { below?: string; meets?: string; exceeds?: string };
  commonPitfalls: string[];
  linkedSkillName: string;
  linkedCourse: {
    id: string;
    title: string;
    durationMinutes: number;
    skillName: string;
  } | null;
};

const SAVED_STORAGE_KEY = "hmb_saved_interview_questions_v1";

const INDUSTRY_SHORT: Record<string, string> = {
  SALES_RETAIL: "Kinh doanh",
  FINANCE_BANKING: "Tài chính & Kế toán",
  MARKETING_MEDIA: "Marketing",
  HR_OPERATIONS: "Nhân sự",
  HEALTHCARE_PHARMA: "Y tế & Dược",
  EDUCATION_TRAINING: "Giáo dục",
  LEGAL_LOGISTICS: "Pháp chế & XNK",
  TECH_PRODUCT: "Công nghệ & Sản phẩm",
  SKILL_GAP: "Công nghệ & Sản phẩm",
  CAREER_PREP: "Công nghệ & Sản phẩm",
};

const LEVEL_SHORT: Record<string, string> = {
  FRESHER: "Thực tập / Mới ra trường",
  JUNIOR: "Junior",
  MID: "Mid-Level",
  SENIOR: "Senior",
  MANAGER: "Quản lý",
};

const TYPE_SHORT: Record<string, string> = {
  DOMAIN: "Chuyên môn",
  BEHAVIORAL: "Hành vi (STAR)",
  CASE: "Giải tình huống",
  ROLEPLAY: "Đóng vai thực tế",
  CULTURE: "Phù hợp văn hóa",
};

export function CareerGrowthHub() {
  const [tab, setTab] = useState<"interview" | "edu" | "onboarding">("interview");
  const [interviewMode, setInterviewMode] = useState<"mock" | "bank">("mock");
  const [urlJobId, setUrlJobId] = useState<string | undefined>(undefined);
  const [urlCompanyId, setUrlCompanyId] = useState<string | undefined>(undefined);
  const [pendingReturnMock, setPendingReturnMock] = useState<{
    sessionId: string;
    turnId: string;
    badgeAwarded?: boolean;
  } | null>(null);
  const [resumeMockTarget, setResumeMockTarget] = useState<{
    sessionId: string;
    turnId: string;
    badgeAwarded?: boolean;
  } | null>(null);
  const [publicCourses, setPublicCourses] = useState<Course[]>([]);
  const [internalCourses, setInternalCourses] = useState<Course[]>([]);
  const [customDecks, setCustomDecks] = useState<CustomStudyDeck[]>([]);
  const [reviewQueue, setReviewQueue] = useState<{
    dueCount: number;
    weakCount: number;
    items: ReviewQueueItem[];
  }>({ dueCount: 0, weakCount: 0, items: [] });
  const [onboardings, setOnboardings] = useState<OnboardingItem[]>([]);
  const [insights, setInsights] = useState<Insights | null>(null);
  const [activeCourseId, setActiveCourseId] = useState<string | null>(null);
  const [activeInitialSlideId, setActiveInitialSlideId] = useState<string | null>(null);
  const [activeInitialTab, setActiveInitialTab] = useState<"slides" | "tree" | "quiz" | "flashcards">("slides");
  const [eduCategory, setEduCategory] = useState<string>("ALL");

  // NotebookLM custom study deck drawer state
  const [deckCreatorOpen, setDeckCreatorOpen] = useState(false);

  // Interview Bank state (Chặng P2)
  const [catalog, setCatalog] = useState<InterviewCatalog | null>(null);
  const [industry, setIndustry] = useState<string>("");
  const [level, setLevel] = useState<string>("");
  const [questionType, setQuestionType] = useState<string>("");
  const [searchQ, setSearchQ] = useState<string>("");
  const [page, setPage] = useState<number>(1);
  const [questions, setQuestions] = useState<InterviewQuestion[]>([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [savedOnly, setSavedOnly] = useState<boolean>(false);
  const [loadingQs, setLoadingQs] = useState<boolean>(false);
  const questionQueryCacheRef = useRef<
    Map<
      string,
      {
        items: InterviewQuestion[];
        pagination: { page: number; total: number; totalPages: number };
        ts: number;
      }
    >
  >(new Map());

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [isCompanyOwner, setIsCompanyOwner] = useState(false);

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const qMode = sp.get("mode");
      const qJob = sp.get("jobId") || undefined;
      const qComp = sp.get("companyId") || undefined;
      const qTab = sp.get("tab");
      const qCourseId = sp.get("courseId");
      if (qJob) setUrlJobId(qJob);
      if (qComp) setUrlCompanyId(qComp);
      if (qMode === "bank") setInterviewMode("bank");
      else if (qMode === "mock" || qJob || qComp) {
        setTab("interview");
        setInterviewMode("mock");
      }
      if (qTab === "edu" || qTab === "onboarding") setTab(qTab);
      if (qCourseId) {
        setTab("edu");
        setActiveCourseId(qCourseId);
      }

      const raw = window.localStorage.getItem(SAVED_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedIds(parsed.filter((x) => typeof x === "string"));
      }
    } catch {
      // Ignore storage/URL access errors
    }
  }, []);

  const loadBase = useCallback(async () => {
    const [eduRes, reviewRes, insightRes, catRes, meRes] = await Promise.all([
      accountRequest("career-edu/courses"),
      accountRequest("career-edu/review-queue").catch(() => null),
      accountRequest("users/me/insights").catch(() => null),
      fetch("/api/v1/interview/catalog", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch("/api/v1/auth/me", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);
    setIsCompanyOwner(
      Array.isArray(meRes?.companies) &&
        meRes.companies.some((c: { role?: string }) => c?.role === "OWNER"),
    );
    setPublicCourses(Array.isArray(eduRes?.publicCourses) ? eduRes.publicCourses : []);
    setInternalCourses(Array.isArray(eduRes?.internalCourses) ? eduRes.internalCourses : []);
    setCustomDecks(Array.isArray(eduRes?.customDecks) ? eduRes.customDecks : []);
    setOnboardings(Array.isArray(eduRes?.onboardings) ? eduRes.onboardings : []);
    if (reviewRes && Array.isArray(reviewRes.items)) {
      setReviewQueue({
        dueCount: Number(reviewRes.dueCount || 0),
        weakCount: Number(reviewRes.weakCount || 0),
        items: reviewRes.items,
      });
    }
    if (insightRes) setInsights(insightRes);
    if (catRes) setCatalog(catRes);
  }, []);

  useEffect(() => {
    void loadBase().catch((e) =>
      setError(e instanceof Error ? e.message : "Không tải được dữ liệu đào tạo."),
    );
  }, [loadBase]);

  const loadQuestions = useCallback(async () => {
    const params = new URLSearchParams();
    if (industry) params.set("industry", industry);
    if (level) params.set("level", level);
    if (questionType) params.set("questionType", questionType);
    if (searchQ.trim()) params.set("q", searchQ.trim());
    params.set("page", String(savedOnly ? 1 : page));
    params.set("limit", String(savedOnly ? 50 : 12));

    const cacheKey = params.toString();
    const cached = questionQueryCacheRef.current.get(cacheKey);
    if (cached && Date.now() - cached.ts < 90_000) {
      setQuestions(cached.items);
      setPagination(cached.pagination);
      if (cached.items.length > 0) {
        setExpandedIds((prev) =>
          Object.keys(prev).length ? prev : { [cached.items[0].id]: true },
        );
      }
      setLoadingQs(false);
      return;
    }

    setLoadingQs(true);
    try {
      const res = await fetch(`/api/v1/interview/questions?${cacheKey}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Không tải được bộ câu hỏi phỏng vấn.");
      const data = await res.json();
      const items: InterviewQuestion[] = Array.isArray(data?.items) ? data.items : [];
      const nextPagination = {
        page: Number(data?.pagination?.page || 1),
        total: Number(data?.pagination?.total || items.length),
        totalPages: Number(data?.pagination?.totalPages || 1),
      };
      if (questionQueryCacheRef.current.size > 60) {
        questionQueryCacheRef.current.clear();
      }
      questionQueryCacheRef.current.set(cacheKey, {
        items,
        pagination: nextPagination,
        ts: Date.now(),
      });
      setQuestions(items);
      setPagination(nextPagination);
      if (items.length > 0) {
        setExpandedIds((prev) =>
          Object.keys(prev).length ? prev : { [items[0].id]: true },
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được danh sách câu hỏi.");
    } finally {
      setLoadingQs(false);
    }
  }, [industry, level, questionType, searchQ, page, savedOnly]);

  useEffect(() => {
    const delay = searchQ.trim() ? 140 : 0;
    const timer = window.setTimeout(() => {
      void loadQuestions();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [loadQuestions, searchQ]);

  function toggleSaved(id: string) {
    setSavedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        window.localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }

  function openEduStudio(
    courseId: string,
    opts?: { slideId?: string | null; tab?: "slides" | "tree" | "quiz" | "flashcards" },
  ) {
    setActiveInitialSlideId(opts?.slideId || null);
    setActiveInitialTab(opts?.tab || "slides");
    setActiveCourseId(courseId);
    setError("");
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function jumpToEduCourse(courseId: string, returnSessionId?: string, returnTurnId?: string) {
    if (returnSessionId && returnTurnId) {
      setPendingReturnMock({ sessionId: returnSessionId, turnId: returnTurnId });
    }
    setTab("edu");
    openEduStudio(courseId, { tab: "slides" });
  }

  function returnToMockAfterEdu(badgeAwarded = false) {
    if (!pendingReturnMock) return;
    setResumeMockTarget({ ...pendingReturnMock, badgeAwarded });
    setPendingReturnMock(null);
    setActiveCourseId(null);
    setTab("interview");
    setInterviewMode("mock");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleDeleteStudyDeck(deckId: string) {
    setBusy(true);
    setError("");
    try {
      await accountRequest(`career-edu/study-decks/${deckId}`, "DELETE");
      await loadBase();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xóa bộ ôn tập.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleOnboardingCheck(
    ob: OnboardingItem,
    checkId?: string,
    milestonePhase?: string,
  ) {
    setBusy(true);
    try {
      const nextChecklist = ob.checklist.map((item) =>
        item.id === checkId ? { ...item, done: !item.done } : item,
      );
      const nextMilestones = ob.milestones306090.map((m) =>
        m.phase === milestonePhase ? { ...m, completed: !m.completed } : m,
      );
      await accountRequest(`workspace/onboardings/${ob.id}`, "PATCH", {
        checklist: nextChecklist,
        milestones306090: nextMilestones,
      });
      await loadBase();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể cập nhật lộ trình.");
    } finally {
      setBusy(false);
    }
  }

  const displayedQuestions = useMemo(() => {
    if (!savedOnly) return questions;
    return questions.filter((q) => savedIds.includes(q.id));
  }, [questions, savedOnly, savedIds]);

  const activeLevelObj = useMemo(
    () => catalog?.levels.find((l) => l.code === level) || null,
    [catalog, level],
  );

  const allCourses = useMemo(
    () => [...internalCourses, ...publicCourses],
    [internalCourses, publicCourses],
  );

  const filteredCourses = useMemo(() => {
    if (eduCategory === "ALL") return allCourses;
    if (eduCategory === "TECH_PRODUCT") {
      return allCourses.filter((c) =>
        ["TECH_PRODUCT", "SKILL_GAP", "CAREER_PREP"].includes(String(c.category || "")),
      );
    }
    return allCourses.filter((c) => c.category === eduCategory);
  }, [allCourses, eduCategory]);

  return (
    <div
      className={`portal-container ${tab === "edu" && activeCourseId ? "is-edu-studio-wide" : ""}`}
    >
      <nav className="portal-breadcrumb" aria-label="Đường dẫn">
        <Link href="/">Trang chủ</Link>
        <span>/</span>
        <span>Phát triển & Phỏng vấn</span>
      </nav>
      <header className="portal-header">
        <div className="portal-title-row">
          <div>
            <p className="eyebrow">PHỎNG VẤN &amp; KỸ NĂNG</p>
            <h1 className="portal-title">Luyện phỏng vấn &amp; Bồi dưỡng kỹ năng</h1>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Link className="btn btn-primary" href="/ai-coach">
              <Sparkle size={16} weight="fill" /> Mở khu Luyện AI nhanh
            </Link>
            <Link className="btn btn-outline" href="/goals">
              Mục tiêu sự nghiệp
            </Link>
            {!isCompanyOwner && (
              <Link className="btn btn-outline" href="/cv-builder">
                Đưa kỹ năng vào CV
              </Link>
            )}
          </div>
        </div>
      </header>

      {notice && (
        <p role="status" className="admin-alert admin-alert-ok">
          <Trophy size={18} weight="fill" /> {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}

      {insights && (
        <section aria-label="Tổng quan tiến độ" className="st-kpi-grid-4" style={{ marginBottom: 20 }}>
          <div className="st-kpi-card">
            <div className="st-kpi-head">
              <span>Chỉ số sẵn sàng ứng tuyển</span>
              <span className="st-kpi-icon emerald">
                <Lightning size={17} weight="fill" />
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="st-kpi-val-row">
                <span className="st-kpi-val">{insights.readiness}%</span>
                <span className="st-kpi-sub" style={{ color: "var(--st-emerald)" }}>Mục tiêu 75%</span>
              </div>
              <div style={{ width: "100%", height: 7, borderRadius: 9999, background: "var(--st-muted)", overflow: "hidden" }}>
                <div
                  style={{
                    height: "100%",
                    width: `${Math.min(100, Math.max(0, insights.readiness))}%`,
                    borderRadius: 9999,
                    background: "var(--st-emerald)",
                  }}
                />
              </div>
            </div>
          </div>

          <div className="st-kpi-card">
            <div className="st-kpi-head">
              <span>Ngân hàng câu hỏi chuẩn hóa</span>
              <span className="st-kpi-icon sky">
                <ChatsCircle size={17} weight="fill" />
              </span>
            </div>
            <div className="st-kpi-val-row">
              <span className="st-kpi-val">{formatDotNumber(catalog?.totalQuestions || 120)}</span>
              <span className="st-kpi-sub">8 ngành · 5 cấp bậc</span>
            </div>
          </div>

          <div className="st-kpi-card">
            <div className="st-kpi-head">
              <span>Khóa kỹ năng đa ngành</span>
              <span className="st-kpi-icon amber">
                <GraduationCap size={17} weight="fill" />
              </span>
            </div>
            <div className="st-kpi-val-row">
              <span className="st-kpi-val">{formatDotNumber(allCourses.length)}</span>
              <span className="st-kpi-sub">Bài học 5 phút thực chiến</span>
            </div>
          </div>

          <div className="st-kpi-card">
            <div className="st-kpi-head">
              <span>Lộ trình hội nhập</span>
              <span className="st-kpi-icon muted">
                <RocketLaunch size={17} weight="fill" />
              </span>
            </div>
            <div className="st-kpi-val-row">
              <span className="st-kpi-val">{formatDotNumber(onboardings.length)}</span>
              <span className="st-kpi-sub">Kế hoạch 30–60–90 ngày</span>
            </div>
          </div>
        </section>
      )}

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          marginBottom: 18,
        }}
      >
        <div role="tablist" aria-label="Khu vực phát triển" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "interview"}
            className={tab === "interview" ? "st-btn st-btn-primary st-tabular" : "st-btn st-btn-secondary st-tabular"}
            onClick={() => setTab("interview")}
          >
            <ChatsCircle size={17} /> Luyện phỏng vấn ({formatDotNumber(catalog?.totalQuestions || 120)})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "edu"}
            className={tab === "edu" ? "st-btn st-btn-primary st-tabular" : "st-btn st-btn-secondary st-tabular"}
            onClick={() => setTab("edu")}
          >
            <GraduationCap size={17} /> Học &amp; Kỹ năng ({formatDotNumber(allCourses.length)})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "onboarding"}
            className={tab === "onboarding" ? "st-btn st-btn-primary st-tabular" : "st-btn st-btn-secondary st-tabular"}
            onClick={() => setTab("onboarding")}
          >
            <RocketLaunch size={17} /> Hội nhập 30–60–90 ngày ({formatDotNumber(onboardings.length)})
          </button>
        </div>

        {tab === "interview" && (
          <div
            role="tablist"
            aria-label="Chế độ luyện phỏng vấn"
            style={{
              display: "inline-flex",
              alignItems: "center",
              padding: 4,
              borderRadius: 9999,
              background: "var(--st-card)",
              border: "1px solid var(--st-line)",
              boxShadow: "var(--st-shadow-sm)",
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={interviewMode === "mock"}
              onClick={() => setInterviewMode("mock")}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "6px 14px",
                borderRadius: 9999,
                border: 0,
                cursor: "pointer",
                fontSize: 12,
                fontWeight: 700,
                background: interviewMode === "mock" ? "var(--st-emerald-soft)" : "transparent",
                color: interviewMode === "mock" ? "var(--st-emerald)" : "var(--st-ink-2)",
              }}
            >
              <PlayCircle size={15} weight="fill" /> Phỏng vấn thử cá nhân hóa
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={interviewMode === "bank"}
              onClick={() => setInterviewMode("bank")}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "6px 14px",
                borderRadius: 9999,
                border: 0,
                cursor: "pointer",
                fontSize: 12,
                fontWeight: 700,
                background: interviewMode === "bank" ? "var(--st-emerald-soft)" : "transparent",
                color: interviewMode === "bank" ? "var(--st-emerald)" : "var(--st-ink-2)",
              }}
            >
              <BookOpen size={15} /> Ngân hàng {formatDotNumber(catalog?.totalQuestions || 120)} câu hỏi mẫu
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: LUYỆN PHỎNG VẤN ĐA NGÀNH × 5 CẤP BẬC */}
      {tab === "interview" && (
        <div>

          {interviewMode === "mock" && (
            <MockInterviewStudio
              industries={catalog?.industries || []}
              levels={catalog?.levels || []}
              initialJobId={urlJobId}
              initialCompanyId={urlCompanyId}
              resumeTarget={resumeMockTarget}
              onClearResumeTarget={() => setResumeMockTarget(null)}
              onJumpToEduCourse={(courseId, sessionId, turnId) =>
                jumpToEduCourse(courseId, sessionId, turnId)
              }
            />
          )}

          {interviewMode === "bank" && (
            <div>
          <section className="ciq-filter-box" aria-label="Bộ lọc câu hỏi phỏng vấn">
            <div className="ciq-filter-head">
              <strong>Chọn nhóm ngành nghề</strong>
              <span>
                8 ngành · 5 cấp bậc · Kèm khung trả lời, thang đánh giá & khóa học liên kết
              </span>
            </div>
            <div className="ciq-pill-row">
              <button
                type="button"
                className={`ciq-pill ${industry === "" ? "is-active" : ""}`}
                onClick={() => {
                  setIndustry("");
                  setPage(1);
                }}
              >
                Tất cả ({catalog?.totalQuestions || 120})
              </button>
              {(catalog?.industries || []).map((ind) => (
                <button
                  key={ind.code}
                  type="button"
                  className={`ciq-pill ${industry === ind.code ? "is-active" : ""}`}
                  onClick={() => {
                    setIndustry(ind.code);
                    setPage(1);
                  }}
                >
                  {ind.shortLabel} ({ind.questionCount})
                </button>
              ))}
            </div>

            <div className="ciq-filter-head" style={{ marginTop: 2 }}>
              <strong>Chọn cấp bậc mục tiêu</strong>
              <span>Mỗi cấp bậc có thang đánh giá độ sâu khác nhau</span>
            </div>
            <div className="ciq-pill-row">
              <button
                type="button"
                className={`ciq-pill ${level === "" ? "is-active" : ""}`}
                onClick={() => {
                  setLevel("");
                  setPage(1);
                }}
              >
                Tất cả cấp bậc
              </button>
              {(catalog?.levels || []).map((lvl) => (
                <button
                  key={lvl.code}
                  type="button"
                  className={`ciq-pill ${level === lvl.code ? "is-active" : ""}`}
                  onClick={() => {
                    setLevel(lvl.code);
                    setPage(1);
                  }}
                >
                  {lvl.shortLabel} · {lvl.yearsHint}
                </button>
              ))}
            </div>

            {activeLevelObj && (
              <div className="ciq-level-hint">
                <strong>Trọng tâm đánh giá cấp {activeLevelObj.label}:</strong>{" "}
                {activeLevelObj.focus}
              </div>
            )}

            <div className="ciq-search-row">
              <input
                className="ciq-search-input"
                value={searchQ}
                onChange={(e) => {
                  setSearchQ(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm theo từ khóa, tình huống hoặc kỹ năng (VD: ROAS, VAS, từ chối giá, GPP, Incoterms)…"
              />
              <select
                aria-label="Lọc theo dạng câu hỏi"
                className="ciq-select"
                value={questionType}
                onChange={(e) => {
                  setQuestionType(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Tất cả dạng câu hỏi</option>
                {(catalog?.questionTypes || []).map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.label} ({t.questionCount})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={`ciq-pill ${savedOnly ? "is-active" : ""}`}
                onClick={() => setSavedOnly((v) => !v)}
              >
                <BookmarkSimple size={14} weight={savedOnly ? "fill" : "regular"} /> Đã lưu (
                {savedIds.length})
              </button>
            </div>
          </section>

          {loadingQs && displayedQuestions.length === 0 ? (
            <div className="panel" style={{ padding: 24, textAlign: "center", color: "var(--muted)" }}>
              Đang tải ngân hàng câu hỏi phỏng vấn…
            </div>
          ) : displayedQuestions.length === 0 ? (
            <div className="tf-empty">
              <h3>Chưa tìm thấy câu hỏi phù hợp</h3>
              <p>
                {savedOnly
                  ? "Bạn chưa lưu câu hỏi nào khớp bộ lọc hiện tại. Hãy bấm nút Lưu ở từng câu hỏi để ôn tập nhanh."
                  : "Hãy thử nới lỏng từ khóa tìm kiếm hoặc chọn cấp bậc/ngành nghề khác."}
              </p>
            </div>
          ) : (
            <>
              <div className="ciq-list">
                {displayedQuestions.map((q) => {
                  const isOpen = Boolean(expandedIds[q.id]);
                  const isSaved = savedIds.includes(q.id);
                  return (
                    <article key={q.id} className="ciq-card">
                      <div className="ciq-card-top">
                        <div className="ciq-badges">
                          <span className="ciq-badge is-industry">
                            {INDUSTRY_SHORT[q.industry] || q.industry}
                          </span>
                          <span className="ciq-badge is-level">
                            {LEVEL_SHORT[q.level] || q.level}
                          </span>
                          <span className="ciq-badge is-type">
                            {TYPE_SHORT[q.questionType] || q.questionType}
                          </span>
                          <span className="ciq-role-text">{q.roleGroup}</span>
                        </div>
                        <button
                          type="button"
                          className={`ciq-bookmark-btn ${isSaved ? "is-saved" : ""}`}
                          onClick={() => toggleSaved(q.id)}
                          aria-pressed={isSaved}
                        >
                          <BookmarkSimple
                            size={14}
                            weight={isSaved ? "fill" : "regular"}
                          />
                          {isSaved ? "Đã lưu" : "Lưu ôn tập"}
                        </button>
                      </div>

                      <h3 className="ciq-question">{q.questionText}</h3>

                      <div className="ciq-card-foot">
                        <button
                          type="button"
                          className="ciq-toggle-btn"
                          aria-expanded={isOpen}
                          onClick={() =>
                            setExpandedIds((prev) => ({ ...prev, [q.id]: !isOpen }))
                          }
                        >
                          {isOpen ? <CaretUp size={14} /> : <CaretDown size={14} />}
                          {isOpen ? "Thu gọn hướng dẫn" : "Xem khung trả lời & thang chấm"}
                        </button>

                        {q.linkedCourse && (
                          <button
                            type="button"
                            className="ciq-edu-jump-btn"
                            onClick={() => jumpToEduCourse(q.linkedCourse!.id)}
                          >
                            <BookOpen size={14} /> Học nhanh: {q.linkedCourse.skillName} (
                            {q.linkedCourse.durationMinutes} phút) →
                          </button>
                        )}
                      </div>

                      {isOpen && (
                        <div className="ciq-details">
                          <div className="ciq-detail-grid">
                            <div className="ciq-info-block">
                              <strong>Người phỏng vấn đang kiểm tra gì?</strong>
                              <p>{q.intent}</p>
                            </div>
                            <div className="ciq-info-block">
                              <strong>Gợi ý khung trả lời</strong>
                              <p>{q.answerFramework}</p>
                            </div>
                          </div>

                          <div>
                            <strong
                              style={{
                                display: "block",
                                fontSize: 12.5,
                                color: "var(--muted)",
                                marginBottom: 6,
                              }}
                            >
                              Thang đánh giá 3 mức cho cấp bậc {LEVEL_SHORT[q.level] || q.level}:
                            </strong>
                            <div className="ciq-rubric-grid">
                              <div className="ciq-rubric-cell is-below">
                                <strong>Chưa đạt (0–59)</strong>
                                <p>{q.rubric?.below || "Thiếu trọng tâm hoặc trả lời chung chung."}</p>
                              </div>
                              <div className="ciq-rubric-cell is-meets">
                                <strong>Đạt chuẩn (60–82)</strong>
                                <p>{q.rubric?.meets || "Trả lời rõ cấu trúc, đúng yêu cầu công việc."}</p>
                              </div>
                              <div className="ciq-rubric-cell is-exceeds">
                                <strong>Xuất sắc (83–100)</strong>
                                <p>{q.rubric?.exceeds || "Phân tích sắc bén, có số liệu và tư duy hệ thống."}</p>
                              </div>
                            </div>
                          </div>

                          {Array.isArray(q.commonPitfalls) && q.commonPitfalls.length > 0 && (
                            <div className="ciq-pitfalls">
                              <strong>Lỗi hay gặp khiến dễ mất điểm:</strong>
                              <ul>
                                {q.commonPitfalls.map((pit, idx) => (
                                  <li key={idx}>{pit}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>

              {!savedOnly && pagination.totalPages > 1 && (
                <div className="ciq-pagination">
                  <span>
                    Hiển thị trang <strong>{pagination.page}</strong> / {pagination.totalPages} (
                    {formatDotNumber(pagination.total)} câu hỏi phù hợp)
                  </span>
                  <div className="ciq-pagination-actions">
                    <button
                      type="button"
                      className="ciq-page-btn"
                      disabled={page <= 1}
                      onClick={() => {
                        setPage((p) => Math.max(1, p - 1));
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      ← Trang trước
                    </button>
                    <button
                      type="button"
                      className="ciq-page-btn"
                      disabled={page >= pagination.totalPages}
                      onClick={() => {
                        setPage((p) => Math.min(pagination.totalPages, p + 1));
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      Trang sau →
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: HỌC & KỸ NĂNG (EDU ĐA NGÀNH) */}
      {tab === "edu" && (
        <div className="edu-layout">
          {pendingReturnMock && (
            <div className="mock-context-banner" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <span>
                {pendingReturnMock.badgeAwarded
                  ? "Bạn đã nhận Huy hiệu Kỹ năng Xác thực! Sẵn sàng quay lại câu phỏng vấn thử để nâng điểm."
                  : "Bạn đang học bù từ phiên phỏng vấn thử. Sau khi hoàn thành bài kiểm tra, bấm nút bên cạnh để luyện lại ngay."}
              </span>
              <button
                type="button"
                className="mock-primary-btn"
                onClick={() => returnToMockAfterEdu(Boolean(pendingReturnMock.badgeAwarded))}
              >
                ← Quay lại luyện lại câu phỏng vấn
              </button>
            </div>
          )}
          {insights && insights.missingSkills.length > 0 && !activeCourseId && (
            <div className="panel" style={{ marginBottom: 18 }}>
              <h2 style={{ fontSize: 16 }}>
                <Sparkle size={18} weight="fill" /> Kỹ năng thị trường đang săn đón mà hồ sơ
                bạn còn thiếu:
              </h2>
              <div className="explore-tag-cloud" style={{ marginTop: 8 }}>
                {insights.missingSkills.slice(0, 6).map((m) => (
                  <span key={m.skill} className="explore-tag-pill">
                    <strong>{m.skill}</strong>
                    <span>{m.demand} tin tuyển</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {activeCourseId ? (
            <EduStudioPlayer
              key={`${activeCourseId}-${activeInitialSlideId || ""}-${activeInitialTab}`}
              courseId={activeCourseId}
              initialSlideId={activeInitialSlideId}
              initialTab={activeInitialTab}
              onBack={() => {
                setActiveCourseId(null);
                setActiveInitialSlideId(null);
                void loadBase();
              }}
              onProgressUpdated={(badgeAwarded) => {
                if (badgeAwarded && pendingReturnMock) {
                  setPendingReturnMock((prev) => (prev ? { ...prev, badgeAwarded: true } : prev));
                }
                void loadBase();
              }}
            />
          ) : (
            <>
              {/* Continuous Spaced Review Tree Queue */}
              {reviewQueue.items.length > 0 && (
                <section className="panel edu-review-queue">
                  <div className="edu-rq-head">
                    <div>
                      <h3>
                        <GitBranch size={17} weight="bold" /> Hàng đợi ôn tập liên tục theo Cây (
                        {reviewQueue.dueCount} mốc cần xem)
                      </h3>
                      <p>
                        Ưu tiên các mốc bạn từng làm sai hoặc đánh dấu cần ôn để giữ kiến thức không bị quên.
                      </p>
                    </div>
                  </div>
                  <div className="edu-rq-list">
                    {reviewQueue.items.slice(0, 5).map((item) => (
                      <div key={`${item.courseId}:${item.nodeId}`} className="edu-rq-item">
                        <div>
                          <div className="edu-rq-title-row">
                            <span className={`kt-node-dot is-${item.status.toLowerCase()}`} />
                            <strong>{item.slideTitle}</strong>
                            <span className="edu-rq-course">{item.courseTitle}</span>
                          </div>
                          {item.userMilestoneNote && (
                            <p className="edu-rq-note">Ghi chú: {item.userMilestoneNote}</p>
                          )}
                        </div>
                        <div className="edu-rq-actions">
                          <span className="mono edu-rq-score">{item.masteryScore}%</span>
                          <button
                            type="button"
                            className="ciq-toggle-btn"
                            onClick={() =>
                              openEduStudio(item.courseId, { slideId: item.slideId, tab: "slides" })
                            }
                          >
                            Ôn Slide <ArrowRight size={13} />
                          </button>
                          <button
                            type="button"
                            className="ciq-toggle-btn"
                            onClick={() => openEduStudio(item.courseId, { tab: "tree" })}
                          >
                            Xem Cây
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* NotebookLM Custom Study Deck Creator */}
              <div className="edu-top-toolbar">
                <div className="ciq-pill-row">
                  <button
                    type="button"
                    className={`ciq-pill ${eduCategory === "ALL" ? "is-active" : ""}`}
                    onClick={() => setEduCategory("ALL")}
                  >
                    Tất cả khóa học ({formatDotNumber(allCourses.length)})
                  </button>
                  {(catalog?.industries || []).map((ind) => (
                    <button
                      key={ind.code}
                      type="button"
                      className={`ciq-pill ${eduCategory === ind.code ? "is-active" : ""}`}
                      onClick={() => setEduCategory(ind.code)}
                    >
                      {ind.shortLabel}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="mock-primary-btn"
                  onClick={() => setDeckCreatorOpen((v) => !v)}
                >
                  <Plus size={15} weight="bold" />
                  {deckCreatorOpen
                    ? "Đóng khung tạo bộ Slide"
                    : "Tạo bộ Slide từ tài liệu (PDF, PPTX, Word…)"}
                </button>
              </div>

              {deckCreatorOpen && (
                <StudyDeckCreator
                  onClose={() => setDeckCreatorOpen(false)}
                  onCreated={(deckId) => {
                    setDeckCreatorOpen(false);
                    openEduStudio(deckId, { tab: "slides" });
                    void loadBase();
                  }}
                />
              )}

              {/* User's Custom NotebookLM Study Decks */}
              {customDecks.length > 0 && (
                <div className="edu-custom-section">
                  <h3 className="edu-sub-heading">
                    <PresentationChart size={16} /> Bộ Slide & Cây ôn tập bạn đã tạo ({customDecks.length})
                  </h3>
                  <div className="explore-grid">
                    {customDecks.map((deck) => (
                      <article key={deck.id} className="panel edu-course-card">
                        <div className="edu-card-meta-row">
                          <span className="rag-chip">{deck.skillName}</span>
                          <small className="mono">{deck.slideCount} slide · {deck.quizCount} câu</small>
                        </div>
                        <h3 style={{ margin: "10px 0 6px" }}>{deck.title}</h3>
                        <p style={{ color: "var(--muted)", fontSize: 13.5 }}>{deck.summary}</p>
                        <div className="edu-card-foot-row">
                          {deck.nodeSummary && deck.nodeSummary.weakCount > 0 ? (
                            <span className="edu-weak-count">
                              {deck.nodeSummary.weakCount} mốc yếu cần ôn
                            </span>
                          ) : (
                            <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
                              Bộ tự tạo từ tài liệu
                            </span>
                          )}
                          <div style={{ display: "flex", gap: 6 }}>
                            <button
                              type="button"
                              className="ciq-toggle-btn"
                              aria-label="Xóa bộ ôn tập"
                              disabled={busy}
                              onClick={() => void handleDeleteStudyDeck(deck.id)}
                            >
                              <Trash size={14} />
                            </button>
                            <button
                              type="button"
                              className="mock-primary-btn"
                              onClick={() => openEduStudio(deck.id, { tab: "slides" })}
                            >
                              Mở Studio
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              )}

              <div className="explore-grid">
                {filteredCourses.map((course) => {
                  const earned = Boolean(course.userProgress?.badgeAwarded);
                  const weakCnt = Number(course.nodeSummary?.weakCount || 0);
                  return (
                    <article key={course.id} className="panel edu-course-card">
                      <div className="edu-card-meta-row">
                        <span className="rag-chip">
                          {course.level === "INTERNAL"
                            ? "Đào tạo nội bộ doanh nghiệp"
                            : INDUSTRY_SHORT[String(course.category || "")] ||
                              course.skillName}
                        </span>
                        <small>{course.durationMinutes} phút</small>
                      </div>
                      <h3 style={{ margin: "10px 0 6px" }}>{course.title}</h3>
                      <p style={{ color: "var(--muted)", fontSize: 13.5 }}>
                        {course.summary}
                      </p>
                      <div className="edu-card-foot-row">
                        {earned ? (
                          <span className="verified-check-badge">
                            <CheckCircle size={15} weight="fill" /> Đã đạt huy hiệu (
                            {course.userProgress?.quizScore}%)
                          </span>
                        ) : weakCnt > 0 ? (
                          <span className="edu-weak-count">
                            <Lightning size={12} weight="fill" /> {weakCnt} mốc yếu trên Cây
                          </span>
                        ) : (
                          <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
                            Slide tương tác · Cây kiến thức · Quiz
                          </span>
                        )}
                        <div style={{ display: "flex", gap: 6 }}>
                          {weakCnt > 0 && (
                            <button
                              type="button"
                              className="ciq-toggle-btn"
                              onClick={() => openEduStudio(course.id, { tab: "tree" })}
                            >
                              Cây
                            </button>
                          )}
                          <button
                            type="button"
                            className="mock-primary-btn"
                            onClick={() => openEduStudio(course.id, { tab: "slides" })}
                          >
                            {earned ? "Ôn lại" : "Học Slide"}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: HỘI NHẬP 30-60-90 NGÀY */}
      {tab === "onboarding" && (
        <div className="admin-stack">
          {!onboardings.length ? (
            <div className="tf-empty">
              <h3>Chưa có lộ trình hội nhập sau nhận việc</h3>
              <p>
                Khi bạn chấp nhận Thư mời nhận việc từ một doanh nghiệp trên HMB Life, hệ
                thống sẽ tự động mở lộ trình chuẩn bị nhận việc và đào tạo 30–60–90 ngày tại
                đây.
              </p>
              <Link href="/jobs">Khám phá việc làm đang mở</Link>
            </div>
          ) : (
            onboardings.map((ob) => (
              <section key={ob.id} className="panel">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 10,
                  }}
                >
                  <div>
                    <span className="eyebrow">{ob.companyName}</span>
                    <h2>
                      Lộ trình Hội nhập: {ob.jobTitle} ({ob.progress}%)
                    </h2>
                  </div>
                  <span className="rag-chip">Giai đoạn: {ob.status}</span>
                </div>
                <div className="onboarding-progress-bar">
                  <div style={{ width: `${ob.progress}%` }} />
                </div>

                <OnboardingCoachWidget
                  onboardingId={ob.id}
                  companyName={ob.companyName}
                  jobTitle={ob.jobTitle}
                />

                <h3 style={{ fontSize: 15, marginTop: 16 }}>
                  Danh sách chuẩn bị nhận việc & Tuần đầu
                </h3>
                <div className="onboarding-check-group">
                  {ob.checklist.map((item) => (
                    <label key={item.id} className="edu-quiz-option">
                      <input
                        type="checkbox"
                        checked={item.done}
                        disabled={busy}
                        onChange={() =>
                          void toggleOnboardingCheck(ob, item.id, undefined)
                        }
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>

                <h3 style={{ fontSize: 15, marginTop: 16 }}>
                  Cột mốc Đào tạo & Thử việc 30 – 60 – 90 Ngày
                </h3>
                <div className="onboarding-check-group">
                  {ob.milestones306090.map((m) => (
                    <label key={m.phase} className="edu-quiz-option">
                      <input
                        type="checkbox"
                        checked={m.completed}
                        disabled={busy}
                        onChange={() =>
                          void toggleOnboardingCheck(ob, undefined, m.phase)
                        }
                      />
                      <div>
                        <strong>{m.title}</strong>
                        <p style={{ margin: 0, fontSize: 12.5, color: "var(--muted)" }}>
                          {m.goal}
                        </p>
                      </div>
                    </label>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      )}
    </div>
  );
}
