"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowCounterClockwise,
  ArrowsClockwise,
  BookmarkSimple,
  BookOpen,
  CaretDown,
  CaretUp,
  CheckCircle,
  GraduationCap,
  Keyboard,
  Lightning,
  Microphone,
  PaperPlaneRight,
  PlayCircle,
  Sparkle,
  SpeakerHigh,
  StopCircle,
  TrendUp,
  WarningCircle,
} from "@phosphor-icons/react";
import { accountAudioRequest, accountRequest } from "../lib/account";
import { MockInterviewStudio } from "./mock-interview-studio";
import {
  VoiceRecorder,
  type VoiceMetaPayload,
  type VoiceMetricsData,
} from "./voice-recorder";

type CatalogIndustry = {
  code: string;
  label: string;
  shortLabel: string;
  questionCount: number;
};

type CatalogLevel = {
  code: string;
  label: string;
  shortLabel: string;
  yearsHint: string;
  questionCount: number;
};

type BankQuestion = {
  id: string;
  industry: string;
  roleGroup: string;
  level: string;
  questionType: string;
  questionText: string;
  intent: string;
  answerFramework: string;
  rubric: { below?: string; meets?: string; exceeds?: string };
  commonPitfalls?: string[];
  linkedSkillName: string;
  linkedCourse: {
    id: string;
    title: string;
    durationMinutes: number;
    skillName: string;
  } | null;
};

type QuickEvalData = {
  score: number;
  band: "BELOW" | "MEETS" | "EXCEEDS";
  dimensionScores?: {
    relevance: number;
    structureClarity: number;
    levelDepth: number;
    evidenceMetrics: number;
  };
  strengths?: string[];
  gaps?: string[];
  actionableTips?: string[];
  improvedSampleAnswer?: string;
  injectionAttempt?: boolean;
  inputMode?: "VOICE" | "TEXT";
  voiceMetrics?: VoiceMetricsData | null;
  recommendedCourse?: {
    id: string;
    title: string;
    durationMinutes: number;
    skillName: string;
  } | null;
};

type QuickMicroLesson = {
  title: string;
  durationMinutes: number;
  keyTakeaways: string[];
  industryExample: {
    scenario: string;
    badApproach: string;
    goodApproach: string;
  };
  quiz: {
    question: string;
    options: string[];
    answerIndex: number;
    explanation: string;
  }[];
  retryPromptHint: string;
  domainDisclaimer?: string | null;
};

type QuickHistoryItem = {
  questionId: string;
  questionText: string;
  industry: string;
  level: string;
  skillTag: string;
  lastScore: number;
  bestScore: number;
  practicedAt: string;
};

type BrowserViVoiceOption = {
  id: string;
  voiceURI: string;
  label: string;
  isNeural: boolean;
  priority: number;
};

const SAVED_STORAGE_KEY = "hmb_saved_interview_questions_v1";
const SAVED_ITEMS_STORAGE_KEY = "hmb_saved_interview_items_v1";
const QUICK_HISTORY_KEY = "hmb_ai_quick_history_v1";

const LEVEL_SHORT: Record<string, string> = {
  FRESHER: "Thực tập / Mới ra trường",
  JUNIOR: "Junior",
  MID: "Mid-Level",
  SENIOR: "Senior",
  MANAGER: "Quản lý",
};

const TYPE_LABELS: Record<string, string> = {
  DOMAIN: "Chuyên môn",
  BEHAVIORAL: "Hành vi (STAR)",
  CASE: "Giải tình huống",
  ROLEPLAY: "Đóng vai thực tế",
  CULTURE: "Phù hợp văn hóa",
};

const BAND_LABELS: Record<string, { label: string; cls: string }> = {
  BELOW: { label: "Cần cải thiện", cls: "is-below" },
  MEETS: { label: "Đạt chuẩn", cls: "is-meets" },
  EXCEEDS: { label: "Xuất sắc", cls: "is-exceeds" },
};

function discoverVietnameseBrowserVoices(): BrowserViVoiceOption[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  const all = window.speechSynthesis.getVoices() || [];
  const viVoices = all.filter(
    (v) =>
      String(v.lang || "").toLowerCase().startsWith("vi") ||
      /vietnam|ti[eế]ng\s*vi[eệ]t|hoaimy|namminh/i.test(v.name || ""),
  );
  const mapped: BrowserViVoiceOption[] = viVoices.map((v) => {
    const name = String(v.name || "");
    const lower = name.toLowerCase();
    let label = `Giọng Việt máy (${name.replace(/\s*-\s*Vietnamese.*$/i, "").trim()})`;
    let isNeural = false;
    let priority = 30;
    if (/hoaimy/i.test(lower)) {
      label = "Giọng Nữ Việt tự nhiên (Hoài My)";
      isNeural = true;
      priority = 100;
    } else if (/namminh/i.test(lower)) {
      label = "Giọng Nam Việt tự nhiên (Nam Minh)";
      isNeural = true;
      priority = 95;
    } else if (/google\s*ti[eế]ng\s*vi[eệ]t|google.*viet/i.test(lower)) {
      label = "Giọng Việt tự nhiên (Google Tiếng Việt)";
      isNeural = true;
      priority = 85;
    } else if (/natural|online|neural/i.test(lower)) {
      label = `Giọng Việt tự nhiên (${name.replace(/\s*-\s*Vietnamese.*$/i, "").trim()})`;
      isNeural = true;
      priority = 80;
    }
    return {
      id: `browser:${v.voiceURI}`,
      voiceURI: v.voiceURI,
      label,
      isNeural,
      priority,
    };
  });
  const seen = new Set<string>();
  return mapped
    .sort((a, b) => b.priority - a.priority)
    .filter((v) => {
      if (seen.has(v.voiceURI)) return false;
      seen.add(v.voiceURI);
      return true;
    })
    .slice(0, 4);
}

