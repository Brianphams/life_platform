"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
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
import {
  VoiceRecorder,
  type VoiceMetaPayload,
  type VoiceMetricsData,
} from "./voice-recorder";

type CatalogIndustry = {
  code: string;
  label: string;
  shortLabel: string;
};

type CatalogLevel = {
  code: string;
  label: string;
  shortLabel: string;
  yearsHint: string;
};

type MicroLesson = {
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

type TurnEvaluation = {
  score?: number;
  band?: "BELOW" | "MEETS" | "EXCEEDS";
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
  recommendedEdu?: {
    needed: boolean;
    skillTag: string | null;
    courseId: string | null;
    microTopic: string;
  };
  injectionAttempt?: boolean;
  previousScore?: number | null;
  inputMode?: "VOICE" | "TEXT";
  voiceMetrics?: VoiceMetricsData | null;
  previousVoiceMetrics?: VoiceMetricsData | null;
  cvGapReason?: string | null;
  microLesson?: MicroLesson | null;
  microLessonCompleted?: boolean;
  microLessonScore?: number | null;
};

type InterviewTurn = {
  id: string;
  turnOrder: number;
  questionType: string;
  questionText: string;
  whyAsked: string;
  answerFramework: string;
  skillTag: string;
  userAnswer: string | null;
  score: number | null;
  band: "BELOW" | "MEETS" | "EXCEEDS" | null;
  evaluation: TurnEvaluation | null;
  recommendedCourseId: string | null;
  isRetryAfterEdu: boolean;
  recommendedCourse: {
    id: string;
    title: string;
    durationMinutes: number;
    skillName: string;
  } | null;
};

type InterviewSession = {
  id: string;
  companyId: string | null;
  companyName: string | null;
  jobId: string | null;
  industry: string;
  roleTitle: string;
  level: string;
  status: string;
  overallScore: number | null;
  answeredCount: number;
  totalTurns: number;
  createdAt: string;
  brief?: {
    companyName?: string;
    readinessFocus?: string[];
    keyPoints?: { label: string; detail: string; trustTier: string }[];
    questionsToAskInterviewer?: string[];
  } | null;
  diagnosedGaps?: {
    skillTag: string;
    score: number;
    turnId: string;
    courseId: string | null;
  }[];
  turns?: InterviewTurn[];
};

const BAND_LABELS: Record<string, { label: string; cls: string }> = {
  BELOW: { label: "Cần cải thiện", cls: "is-below" },
  MEETS: { label: "Đạt chuẩn", cls: "is-meets" },
  EXCEEDS: { label: "Xuất sắc", cls: "is-exceeds" },
};

const LEVEL_LABELS: Record<string, string> = {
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

type BrowserViVoiceOption = {
  id: string;
  voiceURI: string;
  label: string;
  isNeural: boolean;
  priority: number;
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
    } else if (/linh|an\b|my\b/i.test(lower)) {
      label = `Giọng Việt hệ thống (${name.replace(/\s*-\s*Vietnamese.*$/i, "").trim()})`;
      priority = 50;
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

export function MockInterviewStudio({
  industries,
  levels,
  initialJobId,
  initialCompanyId,
  resumeTarget,
  onClearResumeTarget,
  onJumpToEduCourse,
}: {
  industries: CatalogIndustry[];
  levels: CatalogLevel[];
  initialJobId?: string;
  initialCompanyId?: string;
  resumeTarget?: { sessionId: string; turnId: string; badgeAwarded?: boolean } | null;
  onClearResumeTarget?: () => void;
  onJumpToEduCourse: (courseId: string, sessionId: string, turnId: string) => void;
}) {
  const [sessions, setSessions] = useState<InterviewSession[]>([]);
  const [activeSession, setActiveSession] = useState<InterviewSession | null>(null);
  const [activeTurnIdx, setActiveTurnIdx] = useState(0);

  // Setup form state
  const [industry, setIndustry] = useState("SALES_RETAIL");
  const [roleTitle, setRoleTitle] = useState("Chuyên viên Kinh doanh B2B");
  const [level, setLevel] = useState("MID");
  const [questionCount, setQuestionCount] = useState(4);
  const [contextInfo, setContextInfo] = useState<{
    jobId: string | null;
    companyId: string | null;
    companyName: string | null;
  }>({ jobId: null, companyId: null, companyName: null });

  // Active turn interaction state
  const [answerDraft, setAnswerDraft] = useState("");
  const [answerMode, setAnswerMode] = useState<"text" | "voice">("voice");
  const [pendingVoiceMeta, setPendingVoiceMeta] = useState<VoiceMetaPayload | null>(null);
  const [autoSubmitVoice, setAutoSubmitVoice] = useState(false);

  // Interviewer Question TTS state (auto-prefers native Vietnamese voices)
  const [browserViVoices, setBrowserViVoices] = useState<BrowserViVoiceOption[]>([]);
  const [voiceCaps, setVoiceCaps] = useState<{
    hasNativeVietnameseCloudTts: boolean;
    cloudTtsAvailable: boolean;
    activeCloudTtsProvider: string;
  }>({
    hasNativeVietnameseCloudTts: false,
    cloudTtsAvailable: true,
    activeCloudTtsProvider: "openai",
  });
  const [ttsVoiceChoice, setTtsVoiceChoice] = useState<string>("cloud:female");
  const userPickedVoiceRef = useRef(false);
  const [ttsSpeed, setTtsSpeed] = useState(1.0);
  const [autoSpeakNext, setAutoSpeakNext] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [ttsLoading, setTtsLoading] = useState(false);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsUrlRef = useRef<string>("");
  const speakSessionRef = useRef(0);

  const [showFramework, setShowFramework] = useState(false);
  const [showSample, setShowSample] = useState(false);
  const [showBrief, setShowBrief] = useState(false);
  const [retryIntent, setRetryIntent] = useState(false);

  // Micro-lesson inline state
  const [microLessonOpen, setMicroLessonOpen] = useState(false);
  const [microQuizAns, setMicroQuizAns] = useState<Record<number, number>>({});
  const [microQuizResult, setMicroQuizResult] = useState<{
    passed: boolean;
    quizScore: number;
    correct: number;
    total: number;
    explanations: { index: number; correct: boolean; explanation: string }[];
    retryPromptHint: string;
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [voiceStopSignal, setVoiceStopSignal] = useState(0);

  const loadSessions = useCallback(async () => {
    try {
      const list = await accountRequest("interview/sessions");
      if (Array.isArray(list)) setSessions(list);
    } catch {
      // Guest or not signed in yet
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  // Discover native Vietnamese voices in browser + check server voice engine capabilities
  useEffect(() => {
    let mounted = true;
    fetch("/api/v1/interview/voice/config", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (!mounted || !cfg) return;
        setVoiceCaps({
          hasNativeVietnameseCloudTts: Boolean(cfg.hasNativeVietnameseCloudTts),
          cloudTtsAvailable: cfg.cloudTtsAvailable !== false,
          activeCloudTtsProvider: String(cfg.activeCloudTtsProvider || "openai"),
        });
      })
      .catch(() => {});

    const refreshVoices = () => {
      if (!mounted) return;
      setBrowserViVoices(discoverVietnameseBrowserVoices());
    };
    refreshVoices();
    const safetyTimer = window.setTimeout(refreshVoices, 450);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.addEventListener?.("voiceschanged", refreshVoices);
      return () => {
        mounted = false;
        window.clearTimeout(safetyTimer);
        window.speechSynthesis.removeEventListener?.(
          "voiceschanged",
          refreshVoices,
        );
      };
    }
    return () => {
      mounted = false;
      window.clearTimeout(safetyTimer);
    };
  }, []);

  // Default to direct browser Vietnamese voice first when available; otherwise use Gemini AI voice
  useEffect(() => {
    if (userPickedVoiceRef.current) return;
    const bestNative = browserViVoices.find((v) => v.isNeural) || browserViVoices[0];
    if (bestNative) {
      setTtsVoiceChoice(bestNative.id);
    } else if (voiceCaps.cloudTtsAvailable) {
      setTtsVoiceChoice("cloud:female");
    }
  }, [browserViVoices, voiceCaps]);

  // Prefill from ?jobId=...&companyId=...
  useEffect(() => {
    if (!initialJobId && !initialCompanyId) return;
    const qs = new URLSearchParams();
    if (initialJobId) qs.set("jobId", initialJobId);
    if (initialCompanyId) qs.set("companyId", initialCompanyId);
    fetch(`/api/v1/interview/context?${qs.toString()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((ctx) => {
        if (!ctx) return;
        setContextInfo({
          jobId: ctx.jobId || null,
          companyId: ctx.companyId || null,
          companyName: ctx.companyName || null,
        });
        if (ctx.industry) setIndustry(ctx.industry);
        if (ctx.level) setLevel(ctx.level);
        if (ctx.roleTitle) setRoleTitle(ctx.roleTitle);
      })
      .catch(() => {});
  }, [initialJobId, initialCompanyId]);

  const openSessionById = useCallback(
    async (sessionId: string, focusTurnId?: string, showReturnBanner = false) => {
      setBusy(true);
      setBusyLabel("Đang tải phiên luyện phỏng vấn…");
      setError("");
      try {
        const full: InterviewSession = await accountRequest(
          `interview/sessions/${sessionId}`,
        );
        setActiveSession(full);
        const turns = full.turns || [];
        let idx = 0;
        if (focusTurnId) {
          const foundIdx = turns.findIndex((t) => t.id === focusTurnId);
          if (foundIdx >= 0) idx = foundIdx;
        } else {
          const firstUnanswered = turns.findIndex((t) => t.score === null);
          idx = firstUnanswered >= 0 ? firstUnanswered : 0;
        }
        setActiveTurnIdx(idx);
        setAnswerDraft(turns[idx]?.userAnswer || "");
        setShowFramework(false);
        setShowSample(false);
        setMicroLessonOpen(false);
        setMicroQuizResult(null);
        setRetryIntent(showReturnBanner);
        if (showReturnBanner) {
          setNotice(
            "Bạn vừa hoàn thành bài học kỹ năng! Hãy thử trả lời lại câu hỏi này để kiểm chứng mức tăng điểm nhé.",
          );
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Không tải được phiên phỏng vấn.");
      } finally {
        setBusy(false);
        setBusyLabel("");
      }
    },
    [],
  );

  // Resume automatically when returning from Edu course
  useEffect(() => {
    if (resumeTarget?.sessionId) {
      void openSessionById(
        resumeTarget.sessionId,
        resumeTarget.turnId,
        Boolean(resumeTarget.badgeAwarded),
      );
      onClearResumeTarget?.();
    }
  }, [resumeTarget, openSessionById, onClearResumeTarget]);

  async function handleCreateSession(e: FormEvent) {
    e.preventDefault();
    if (!roleTitle.trim()) return;
    setBusy(true);
    setBusyLabel("Đang thiết kế bộ câu hỏi cá nhân hóa theo hồ sơ & cấp bậc…");
    setError("");
    setNotice("");
    try {
      const created: InterviewSession = await accountRequest(
        "interview/sessions",
        "POST",
        {
          jobId: contextInfo.jobId || undefined,
          companyId: contextInfo.companyId || undefined,
          industry,
          roleTitle: roleTitle.trim(),
          level,
          questionCount,
        },
      );
      setActiveSession(created);
      setActiveTurnIdx(0);
      setAnswerDraft("");
      setShowFramework(false);
      setShowSample(false);
      setMicroLessonOpen(false);
      setMicroQuizResult(null);
      setRetryIntent(false);
      await loadSessions();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không tạo được phiên phỏng vấn thử. Vui lòng đăng nhập và thử lại.",
      );
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }

  const turns = activeSession?.turns || [];
  const activeTurn = turns[activeTurnIdx] || null;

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

  useEffect(() => {
    return () => stopSpeaking();
  }, [stopSpeaking]);

  const speakWithBrowserVoice = useCallback(
    (cleanText: string, preferredVoiceURI?: string) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setSpeaking(false);
        return;
      }
      try {
        const sessionId = speakSessionRef.current;
        const allVoices = window.speechSynthesis.getVoices() || [];
        let chosenVoice: SpeechSynthesisVoice | undefined;
        if (preferredVoiceURI) {
          chosenVoice = allVoices.find((v) => v.voiceURI === preferredVoiceURI);
        }
        if (!chosenVoice) {
          const topVi = discoverVietnameseBrowserVoices()[0];
          if (topVi) {
            chosenVoice = allVoices.find((v) => v.voiceURI === topVi.voiceURI);
          }
        }

        // Split into natural Vietnamese sentences so Chrome/Edge never stall mid-paragraph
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
          utter.lang = chosenVoice?.lang || "vi-VN";
          if (chosenVoice) utter.voice = chosenVoice;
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

  const speakQuestionText = useCallback(
    async (text: string) => {
      const clean = String(text || "").trim();
      if (!clean) return;
      stopSpeaking();
      const sessionId = speakSessionRef.current;

      // Option 1: Direct Native Vietnamese Browser Voice (Hoài My / Nam Minh / Google Tiếng Việt)
      if (ttsVoiceChoice.startsWith("browser:")) {
        speakWithBrowserVoice(clean, ttsVoiceChoice.slice("browser:".length));
        return;
      }

      // Option 2: Server Cloud TTS (Azure Speech / FPT.AI / ElevenLabs / OpenAI with disk cache)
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
        // Fall through to native Vietnamese browser voice fallback
      }
      if (speakSessionRef.current !== sessionId) return;
      setTtsLoading(false);
      speakWithBrowserVoice(clean);
    },
    [ttsVoiceChoice, ttsSpeed, stopSpeaking, speakWithBrowserVoice],
  );

  function selectTurn(idx: number) {
    const next = turns[idx];
    if (!next) return;
    stopSpeaking();
    setVoiceStopSignal((n) => n + 1);
    setActiveTurnIdx(idx);
    setAnswerDraft(next.userAnswer || "");
    setPendingVoiceMeta(null);
    setShowFramework(false);
    setShowSample(false);
    setMicroLessonOpen(false);
    setMicroQuizAns({});
    setMicroQuizResult(null);
    setRetryIntent(false);
    setError("");
    setNotice("");
    if (autoSpeakNext) {
      void speakQuestionText(next.questionText);
    }
  }

  async function submitAnswerPayload(
    textToSubmit: string,
    modeOverride?: "VOICE" | "TEXT",
    voiceMetaOverride?: VoiceMetaPayload | null,
  ) {
    if (!activeSession || !activeTurn) return;
    setVoiceStopSignal((n) => n + 1);
    const clean = textToSubmit.trim();
    if (clean.length < 10) {
      setError("Hãy trình bày câu trả lời ít nhất 10 ký tự để hệ thống đánh giá chi tiết.");
      return;
    }
    stopSpeaking();
    setBusy(true);
    setBusyLabel("Đang chấm điểm theo thang đánh giá cấp bậc…");
    setError("");
    setNotice("");
    const effectiveVoiceMeta =
      voiceMetaOverride !== undefined ? voiceMetaOverride : pendingVoiceMeta;
    const effectiveMode =
      modeOverride || (effectiveVoiceMeta ? "VOICE" : "TEXT");
    try {
      const res = await accountRequest(
        `interview/sessions/${activeSession.id}/turns/${activeTurn.id}/answer`,
        "POST",
        {
          answer: clean,
          isRetryAfterEdu: retryIntent || Boolean(activeTurn.evaluation?.microLessonCompleted),
          inputMode: effectiveMode,
          ...(effectiveMode === "VOICE" && effectiveVoiceMeta
            ? { voiceMeta: effectiveVoiceMeta }
            : {}),
        },
      );
      if (res?.session) {
        setActiveSession(res.session);
      }
      setRetryIntent(false);
      setShowSample(false);
      setPendingVoiceMeta(null);
      const updatedTurn: InterviewTurn | undefined = res?.turn;
      const prevScore = updatedTurn?.evaluation?.previousScore;
      const prevVoice = updatedTurn?.evaluation?.previousVoiceMetrics;
      const currVoice = updatedTurn?.evaluation?.voiceMetrics;
      if (
        typeof prevScore === "number" &&
        typeof updatedTurn?.score === "number" &&
        updatedTurn.score > prevScore
      ) {
        const fillerMsg =
          prevVoice && currVoice && currVoice.fillerCount < prevVoice.fillerCount
            ? ` · Từ đệm giảm ${prevVoice.fillerCount} → ${currVoice.fillerCount} lần!`
            : "";
        setNotice(
          `Tuyệt vời! Điểm câu này đã tăng từ ${prevScore} lên ${updatedTurn.score} (+${updatedTurn.score - prevScore} điểm)${fillerMsg}`,
        );
      }
      await loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể chấm điểm lúc này.");
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }

  async function handleSubmitAnswer(e: FormEvent) {
    e.preventDefault();
    await submitAnswerPayload(answerDraft);
  }

  async function handleOpenMicroLesson() {
    if (!activeSession || !activeTurn) return;
    if (activeTurn.evaluation?.microLesson) {
      setMicroLessonOpen((v) => !v);
      return;
    }
    setBusy(true);
    setBusyLabel("Đang tạo bài học nhanh 5 phút lấp đúng lỗ hổng vừa gặp…");
    setError("");
    try {
      const res = await accountRequest(
        `interview/sessions/${activeSession.id}/turns/${activeTurn.id}/micro-lesson`,
        "POST",
        {},
      );
      if (res?.microLesson) {
        setActiveSession((prev) => {
          if (!prev?.turns) return prev;
          return {
            ...prev,
            turns: prev.turns.map((t) =>
              t.id === activeTurn.id
                ? {
                    ...t,
                    evaluation: {
                      ...(t.evaluation || {}),
                      microLesson: res.microLesson,
                    },
                  }
                : t,
            ),
          };
        });
        setMicroQuizAns({});
        setMicroQuizResult(null);
        setMicroLessonOpen(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chưa thể tạo bài học nhanh.");
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }

  async function handleSubmitMicroQuiz(lesson: MicroLesson) {
    if (!activeSession || !activeTurn) return;
    setBusy(true);
    setBusyLabel("Đang chấm bài kiểm tra nhanh…");
    setError("");
    try {
      const answersArr = lesson.quiz.map((_, i) => microQuizAns[i] ?? -1);
      const res = await accountRequest(
        `interview/sessions/${activeSession.id}/turns/${activeTurn.id}/complete-micro-lesson`,
        "POST",
        { answers: answersArr },
      );
      setMicroQuizResult(res);
      if (res?.passed) {
        setActiveSession((prev) => {
          if (!prev?.turns) return prev;
          return {
            ...prev,
            turns: prev.turns.map((t) =>
              t.id === activeTurn.id
                ? {
                    ...t,
                    evaluation: {
                      ...(t.evaluation || {}),
                      microLessonCompleted: true,
                      microLessonScore: res.quizScore,
                    },
                  }
                : t,
            ),
          };
        });
        setRetryIntent(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể nộp bài kiểm tra nhanh.");
    } finally {
      setBusy(false);
      setBusyLabel("");
    }
  }

  // ============================================================================
  // VIEW 1: SETUP NEW MOCK INTERVIEW + RECENT SESSIONS
  // ============================================================================
  if (!activeSession) {
    return (
      <div className="mock-wrap">
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}

        <section className="mock-setup-card">
          <div className="mock-setup-head">
            <div>
              <span className="rag-chip">
                <Sparkle size={14} weight="fill" /> Phỏng vấn thử cá nhân hóa
              </span>
              <h2>Luyện trả lời & Chấm điểm theo đúng cấp bậc</h2>
              <p>
                Hệ thống tự đối chiếu hồ sơ của bạn với vị trí mục tiêu, chấm điểm theo 4 tiêu
                chí và gợi ý ngay bài học 5 phút hoặc khóa kỹ năng để bạn luyện lại tăng điểm.
              </p>
            </div>
          </div>

          {contextInfo.companyName && (
            <div className="mock-context-banner">
              <CheckCircle size={17} weight="fill" />
              <span>
                Đang chuẩn bị phỏng vấn vào <strong>{contextInfo.companyName}</strong>
                {roleTitle ? ` · Vị trí: ${roleTitle}` : ""} (đã tự động gắn thông tin công ty).
              </span>
            </div>
          )}

          <form className="mock-setup-form" onSubmit={handleCreateSession}>
            <div className="mock-form-grid">
              <label>
                <span>Nhóm ngành nghề</span>
                <select value={industry} onChange={(e) => setIndustry(e.target.value)}>
                  {industries.map((ind) => (
                    <option key={ind.code} value={ind.code}>
                      {ind.label}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span>Vị trí ứng tuyển mục tiêu *</span>
                <input
                  required
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  placeholder="VD: Chuyên viên Kinh doanh B2B, Kế toán tổng hợp, Quản lý Marketing…"
                />
              </label>

              <label>
                <span>Cấp bậc ứng tuyển</span>
                <select value={level} onChange={(e) => setLevel(e.target.value)}>
                  {levels.map((lvl) => (
                    <option key={lvl.code} value={lvl.code}>
                      {lvl.label} ({lvl.yearsHint})
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span>Độ dài buổi phỏng vấn thử</span>
                <select
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                >
                  <option value={4}>Nhanh · 4 câu hỏi (~15 phút)</option>
                  <option value={6}>Tiêu chuẩn · 6 câu hỏi (~25 phút)</option>
                  <option value={8}>Chuyên sâu · 8 câu hỏi (~35 phút)</option>
                </select>
              </label>
            </div>

            <div className="mock-setup-actions">
              <small>
                Dữ liệu cá nhân (SĐT, email, CCCD) được tự động ẩn trước khi chấm điểm.
              </small>
              <button type="submit" className="mock-primary-btn" disabled={busy}>
                <PlayCircle size={18} weight="fill" />{" "}
                {busy ? busyLabel || "Đang khởi tạo…" : "Bắt đầu phỏng vấn thử"}
              </button>
            </div>
          </form>
        </section>

        {sessions.length > 0 && (
          <section className="mock-history-card">
            <div className="mock-history-head">
              <h3>Phiên phỏng vấn thử gần đây ({sessions.length})</h3>
              <span>Bấm vào bất kỳ phiên nào để xem nhận xét hoặc luyện lại điểm yếu</span>
            </div>
            <div className="mock-history-list">
              {sessions.map((s) => (
                <article key={s.id} className="mock-history-item">
                  <div>
                    <strong>
                      {s.roleTitle}
                      {s.companyName ? ` · ${s.companyName}` : ""}
                    </strong>
                    <div className="mock-history-meta">
                      <span>{LEVEL_LABELS[s.level] || s.level}</span>
                      <span>
                        Đã trả lời {s.answeredCount}/{s.totalTurns} câu
                      </span>
                      <span>{new Date(s.createdAt).toLocaleDateString("vi-VN")}</span>
                    </div>
                  </div>
                  <div className="mock-history-right">
                    {s.overallScore !== null ? (
                      <span
                        className={`mock-score-pill ${
                          s.overallScore >= 83
                            ? "is-exceeds"
                            : s.overallScore >= 60
                              ? "is-meets"
                              : "is-below"
                        }`}
                      >
                        {s.overallScore}/100
                      </span>
                    ) : (
                      <span className="mock-score-pill">Chưa chấm</span>
                    )}
                    <button
                      type="button"
                      className="ciq-toggle-btn"
                      disabled={busy}
                      onClick={() => void openSessionById(s.id)}
                    >
                      {s.status === "COMPLETED" ? "Xem & Luyện lại" : "Tiếp tục"} →
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  // ============================================================================
  // VIEW 2: ACTIVE INTERVIEW STUDIO (TURN ANSWERING + RUBRIC + MICRO-LESSON)
  // ============================================================================
  const evalData = activeTurn?.evaluation || null;
  const isScored = typeof activeTurn?.score === "number";
  const prevScore = typeof evalData?.previousScore === "number" ? evalData.previousScore : null;
  const scoreDelta =
    isScored && prevScore !== null ? Number(activeTurn?.score) - prevScore : null;
  const bandMeta = activeTurn?.band ? BAND_LABELS[activeTurn.band] : null;
  const microLesson = evalData?.microLesson || null;

  return (
    <div className="mock-wrap">
      <div className="mock-session-bar">
        <div className="mock-session-title">
          <button
            type="button"
            className="ciq-toggle-btn"
            onClick={() => {
              setActiveSession(null);
              setNotice("");
              setError("");
            }}
          >
            <ArrowLeft size={14} /> Phiên khác
          </button>
          <div>
            <h2>
              {activeSession.roleTitle}
              {activeSession.companyName ? ` · ${activeSession.companyName}` : ""}
            </h2>
            <p>
              Cấp bậc: <strong>{LEVEL_LABELS[activeSession.level] || activeSession.level}</strong> ·
              Tiến độ: <strong>{activeSession.answeredCount}/{activeSession.totalTurns} câu</strong>
            </p>
          </div>
        </div>
        <div className="mock-session-stats">
          {activeSession.overallScore !== null && (
            <span
              className={`mock-score-pill ${
                activeSession.overallScore >= 83
                  ? "is-exceeds"
                  : activeSession.overallScore >= 60
                    ? "is-meets"
                    : "is-below"
              }`}
            >
              Điểm TB: {activeSession.overallScore}/100
            </span>
          )}
          {activeSession.brief?.keyPoints && activeSession.brief.keyPoints.length > 0 && (
            <button
              type="button"
              className="ciq-toggle-btn"
              onClick={() => setShowBrief((v) => !v)}
            >
              <BookOpen size={14} /> {showBrief ? "Ẩn tóm tắt công ty" : "Tóm tắt 3 phút công ty"}
            </button>
          )}
        </div>
      </div>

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

      {showBrief && activeSession.brief?.keyPoints && (
        <section className="mock-brief-drawer">
          <h3>Tóm tắt nhanh trước khi trả lời về {activeSession.brief.companyName}</h3>
          <div className="mock-brief-grid">
            {activeSession.brief.keyPoints.map((kp, i) => (
              <div key={i} className="ciq-info-block">
                <strong>{kp.label}</strong>
                <p>{kp.detail}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {activeSession.brief?.readinessFocus && activeSession.brief.readinessFocus.length > 0 && (
        <div className="mock-focus-strip">
          <strong>Trọng tâm đánh giá buổi này:</strong>
          <ul>
            {activeSession.brief.readinessFocus.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Question Navigator Pills */}
      <div className="mock-nav-pills" role="tablist" aria-label="Danh sách câu hỏi trong phiên">
        {turns.map((t, idx) => {
          const active = idx === activeTurnIdx;
          const tone =
            typeof t.score === "number"
              ? t.score >= 83
                ? "is-exceeds"
                : t.score >= 60
                  ? "is-meets"
                  : "is-below"
              : "";
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`mock-nav-pill ${active ? "is-active" : ""} ${tone}`}
              onClick={() => selectTurn(idx)}
            >
              Câu {t.turnOrder}
              {typeof t.score === "number" ? ` · ${t.score}đ` : ""}
            </button>
          );
        })}
      </div>

      {activeTurn && (
        <section className="mock-turn-card">
          <div className="aic-question-head">
            <h3 className="mock-question-text">{activeTurn.questionText}</h3>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              {activeTurn.isRetryAfterEdu && (
                <span className="ciq-badge is-level">Đã luyện lại</span>
              )}
              <span className="aic-counter">
                Câu {activeTurn.turnOrder}/{turns.length}
              </span>
            </div>
          </div>

          {/* INTERVIEWER QUESTION AUDIO + HINT BAR */}
          <div className="voice-tts-bar" aria-label="Nghe câu hỏi và gợi ý">
            <div className="voice-tts-left">
              <button
                type="button"
                className={`ciq-toggle-btn voice-tts-btn ${speaking ? "is-speaking" : ""}`}
                disabled={ttsLoading}
                onClick={() =>
                  speaking
                    ? stopSpeaking()
                    : void speakQuestionText(activeTurn.questionText)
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
                {voiceCaps.cloudTtsAvailable && (
                  <optgroup label="Giọng AI Gemini">
                    <option value="cloud:female">Giọng Nữ AI Gemini</option>
                    <option value="cloud:male">Giọng Nam AI Gemini</option>
                  </optgroup>
                )}
              </select>
              <select
                aria-label="Chọn tốc độ đọc câu hỏi"
                className="voice-mini-select"
                value={ttsSpeed}
                onChange={(e) => setTtsSpeed(Number(e.target.value))}
              >
                <option value={0.9}>0.9x</option>
                <option value={1.0}>1.0x</option>
                <option value={1.15}>1.15x</option>
              </select>
              <label className="voice-auto-check">
                <input
                  type="checkbox"
                  checked={autoSpeakNext}
                  onChange={(e) => setAutoSpeakNext(e.target.checked)}
                />
                <span>Tự đọc câu sau</span>
              </label>
            </div>
          </div>

          {evalData?.cvGapReason && (
            <div className="mock-cv-gap-note">
              <Sparkle size={15} weight="fill" style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Gắn với hồ sơ/JD:</strong> {evalData.cvGapReason}
              </div>
            </div>
          )}

          {showFramework && (
            <div className="ciq-info-block" style={{ marginBottom: 14 }}>
              <strong>Ý định người phỏng vấn:</strong> {activeTurn.whyAsked}
              <p style={{ marginTop: 6 }}>
                <strong>Khung triển khai:</strong> {activeTurn.answerFramework}
              </p>
            </div>
          )}

          <form onSubmit={handleSubmitAnswer} className="mock-answer-form aic-unified-composer">
            <VoiceRecorder
              key={`${activeTurn.id}-${retryIntent ? "retry" : "base"}`}
              industry={activeSession.industry}
              level={activeSession.level}
              skillTag={activeTurn.skillTag}
              disabled={busy}
              stopSignal={voiceStopSignal}
              onBeforeRecord={stopSpeaking}
              onLiveTranscript={(liveText) => setAnswerDraft(liveText)}
              onSwitchToText={() => {
                document.getElementById("mock-answer-input")?.focus();
              }}
              onTranscribed={({ transcript, voiceMeta }) => {
                setAnswerDraft(transcript);
                setPendingVoiceMeta(voiceMeta);
                setError("");
                if (autoSubmitVoice && transcript.trim().length >= 10) {
                  void submitAnswerPayload(transcript, "VOICE", voiceMeta);
                }
              }}
            />
            <textarea
              id="mock-answer-input"
              rows={6}
              value={answerDraft}
              onChange={(e) => setAnswerDraft(e.target.value)}
              placeholder={
                retryIntent
                  ? "Nhập hoặc nói lại câu trả lời cải thiện (bổ sung cấu trúc & số liệu vừa học)…"
                  : "Nhập câu trả lời của bạn vào đây, hoặc bấm nút nói phía trên để ghi âm trực tiếp…"
              }
              maxLength={4000}
            />
            <div className="mock-answer-actions">
              <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                <small>{answerDraft.trim().length} / 4.000 ký tự</small>
                <label className="voice-auto-check">
                  <input
                    type="checkbox"
                    checked={autoSubmitVoice}
                    onChange={(e) => setAutoSubmitVoice(e.target.checked)}
                  />
                  <span>Tự chấm sau khi nói xong</span>
                </label>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="submit"
                  className="mock-primary-btn"
                  disabled={busy || answerDraft.trim().length < 10}
                >
                  <PaperPlaneRight size={16} />{" "}
                  {busy
                    ? busyLabel || "Đang xử lý…"
                    : isScored
                      ? "Nộp & Chấm lại"
                      : "Gửi chấm điểm"}
                </button>
                {activeTurnIdx < turns.length - 1 && (
                  <button
                    type="button"
                    className="ciq-toggle-btn"
                    onClick={() => selectTurn(activeTurnIdx + 1)}
                  >
                    Câu tiếp theo <ArrowRight size={14} />
                  </button>
                )}
              </div>
            </div>
          </form>

          {/* EVALUATION RESULT PANEL */}
          {isScored && evalData && (
            <div className="mock-eval-panel" role="region" aria-live="polite">
              <div className="mock-eval-head">
                <div className="mock-score-hero">
                  <div className={`mock-score-circle ${bandMeta?.cls || ""}`}>
                    <strong>{activeTurn.score}</strong>
                    <span>/100</span>
                  </div>
                  <div>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <span className={`mock-band-tag ${bandMeta?.cls || ""}`}>
                        {bandMeta?.label || activeTurn.band}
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
                      Đánh giá theo thang chuẩn cấp bậc{" "}
                      <strong>{LEVEL_LABELS[activeSession.level] || activeSession.level}</strong>
                    </p>
                  </div>
                </div>

                {evalData.injectionAttempt && (
                  <div className="mock-jailbreak-alert">
                    <WarningCircle size={16} weight="fill" /> Phát hiện nội dung cố tác động thang
                    chấm — hệ thống chỉ đánh giá dựa trên lập luận chuyên môn thực tế.
                  </div>
                )}
              </div>

              {evalData.dimensionScores && (
                <div className="mock-dim-grid">
                  {[
                    ["Đúng trọng tâm", evalData.dimensionScores.relevance],
                    ["Cấu trúc rõ ràng", evalData.dimensionScores.structureClarity],
                    ["Độ sâu cấp bậc", evalData.dimensionScores.levelDepth],
                    ["Số liệu & dẫn chứng", evalData.dimensionScores.evidenceMetrics],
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

              {/* VOICE DELIVERY ANALYTICS CARD (CHẶNG V3) */}
              {evalData.inputMode === "VOICE" && evalData.voiceMetrics && (
                <div className="voice-delivery-card" aria-label="Đánh giá phong thái trình bày bằng giọng nói">
                  <div className="voice-delivery-head">
                    <div>
                      <span className="rag-chip">
                        <Microphone size={13} weight="fill" /> Phong thái trình bày bằng giọng nói
                      </span>
                      <h4>
                        Điểm phong thái: <strong>{evalData.voiceMetrics.deliveryScore}/100</strong>
                      </h4>
                    </div>
                    {evalData.previousVoiceMetrics && (
                      <div className="voice-delta-row">
                        {evalData.voiceMetrics.deliveryScore >
                          evalData.previousVoiceMetrics.deliveryScore && (
                          <span className="mock-delta-pill is-up">
                            <TrendUp size={13} /> Phong thái +
                            {evalData.voiceMetrics.deliveryScore -
                              evalData.previousVoiceMetrics.deliveryScore}{" "}
                            điểm
                          </span>
                        )}
                        {evalData.voiceMetrics.fillerCount <
                          evalData.previousVoiceMetrics.fillerCount && (
                          <span className="mock-delta-pill is-up">
                            Từ đệm giảm {evalData.previousVoiceMetrics.fillerCount} →{" "}
                            {evalData.voiceMetrics.fillerCount} lần
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="voice-metrics-grid">
                    <div className="voice-metric-cell">
                      <span>Tốc độ nói</span>
                      <strong>{evalData.voiceMetrics.wpm} từ/phút</strong>
                      <small
                        className={
                          evalData.voiceMetrics.wpmBand === "IDEAL"
                            ? "is-good"
                            : "is-warn"
                        }
                      >
                        {evalData.voiceMetrics.wpmBand === "IDEAL"
                          ? "Lý tưởng (95–165)"
                          : evalData.voiceMetrics.wpmBand === "FAST"
                            ? "Hơi nhanh"
                            : "Hơi chậm"}
                      </small>
                    </div>
                    <div className="voice-metric-cell">
                      <span>Từ đệm tiếng Việt</span>
                      <strong>{evalData.voiceMetrics.fillerCount} lần</strong>
                      <small
                        className={
                          evalData.voiceMetrics.fillerCount <= 2 ? "is-good" : "is-warn"
                        }
                      >
                        Tỷ lệ {evalData.voiceMetrics.fillerRate}% số từ
                      </small>
                    </div>
                    <div className="voice-metric-cell">
                      <span>Thời lượng trả lời</span>
                      <strong>{Math.round(evalData.voiceMetrics.durationSec)} giây</strong>
                      <small
                        className={
                          evalData.voiceMetrics.durationBand === "IDEAL"
                            ? "is-good"
                            : "is-warn"
                        }
                      >
                        {evalData.voiceMetrics.durationBand === "IDEAL"
                          ? "Độ dài hợp lý"
                          : evalData.voiceMetrics.durationBand === "TOO_SHORT"
                            ? "Hơi ngắn"
                            : "Khá dài"}
                      </small>
                    </div>
                    <div className="voice-metric-cell">
                      <span>Ngập ngừng dài (&gt;1,5s)</span>
                      <strong>{evalData.voiceMetrics.pauseCount} lần</strong>
                      <small
                        className={
                          evalData.voiceMetrics.pauseCount <= 2 ? "is-good" : "is-warn"
                        }
                      >
                        {evalData.voiceMetrics.pauseCount <= 2 ? "Mạch lạc" : "Cần trôi chảy hơn"}
                      </small>
                    </div>
                  </div>

                  {evalData.voiceMetrics.topFillers.length > 0 && (
                    <div className="voice-filler-chips">
                      <span>Từ đệm lặp lại:</span>
                      {evalData.voiceMetrics.topFillers.map((f) => (
                        <span key={f.word} className="voice-filler-pill">
                          “{f.word}” ×{f.count}
                        </span>
                      ))}
                    </div>
                  )}

                  {evalData.voiceMetrics.deliveryFeedback.length > 0 && (
                    <ul className="mock-clean-list voice-fb-list">
                      {evalData.voiceMetrics.deliveryFeedback.map((fb, idx) => (
                        <li key={idx}>{fb}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="mock-fb-grid">
                <div className="ciq-rubric-cell is-exceeds">
                  <strong>Điểm bạn làm tốt</strong>
                  <ul className="mock-clean-list">
                    {(evalData.strengths || []).map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
                <div className="ciq-rubric-cell is-below">
                  <strong>Điểm còn thiếu so với cấp bậc</strong>
                  <ul className="mock-clean-list">
                    {(evalData.gaps || []).map((g, i) => (
                      <li key={i}>{g}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {evalData.actionableTips && evalData.actionableTips.length > 0 && (
                <div className="ciq-info-block">
                  <strong>Cách sửa ngay trong lần trả lời tới</strong>
                  <ul className="mock-clean-list">
                    {evalData.actionableTips.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}

              {evalData.improvedSampleAnswer && (
                <div>
                  <button
                    type="button"
                    className="ciq-toggle-btn"
                    onClick={() => setShowSample((v) => !v)}
                  >
                    {showSample ? <CaretUp size={14} /> : <CaretDown size={14} />}
                    {showSample ? "Ẩn bản diễn đạt tham khảo" : "Xem bản diễn đạt nâng cấp tham khảo"}
                  </button>
                  {showSample && (
                    <div className="mock-sample-box">
                      <p>{evalData.improvedSampleAnswer}</p>
                      <small>
                        Mẹo: Thay các phần trong ngoặc vuông [X% / Y] bằng số liệu thực tế của chính
                        bạn.
                      </small>
                    </div>
                  )}
                </div>
              )}

              {/* CLOSED-LOOP EDU BRIDGE CARD */}
              {(Number(activeTurn.score) < 75 || evalData.recommendedEdu?.needed) && (
                <div className="mock-edu-bridge">
                  <div className="mock-edu-bridge-head">
                    <div>
                      <strong>
                        <Lightning size={16} weight="fill" /> Học bù trúng đích để nâng điểm câu
                        này ngay
                      </strong>
                      <p>
                        Lỗ hổng kỹ năng phát hiện:{" "}
                        <strong>
                          {evalData.recommendedEdu?.skillTag || activeTurn.skillTag}
                        </strong>
                        . Học nhanh 5 phút tại chỗ hoặc học khóa chuẩn để nhận Huy hiệu Kỹ năng rồi
                        quay lại luyện lại!
                      </p>
                    </div>
                  </div>
                  <div className="mock-edu-bridge-actions">
                    <button
                      type="button"
                      className="mock-primary-btn"
                      disabled={busy}
                      onClick={() => void handleOpenMicroLesson()}
                    >
                      <Lightning size={16} weight="fill" />{" "}
                      {microLesson
                        ? microLessonOpen
                          ? "Ẩn bài học nhanh 5 phút"
                          : "Mở bài học nhanh 5 phút"
                        : "Học nhanh 5 phút ngay tại đây"}
                    </button>

                    {activeTurn.recommendedCourse && (
                      <button
                        type="button"
                        className="ciq-edu-jump-btn"
                        onClick={() =>
                          onJumpToEduCourse(
                            activeTurn.recommendedCourse!.id,
                            activeSession.id,
                            activeTurn.id,
                          )
                        }
                      >
                        <GraduationCap size={16} /> Học khóa chuẩn:{" "}
                        {activeTurn.recommendedCourse.title} (
                        {activeTurn.recommendedCourse.durationMinutes} phút) →
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* INLINE 5-MINUTE MICRO-LESSON PLAYER */}
              {microLessonOpen && microLesson && (
                <section className="mock-micro-lesson">
                  <div className="mock-micro-head">
                    <span className="rag-chip">
                      <Lightning size={13} weight="fill" /> Bài học nhanh ·{" "}
                      {microLesson.durationMinutes} phút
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
                      <strong>Cách xử lý đạt chuẩn cấp bậc</strong>
                      <p>{microLesson.industryExample.goodApproach}</p>
                    </div>
                  </div>

                  <div className="mock-micro-quiz">
                    <strong>Kiểm tra nhanh 3 câu để mở khóa luyện lại:</strong>
                    {microLesson.quiz.map((q, qIdx) => {
                      const graded = microQuizResult?.explanations?.find((e) => e.index === qIdx);
                      return (
                        <fieldset key={qIdx} className="edu-quiz-question">
                          <legend>
                            Câu {qIdx + 1}: {q.question}
                          </legend>
                          {q.options.map((opt, oIdx) => (
                            <label key={oIdx} className="edu-quiz-option">
                              <input
                                type="radio"
                                name={`micro-q-${qIdx}`}
                                checked={microQuizAns[qIdx] === oIdx}
                                onChange={() =>
                                  setMicroQuizAns((prev) => ({ ...prev, [qIdx]: oIdx }))
                                }
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                          {graded && (
                            <p
                              className={`mock-quiz-explain ${graded.correct ? "is-ok" : "is-bad"}`}
                            >
                              {graded.correct ? "Chính xác: " : "Gợi ý: "}
                              {graded.explanation}
                            </p>
                          )}
                        </fieldset>
                      );
                    })}

                    <div className="mock-edu-bridge-actions">
                      <button
                        type="button"
                        className="mock-primary-btn"
                        disabled={busy}
                        onClick={() => void handleSubmitMicroQuiz(microLesson)}
                      >
                        {busy ? "Đang chấm…" : "Kiểm tra kết quả bài học nhanh"}
                      </button>

                      {microQuizResult?.passed && (
                        <button
                          type="button"
                          className="ciq-edu-jump-btn"
                          onClick={() => {
                            setMicroLessonOpen(false);
                            setRetryIntent(true);
                            setNotice(
                              `Bạn đạt ${microQuizResult.quizScore}%! Gợi ý khi trả lời lại: ${microLesson.retryPromptHint}`,
                            );
                            document
                              .getElementById("mock-answer-input")
                              ?.scrollIntoView({ behavior: "smooth", block: "center" });
                          }}
                        >
                          <CheckCircle size={15} weight="fill" /> Đạt {microQuizResult.quizScore}% ·
                          Quay lại trả lời lại câu này →
                        </button>
                      )}
                    </div>
                  </div>
                </section>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