export function AiCoachHub() {
  const router = useRouter();
  const [tab, setTab] = useState<"quick" | "mock" | "review">("quick");

  // Catalog & Quick-Practice Question Pool
  const [industries, setIndustries] = useState<CatalogIndustry[]>([]);
  const [levels, setLevels] = useState<CatalogLevel[]>([]);
  const [industry, setIndustry] = useState("SALES_RETAIL");
  const [level, setLevel] = useState("MID");
  const [pool, setPool] = useState<BankQuestion[]>([]);
  const [poolIdx, setPoolIdx] = useState(0);
  const [loadingPool, setLoadingPool] = useState(true);

  // Saved & Weak-spot Review state
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [savedQuestions, setSavedQuestions] = useState<BankQuestion[]>([]);
  const [history, setHistory] = useState<QuickHistoryItem[]>([]);
  const [pinnedQuestion, setPinnedQuestion] = useState<BankQuestion | null>(null);

  // Active Quick-Drill Answering state
  const [answerMode, setAnswerMode] = useState<"voice" | "text">("voice");
  const [answerDraft, setAnswerDraft] = useState("");
  const [pendingVoiceMeta, setPendingVoiceMeta] = useState<VoiceMetaPayload | null>(null);
  const [showFramework, setShowFramework] = useState(false);
  const [showSample, setShowSample] = useState(false);
  const [evalResult, setEvalResult] = useState<QuickEvalData | null>(null);
  const [prevScore, setPrevScore] = useState<number | null>(null);
  const [microLesson, setMicroLesson] = useState<QuickMicroLesson | null>(null);
  const [microLessonOpen, setMicroLessonOpen] = useState(false);
  const [recorderNonce, setRecorderNonce] = useState(0);

  // Question Voice Playback (Direct browser Vietnamese voice default + Gemini AI TTS option)
  const [browserViVoices, setBrowserViVoices] = useState<BrowserViVoiceOption[]>([]);
  const [cloudTtsAvailable, setCloudTtsAvailable] = useState(true);
  const [ttsVoiceChoice, setTtsVoiceChoice] = useState("cloud:female");
  const userPickedVoiceRef = useRef(false);
  const [ttsSpeed, setTtsSpeed] = useState(1.0);
  const [speaking, setSpeaking] = useState(false);
  const [ttsLoading, setTtsLoading] = useState(false);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsUrlRef = useRef("");
  const speakSessionRef = useRef(0);

  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Load saved bookmarks, history & voice config on mount
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const qTab = sp.get("tab");
      if (qTab === "mock" || qTab === "review") setTab(qTab);
      const rawSaved = window.localStorage.getItem(SAVED_STORAGE_KEY);
      if (rawSaved) {
        const parsed = JSON.parse(rawSaved);
        if (Array.isArray(parsed)) setSavedIds(parsed.filter((x) => typeof x === "string"));
      }
      const rawSavedItems = window.localStorage.getItem(SAVED_ITEMS_STORAGE_KEY);
      if (rawSavedItems) {
        const parsed = JSON.parse(rawSavedItems);
        if (Array.isArray(parsed)) {
          setSavedQuestions(parsed.filter((x) => x && typeof x.id === "string"));
        }
      }
      const rawHist = window.localStorage.getItem(QUICK_HISTORY_KEY);
      if (rawHist) {
        const parsed = JSON.parse(rawHist);
        if (Array.isArray(parsed)) setHistory(parsed);
      }
    } catch {
      // ignore storage errors
    }

    fetch("/api/v1/interview/catalog", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((cat) => {
        if (!cat) return;
        setIndustries(Array.isArray(cat.industries) ? cat.industries : []);
        setLevels(Array.isArray(cat.levels) ? cat.levels : []);
      })
      .catch(() => {});

    fetch("/api/v1/interview/voice/config", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (cfg) setCloudTtsAvailable(cfg.cloudTtsAvailable !== false);
      })
      .catch(() => {});

    const refreshVoices = () => setBrowserViVoices(discoverVietnameseBrowserVoices());
    refreshVoices();
    const timer = window.setTimeout(refreshVoices, 450);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.addEventListener?.("voiceschanged", refreshVoices);
      return () => {
        window.clearTimeout(timer);
        window.speechSynthesis.removeEventListener?.("voiceschanged", refreshVoices);
      };
    }
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (userPickedVoiceRef.current) return;
    const bestNative = browserViVoices.find((v) => v.isNeural) || browserViVoices[0];
    if (bestNative) setTtsVoiceChoice(bestNative.id);
    else if (cloudTtsAvailable) setTtsVoiceChoice("cloud:female");
  }, [browserViVoices, cloudTtsAvailable]);

  // Fetch instant question pool whenever industry or level changes (0s LLM wait!)
  const loadPool = useCallback(async (ind: string, lvl: string) => {
    setLoadingPool(true);
    setError("");
    try {
      const qs = new URLSearchParams({
        industry: ind,
        level: lvl,
        limit: "15",
      });
      const res = await fetch(`/api/v1/interview/questions?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Không tải được câu hỏi ôn tập.");
      const data = await res.json();
      const items: BankQuestion[] = Array.isArray(data?.items) ? data.items : [];
      setPool(items);
      setPoolIdx(0);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được danh sách câu hỏi.");
    } finally {
      setLoadingPool(false);
    }
  }, []);

  useEffect(() => {
    void loadPool(industry, level);
  }, [industry, level, loadPool]);

  // Hydrate saved question details across all bank pages when user visits Review tab
  useEffect(() => {
    if (tab !== "review") return;
    if (savedIds.length === 0) {
      setSavedQuestions([]);
      return;
    }
    let cancelled = false;
    Promise.all(
      [1, 2, 3].map((p) =>
        fetch(`/api/v1/interview/questions?limit=50&page=${p}`, { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => (Array.isArray(d?.items) ? (d.items as BankQuestion[]) : []))
          .catch(() => [] as BankQuestion[]),
      ),
    )
      .then((pages) => {
        if (cancelled) return;
        const byId = new Map<string, BankQuestion>();
        for (const q of pages.flat()) byId.set(q.id, q);
        for (const q of pool) byId.set(q.id, q);
        setSavedQuestions((prev) => {
          for (const q of prev) {
            if (!byId.has(q.id)) byId.set(q.id, q);
          }
          const resolved = savedIds
            .map((id) => byId.get(id))
            .filter((q): q is BankQuestion => Boolean(q));
          try {
            window.localStorage.setItem(SAVED_ITEMS_STORAGE_KEY, JSON.stringify(resolved));
          } catch {
            // ignore
          }
          return resolved;
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [tab, savedIds, pool]);

  const activeQuestion = pinnedQuestion || pool[poolIdx] || null;
  const isSaved = activeQuestion ? savedIds.includes(activeQuestion.id) : false;

  const stopSpeaking = useCallback(() => {
    speakSessionRef.current += 1;
    if (ttsAudioRef.current) {
      try {
        ttsAudioRef.current.pause();
        ttsAudioRef.current.currentTime = 0;
      } catch {
        // ignore
      }
      ttsAudioRef.current = null;
    }
    if (ttsUrlRef.current) {
      URL.revokeObjectURL(ttsUrlRef.current);
      ttsUrlRef.current = "";
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setSpeaking(false);
    setTtsLoading(false);
  }, []);

  useEffect(() => () => stopSpeaking(), [stopSpeaking]);

  const speakWithBrowserVoice = useCallback(
    (cleanText: string, preferredVoiceURI?: string) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setSpeaking(false);
        return;
      }
      try {
        const sessionId = speakSessionRef.current;
        const allVoices = window.speechSynthesis.getVoices() || [];
        let chosen = preferredVoiceURI
          ? allVoices.find((v) => v.voiceURI === preferredVoiceURI)
          : undefined;
        if (!chosen) {
          const topVi = discoverVietnameseBrowserVoices()[0];
          if (topVi) chosen = allVoices.find((v) => v.voiceURI === topVi.voiceURI);
        }
        const chunks = cleanText
          .split(/(?<=[.?!;])\s+/)
          .map((s) => s.trim())
          .filter(Boolean);
        const queue = chunks.length > 0 ? chunks : [cleanText];
        setSpeaking(true);

        const playAt = (idx: number) => {
          if (speakSessionRef.current !== sessionId) return;
          if (idx >= queue.length) {
            setSpeaking(false);
            return;
          }
          const utter = new SpeechSynthesisUtterance(queue[idx]);
          utter.lang = chosen?.lang || "vi-VN";
          if (chosen) utter.voice = chosen;
          utter.rate = ttsSpeed;
          utter.onend = () => playAt(idx + 1);
          utter.onerror = () => {
            if (speakSessionRef.current === sessionId) setSpeaking(false);
          };
          window.speechSynthesis.speak(utter);
        };
        playAt(0);
      } catch {
        setSpeaking(false);
      }
    },
    [ttsSpeed],
  );

  const speakQuestion = useCallback(
    async (text: string) => {
      const clean = String(text || "").trim();
      if (!clean) return;
      stopSpeaking();
      const sessionId = speakSessionRef.current;

      if (ttsVoiceChoice.startsWith("browser:")) {
        speakWithBrowserVoice(clean, ttsVoiceChoice.slice("browser:".length));
        return;
      }

      const gender = ttsVoiceChoice === "cloud:male" ? "male" : "female";
      setTtsLoading(true);
      try {
        const res = await accountAudioRequest("interview/voice/speak", {
          text: clean,
          voice: gender,
          speed: ttsSpeed,
        });
        if (speakSessionRef.current !== sessionId) return;
        if (res.kind === "audio") {
          const url = URL.createObjectURL(res.blob);
          ttsUrlRef.current = url;
          const audio = new Audio(url);
          ttsAudioRef.current = audio;
          audio.onended = () => stopSpeaking();
          audio.onerror = () => stopSpeaking();
          setTtsLoading(false);
          setSpeaking(true);
          await audio.play().catch(() => stopSpeaking());
          return;
        }
      } catch {
        // fall through to browser voice
      }
      if (speakSessionRef.current !== sessionId) return;
      setTtsLoading(false);
      speakWithBrowserVoice(clean);
    },
    [ttsVoiceChoice, ttsSpeed, stopSpeaking, speakWithBrowserVoice],
  );

  function resetActiveQuestionState() {
    stopSpeaking();
    setAnswerDraft("");
    setPendingVoiceMeta(null);
    setEvalResult(null);
    setPrevScore(null);
    setShowFramework(false);
    setShowSample(false);
    setMicroLesson(null);
    setMicroLessonOpen(false);
    setError("");
    setNotice("");
    setRecorderNonce((n) => n + 1);
  }

  function nextQuickQuestion() {
    setPinnedQuestion(null);
    resetActiveQuestionState();
    if (pool.length > 1) {
      setPoolIdx((prev) => (prev + 1) % pool.length);
    }
  }

  function toggleSavedQuestion(q: BankQuestion) {
    const id = q.id;
    const removing = savedIds.includes(id);
    const nextIds = removing ? savedIds.filter((x) => x !== id) : [id, ...savedIds];
    setSavedIds(nextIds);
    setSavedQuestions((prev) => {
      const nextItems = removing
        ? prev.filter((item) => item.id !== id)
        : [q, ...prev.filter((item) => item.id !== id)];
      try {
        window.localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(nextIds));
        window.localStorage.setItem(SAVED_ITEMS_STORAGE_KEY, JSON.stringify(nextItems));
      } catch {
        // ignore
      }
      return nextItems;
    });
  }

  function recordQuickHistory(q: BankQuestion, score: number) {
    setHistory((prev) => {
      const existing = prev.find((h) => h.questionId === q.id);
      const item: QuickHistoryItem = {
        questionId: q.id,
        questionText: q.questionText,
        industry: q.industry,
        level: q.level,
        skillTag: q.linkedSkillName,
        lastScore: score,
        bestScore: Math.max(score, existing?.bestScore ?? 0),
        practicedAt: new Date().toISOString(),
      };
      const next = [item, ...prev.filter((h) => h.questionId !== q.id)].slice(0, 30);
      try {
        window.localStorage.setItem(QUICK_HISTORY_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  async function handleQuickEvaluate(e: FormEvent) {
    e.preventDefault();
    if (!activeQuestion) return;
    setRecorderNonce((n) => n + 1);
    const clean = answerDraft.trim();
    if (clean.length < 10) {
      setError("Hãy nói hoặc nhập tối thiểu 10 ký tự để AI chấm điểm chi tiết.");
      return;
    }
    stopSpeaking();
    setBusy(true);
    setBusyLabel("AI Gemini đang chấm điểm câu trả lời theo đúng cấp bậc…");
    setError("");
    setNotice("");
    const previous = evalResult ? evalResult.score : null;
    try {
      const effectiveMode = pendingVoiceMeta ? "VOICE" : "TEXT";
      const res = await accountRequest("interview/quick-evaluate", "POST", {
        questionId: activeQuestion.id,
        industry: activeQuestion.industry,
        level: activeQuestion.level,
        roleTitle: activeQuestion.roleGroup,
        questionType: activeQuestion.questionType,
        questionText: activeQuestion.questionText,
        whyAsked: activeQuestion.intent,
        skillTag: activeQuestion.linkedSkillName,
        rubric: activeQuestion.rubric,
        answer: clean,
        inputMode: effectiveMode,
        ...(effectiveMode === "VOICE" && pendingVoiceMeta
          ? { voiceMeta: pendingVoiceMeta }
          : {}),
      });

      const score = Number(res?.score ?? 0);
      setPrevScore(previous);
      setEvalResult({
        score,
        band: res?.band || (score >= 83 ? "EXCEEDS" : score >= 60 ? "MEETS" : "BELOW"),
        dimensionScores: res?.evaluation?.dimensionScores,
        strengths: res?.evaluation?.strengths,
        gaps: res?.evaluation?.gaps,
        actionableTips: res?.evaluation?.actionableTips,
        improvedSampleAnswer: res?.evaluation?.improvedSampleAnswer,
        injectionAttempt: res?.evaluation?.injectionAttempt,
        inputMode: effectiveMode,
        voiceMetrics: res?.evaluation?.voiceMetrics || null,
        recommendedCourse: res?.recommendedCourse || activeQuestion.linkedCourse || null,
      });
      recordQuickHistory(activeQuestion, score);
      if (previous !== null && score > previous) {
        setNotice(`Tiến bộ rõ rệt! Điểm câu này đã tăng từ ${previous} lên ${score} (+${score - previous} điểm).`);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể chấm điểm lúc này. Hãy kiểm tra kết nối và thử lại.",
      );
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }

  async function handleOpenQuickMicroLesson() {
    if (!activeQuestion) return;
    if (microLesson) {
      setMicroLessonOpen((v) => !v);
      return;
    }
    setBusy(true);
    setBusyLabel("AI Gemini đang tạo bài học nhanh 5 phút lấp đúng lỗ hổng…");
    setError("");
    try {
      const res = await accountRequest("interview/quick-micro-lesson", "POST", {
        industry: activeQuestion.industry,
        level: activeQuestion.level,
        skillTag: activeQuestion.linkedSkillName,
        questionText: activeQuestion.questionText,
        gapSummary:
          evalResult?.gaps?.join("; ") ||
          "Cần bổ sung cấu trúc, ví dụ cụ thể và số liệu đo được.",
      });
      if (res?.microLesson) {
        setMicroLesson(res.microLesson);
        setMicroLessonOpen(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chưa thể tạo bài học nhanh lúc này.");
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }

  function jumpToPracticeQuestion(q: BankQuestion) {
    setPinnedQuestion(q);
    setIndustry(q.industry);
    setLevel(q.level);
    resetActiveQuestionState();
    setTab("quick");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const weakHistory = useMemo(
    () => history.filter((h) => h.bestScore < 75),
    [history],
  );
  const bandMeta = evalResult ? BAND_LABELS[evalResult.band] : null;
  const scoreDelta =
    evalResult && prevScore !== null ? evalResult.score - prevScore : null;

  return (
    <div className="portal-container aic-page">
      <header className="aic-hero">
        <div>
          <span className="rag-chip">
            <Sparkle size={14} weight="fill" /> Không gian Luyện AI tập trung
          </span>
          <h1>Luyện phỏng vấn & Ôn tập cùng AI</h1>
          <p>
            Vào thẳng câu hỏi để nói trực tiếp bằng tiếng Việt trên trình duyệt và chấm điểm ngay
            — không cần thiết lập nhiều bước.
          </p>
        </div>
        <div className="aic-hero-links">
          <Link href="/career-growth?tab=edu" className="btn btn-outline">
            <GraduationCap size={16} /> Khóa học kỹ năng
          </Link>
        </div>
      </header>

      {/* Clean single-level 3-tab switcher */}
      <div className="ciq-tabs aic-tabs" role="tablist" aria-label="Chế độ luyện tập AI">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "quick"}
          className={tab === "quick" ? "is-active" : ""}
          onClick={() => setTab("quick")}
        >
          <Lightning size={16} weight={tab === "quick" ? "fill" : "regular"} /> Ôn nhanh 1 câu
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "mock"}
          className={tab === "mock" ? "is-active" : ""}
          onClick={() => setTab("mock")}
        >
          <PlayCircle size={16} weight={tab === "mock" ? "fill" : "regular"} /> Phỏng vấn thử đủ buổi
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "review"}
          className={tab === "review" ? "is-active" : ""}
          onClick={() => setTab("review")}
        >
          <BookmarkSimple size={16} weight={tab === "review" ? "fill" : "regular"} /> Ôn lại & Điểm yếu (
          {savedIds.length + weakHistory.length})
        </button>
      </div>

      {/* ================================================================
          TAB 1: 1-CLICK QUICK DRILL (0-SECOND WAIT, INSTANT VOICE PRACTICE)
         ================================================================ */}
      {tab === "quick" && (
        <div className="aic-quick-wrap">
          <section className="aic-filter-strip" aria-label="Chọn nhanh ngành nghề và cấp bậc">
            <label className="aic-select-field">
              <span>Ngành nghề</span>
              <select
                value={industry}
                onChange={(e) => {
                  setPinnedQuestion(null);
                  setIndustry(e.target.value);
                  resetActiveQuestionState();
                }}
              >
                {(industries.length > 0
                  ? industries
                  : [
                      { code: "SALES_RETAIL", label: "Kinh doanh & Bán lẻ", shortLabel: "Kinh doanh", questionCount: 15 },
                      { code: "TECH_PRODUCT", label: "Công nghệ & Sản phẩm", shortLabel: "Công nghệ", questionCount: 15 },
                    ]
                ).map((ind) => (
                  <option key={ind.code} value={ind.code}>
                    {ind.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="aic-select-field">
              <span>Cấp bậc</span>
              <select
                value={level}
                onChange={(e) => {
                  setPinnedQuestion(null);
                  setLevel(e.target.value);
                  resetActiveQuestionState();
                }}
              >
                {(levels.length > 0
                  ? levels
                  : [
                      { code: "FRESHER", label: "Thực tập / Mới ra trường", shortLabel: "Fresher", yearsHint: "0–1 năm", questionCount: 24 },
                      { code: "MID", label: "Mid-Level", shortLabel: "Mid", yearsHint: "3–5 năm", questionCount: 24 },
                    ]
                ).map((lvl) => (
                  <option key={lvl.code} value={lvl.code}>
                    {lvl.label} ({lvl.yearsHint})
                  </option>
                ))}
              </select>
            </label>

            <div className="aic-filter-actions">
              <button
                type="button"
                className="ciq-toggle-btn"
                disabled={loadingPool || pool.length <= 1}
                onClick={nextQuickQuestion}
              >
                <ArrowsClockwise size={15} /> Đổi câu khác
              </button>
              {activeQuestion && (
                <button
                  type="button"
                  className={`ciq-bookmark-btn ${isSaved ? "is-saved" : ""}`}
                  onClick={() => toggleSavedQuestion(activeQuestion)}
                >
                  <BookmarkSimple size={15} weight={isSaved ? "fill" : "regular"} />
                  {isSaved ? "Đã lưu" : "Lưu ôn tập"}
                </button>
              )}
            </div>
          </section>

          {notice && (
            <p role="status" className="company-rag-notice">
              <TrendUp size={17} weight="bold" /> {notice}
            </p>
          )}
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}

          {loadingPool && !activeQuestion ? (
            <div className="panel" style={{ padding: 28, textAlign: "center", color: "var(--muted)" }}>
              Đang tải câu hỏi ôn tập…
            </div>
          ) : activeQuestion ? (
            <section className="mock-turn-card">
              <div className="aic-question-head">
                <h2 className="mock-question-text">{activeQuestion.questionText}</h2>
                {pool.length > 0 && !pinnedQuestion && (
                  <span className="aic-counter">
                    Câu {poolIdx + 1}/{pool.length}
                  </span>
                )}
              </div>

              {/* Streamlined Question Audio + Hint Row */}
              <div className="voice-tts-bar" aria-label="Nghe câu hỏi và gợi ý">
                <div className="voice-tts-left">
                  <button
                    type="button"
                    className={`ciq-toggle-btn voice-tts-btn ${speaking ? "is-speaking" : ""}`}
                    disabled={ttsLoading}
                    onClick={() =>
                      speaking
                        ? stopSpeaking()
                        : void speakQuestion(activeQuestion.questionText)
                    }
                  >
                    {speaking ? (
                      <>
                        <StopCircle size={15} weight="fill" /> Dừng đọc
                      </>
                    ) : (
                      <>
                        <SpeakerHigh size={15} weight="fill" />{" "}
                        {ttsLoading ? "Đang tạo giọng…" : "Nghe câu hỏi"}
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="ciq-toggle-btn"
                    onClick={() => setShowFramework((v) => !v)}
                  >
                    {showFramework ? <CaretUp size={14} /> : <CaretDown size={14} />}
                    {showFramework ? "Ẩn gợi ý" : "Xem gợi ý"}
                  </button>
                </div>

                <div className="voice-tts-opts">
                  <select
                    aria-label="Chọn giọng đọc câu hỏi"
                    className="voice-mini-select"
                    value={ttsVoiceChoice}
                    onChange={(e) => {
                      userPickedVoiceRef.current = true;
                      setTtsVoiceChoice(e.target.value);
                    }}
                  >
                    {browserViVoices.length > 0 && (
                      <optgroup label="Giọng tiếng Việt (Trình duyệt)">
                        {browserViVoices.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {cloudTtsAvailable && (
                      <optgroup label="Giọng AI Gemini">
                        <option value="cloud:female">Giọng Nữ AI Gemini</option>
                        <option value="cloud:male">Giọng Nam AI Gemini</option>
                      </optgroup>
                    )}
                  </select>
                  <select
                    aria-label="Chọn tốc độ đọc"
                    className="voice-mini-select"
                    value={ttsSpeed}
                    onChange={(e) => setTtsSpeed(Number(e.target.value))}
                  >
                    <option value={0.9}>0.9x</option>
                    <option value={1.0}>1.0x</option>
                    <option value={1.15}>1.15x</option>
                  </select>
                </div>
              </div>

              {showFramework && (
                <div className="ciq-info-block" style={{ marginBottom: 14 }}>
                  <strong>Ý định người phỏng vấn:</strong> {activeQuestion.intent}
                  <p style={{ marginTop: 6 }}>
                    <strong>Khung trả lời gợi ý:</strong> {activeQuestion.answerFramework}
                  </p>
                </div>
              )}

              {/* Unified Voice + Text Answer Composer */}
              <form onSubmit={handleQuickEvaluate} className="mock-answer-form aic-unified-composer">
                <VoiceRecorder
                  key={`${activeQuestion.id}-${recorderNonce}`}
                  industry={activeQuestion.industry}
                  level={activeQuestion.level}
                  skillTag={activeQuestion.linkedSkillName}
                  disabled={busy}
                  stopSignal={recorderNonce}
                  onBeforeRecord={stopSpeaking}
                  onLiveTranscript={(txt) => setAnswerDraft(txt)}
                  onSwitchToText={() => {
                    document.getElementById("quick-answer-input")?.focus();
                  }}
                  onTranscribed={({ transcript, voiceMeta }) => {
                    setAnswerDraft(transcript);
                    setPendingVoiceMeta(voiceMeta);
                    setError("");
                  }}
                />
                <textarea
                  id="quick-answer-input"
                  rows={5}
                  value={answerDraft}
                  onChange={(e) => setAnswerDraft(e.target.value)}
                  placeholder="Nhập câu trả lời của bạn vào đây, hoặc bấm nút nói phía trên để tự động chuyển giọng nói thành chữ…"
                  maxLength={4000}
                />
                <div className="mock-answer-actions">
                  <small>{answerDraft.trim().length} / 4.000 ký tự</small>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="submit"
                      className="mock-primary-btn"
                      disabled={busy || answerDraft.trim().length < 10}
                    >
                      <PaperPlaneRight size={16} />{" "}
                      {busy
                        ? busyLabel || "AI đang chấm điểm…"
                        : evalResult
                          ? "Chấm lại câu trả lời"
                          : "Chấm điểm ngay"}
                    </button>
                    <button
                      type="button"
                      className="ciq-toggle-btn"
                      disabled={busy || pool.length <= 1}
                      onClick={nextQuickQuestion}
                    >
                      Câu tiếp theo →
                    </button>
                  </div>
                </div>
              </form>

              {/* INSTANT GEMINI EVALUATION RESULT */}
              {evalResult && (
                <div className="mock-eval-panel" role="region" aria-live="polite">
                  <div className="mock-eval-head">
                    <div className="mock-score-hero">
                      <div className={`mock-score-circle ${bandMeta?.cls || ""}`}>
                        <strong>{evalResult.score}</strong>
                        <span>/100</span>
                      </div>
                      <div>
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <span className={`mock-band-tag ${bandMeta?.cls || ""}`}>
                            {bandMeta?.label || evalResult.band}
                          </span>
                          {scoreDelta !== null && scoreDelta !== 0 && (
                            <span
                              className={`mock-delta-pill ${scoreDelta > 0 ? "is-up" : "is-down"}`}
                            >
                              <TrendUp size={13} />{" "}
                              {scoreDelta > 0 ? `+${scoreDelta}` : scoreDelta} điểm so với lần trước
                            </span>
                          )}
                        </div>
                        <p className="mock-eval-sub">
                          Đánh giá chuẩn cấp bậc{" "}
                          <strong>{LEVEL_SHORT[activeQuestion.level] || activeQuestion.level}</strong>
                        </p>
                      </div>
                    </div>
                    {evalResult.injectionAttempt && (
                      <div className="mock-jailbreak-alert">
                        <WarningCircle size={16} weight="fill" /> Phát hiện nội dung cố tác động thang chấm — hệ thống chỉ đánh giá nội dung chuyên môn thực tế.
                      </div>
                    )}
                  </div>

                  {evalResult.dimensionScores && (
                    <div className="mock-dim-grid">
                      {[
                        ["Đúng trọng tâm", evalResult.dimensionScores.relevance],
                        ["Cấu trúc rõ ràng", evalResult.dimensionScores.structureClarity],
                        ["Độ sâu cấp bậc", evalResult.dimensionScores.levelDepth],
                        ["Số liệu & dẫn chứng", evalResult.dimensionScores.evidenceMetrics],
                      ].map(([label, val]) => (
                        <div key={String(label)} className="mock-dim-item">
                          <div className="mock-dim-row">
                            <span>{label}</span>
                            <strong>{val}/100</strong>
                          </div>
                          <div className="mock-dim-bar">
                            <div style={{ width: `${Math.min(100, Number(val || 0))}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {evalResult.inputMode === "VOICE" && evalResult.voiceMetrics && (
                    <div className="voice-delivery-card">
                      <div className="voice-delivery-head">
                        <div>
                          <span className="rag-chip">
                            <Microphone size={13} weight="fill" /> Phong thái trình bày bằng giọng nói
                          </span>
                          <h4>
                            Điểm phong thái: <strong>{evalResult.voiceMetrics.deliveryScore}/100</strong>
                          </h4>
                        </div>
                      </div>
                      <div className="voice-metrics-grid">
                        <div className="voice-metric-cell">
                          <span>Tốc độ nói</span>
                          <strong>{evalResult.voiceMetrics.wpm} từ/phút</strong>
                          <small className={evalResult.voiceMetrics.wpmBand === "IDEAL" ? "is-good" : "is-warn"}>
                            {evalResult.voiceMetrics.wpmBand === "IDEAL"
                              ? "Lý tưởng"
                              : evalResult.voiceMetrics.wpmBand === "FAST"
                                ? "Hơi nhanh"
                                : "Hơi chậm"}
                          </small>
                        </div>
                        <div className="voice-metric-cell">
                          <span>Từ đệm tiếng Việt</span>
                          <strong>{evalResult.voiceMetrics.fillerCount} lần</strong>
                          <small className={evalResult.voiceMetrics.fillerCount <= 2 ? "is-good" : "is-warn"}>
                            {evalResult.voiceMetrics.fillerRate}% số từ
                          </small>
                        </div>
                        <div className="voice-metric-cell">
                          <span>Thời lượng</span>
                          <strong>{Math.round(evalResult.voiceMetrics.durationSec)} giây</strong>
                          <small className={evalResult.voiceMetrics.durationBand === "IDEAL" ? "is-good" : "is-warn"}>
                            {evalResult.voiceMetrics.durationBand === "IDEAL" ? "Hợp lý" : "Cần cân đối"}
                          </small>
                        </div>
                        <div className="voice-metric-cell">
                          <span>Ngập ngừng</span>
                          <strong>{evalResult.voiceMetrics.pauseCount} lần</strong>
                          <small className={evalResult.voiceMetrics.pauseCount <= 2 ? "is-good" : "is-warn"}>
                            {evalResult.voiceMetrics.pauseCount <= 2 ? "Mạch lạc" : "Cần trôi chảy hơn"}
                          </small>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="mock-fb-grid">
                    <div className="ciq-rubric-cell is-exceeds">
                      <strong>Điểm bạn làm tốt</strong>
                      <ul className="mock-clean-list">
                        {(evalResult.strengths || []).map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="ciq-rubric-cell is-below">
                      <strong>Điểm cần bổ sung</strong>
                      <ul className="mock-clean-list">
                        {(evalResult.gaps || []).map((g, i) => (
                          <li key={i}>{g}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {evalResult.actionableTips && evalResult.actionableTips.length > 0 && (
                    <div className="ciq-info-block">
                      <strong>Cách sửa ngay trong lần nói tiếp theo</strong>
                      <ul className="mock-clean-list">
                        {evalResult.actionableTips.map((tip, i) => (
                          <li key={i}>{tip}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="mock-edu-bridge-actions">
                    {evalResult.improvedSampleAnswer && (
                      <button
                        type="button"
                        className="ciq-toggle-btn"
                        onClick={() => setShowSample((v) => !v)}
                      >
                        {showSample ? <CaretUp size={14} /> : <CaretDown size={14} />}
                        {showSample ? "Ẩn bản diễn đạt tham khảo" : "Xem bản diễn đạt nâng cấp"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="ciq-toggle-btn"
                      onClick={() => {
                        setAnswerDraft("");
                        setPendingVoiceMeta(null);
                        setRecorderNonce((n) => n + 1);
                        document
                          .getElementById("quick-answer-input")
                          ?.scrollIntoView({ behavior: "smooth", block: "center" });
                      }}
                    >
                      <ArrowCounterClockwise size={14} /> Nói lại câu này để nâng điểm
                    </button>
                  </div>

                  {showSample && evalResult.improvedSampleAnswer && (
                    <div className="mock-sample-box">
                      <p>{evalResult.improvedSampleAnswer}</p>
                    </div>
                  )}

                  {evalResult.score < 75 && (
                    <div className="mock-edu-bridge">
                      <div className="mock-edu-bridge-head">
                        <strong>
                          <Lightning size={15} weight="fill" /> Học bù 5 phút để cải thiện ngay kỹ năng {activeQuestion.linkedSkillName}
                        </strong>
                      </div>
                      <div className="mock-edu-bridge-actions">
                        <button
                          type="button"
                          className="mock-primary-btn"
                          disabled={busy}
                          onClick={() => void handleOpenQuickMicroLesson()}
                        >
                          <Lightning size={15} weight="fill" />{" "}
                          {microLesson
                            ? microLessonOpen
                              ? "Ẩn bài học nhanh 5 phút"
                              : "Mở bài học nhanh 5 phút"
                            : "Học nhanh 5 phút ngay tại đây"}
                        </button>
                        {evalResult.recommendedCourse && (
                          <Link
                            href={`/career-growth?tab=edu&courseId=${evalResult.recommendedCourse.id}`}
                            className="ciq-edu-jump-btn"
                          >
                            <GraduationCap size={15} /> Học Slide & Cây kiến thức: {evalResult.recommendedCourse.title} →
                          </Link>
                        )}
                      </div>
                    </div>
                  )}

                  {microLessonOpen && microLesson && (
                    <section className="mock-micro-lesson">
                      <div className="mock-micro-head">
                        <span className="rag-chip">
                          <BookOpen size={13} weight="fill" /> Bài học nhanh · {microLesson.durationMinutes} phút
                        </span>
                        <h4>{microLesson.title}</h4>
                      </div>
                      {microLesson.domainDisclaimer && (
                        <p className="mock-disclaimer">{microLesson.domainDisclaimer}</p>
                      )}
                      <div className="ciq-info-block">
                        <strong>3 nguyên tắc nhớ nhanh</strong>
                        <ul className="mock-clean-list">
                          {microLesson.keyTakeaways.map((k, i) => (
                            <li key={i}>{k}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="mock-fb-grid">
                        <div className="ciq-rubric-cell is-below">
                          <strong>Cách trả lời dễ mất điểm</strong>
                          <p>{microLesson.industryExample.badApproach}</p>
                        </div>
                        <div className="ciq-rubric-cell is-exceeds">
                          <strong>Cách xử lý đạt chuẩn</strong>
                          <p>{microLesson.industryExample.goodApproach}</p>
                        </div>
                      </div>
                    </section>
                  )}
                </div>
              )}
            </section>
          ) : (
            <div className="tf-empty">
              <h3>Chưa có câu hỏi phù hợp bộ lọc này</h3>
              <p>Hãy thử chọn nhóm ngành hoặc cấp bậc khác.</p>
            </div>
          )}
        </div>
      )}

      {/* ================================================================
          TAB 2: FULL MOCK INTERVIEW STUDIO (4–8 PERSONALIZED QUESTIONS)
         ================================================================ */}
      {tab === "mock" && (
        <MockInterviewStudio
          industries={industries}
          levels={levels}
          onJumpToEduCourse={() => router.push("/career-growth?tab=edu")}
        />
      )}

      {/* ================================================================
          TAB 3: SAVED QUESTIONS & WEAK SPOTS REVIEW HUB
         ================================================================ */}
      {tab === "review" && (
        <div className="aic-review-grid">
          <section className="mock-history-card">
            <div className="mock-history-head">
              <h3>Câu cần ôn lại (Điểm &lt; 75)</h3>
              <span>Bấm để vào nói lại ngay và nâng điểm</span>
            </div>
            {weakHistory.length === 0 ? (
              <p className="aic-empty-note">
                <CheckCircle size={16} weight="fill" /> Chưa có câu điểm thấp nào trong phiên ôn nhanh gần đây. Hãy luyện thêm ở mục <strong>Ôn nhanh 1 câu</strong>!
              </p>
            ) : (
              <div className="mock-history-list">
                {weakHistory.map((item) => (
                  <article key={item.questionId} className="mock-history-item">
                    <div>
                      <strong>{item.questionText}</strong>
                      <div className="mock-history-meta">
                        <span>{LEVEL_SHORT[item.level] || item.level}</span>
                        <span>{item.skillTag}</span>
                      </div>
                    </div>
                    <div className="mock-history-right">
                      <span className="mock-score-pill is-below">{item.bestScore}/100</span>
                      <button
                        type="button"
                        className="ciq-toggle-btn"
                        onClick={() => {
                          setIndustry(item.industry);
                          setLevel(item.level);
                          setTab("quick");
                        }}
                      >
                        Luyện lại →
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="mock-history-card">
            <div className="mock-history-head">
              <h3>Câu hỏi đã lưu ({savedIds.length})</h3>
              <span>Bấm để mở ngay trên khung luyện nói</span>
            </div>
            {savedQuestions.length === 0 ? (
              <p className="aic-empty-note">
                Bạn chưa lưu câu hỏi nào. Hãy bấm nút <strong>Lưu ôn tập</strong> ở những câu hỏi khó để gom vào đây!
              </p>
            ) : (
              <div className="mock-history-list">
                {savedQuestions.map((q) => (
                  <article key={q.id} className="mock-history-item">
                    <div>
                      <strong>{q.questionText}</strong>
                      <div className="mock-history-meta">
                        <span>{LEVEL_SHORT[q.level] || q.level}</span>
                        <span>{q.linkedSkillName}</span>
                      </div>
                    </div>
                    <div className="mock-history-right">
                      <button
                        type="button"
                        className="ciq-toggle-btn"
                        onClick={() => jumpToPracticeQuestion(q)}
                      >
                        Vào luyện ngay →
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
