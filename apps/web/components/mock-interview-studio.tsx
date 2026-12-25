"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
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
import { formatDotNumber } from "../lib/format";
import {
  VoiceRecorder,
  type VoiceMetaPayload,
  type VoiceMetricsData,
} from "./voice-recorder";
import {
  DEFAULT_COMPANION_STATE,
  DEFAULT_STYLE_PACKS,
  playCompanionSound,
  type CoachPersona,
  type CompanionMood,
  type CompanionState,
  type MascotStylePackConfig,
  type UserUsageSummary,
} from "../lib/ai-companion";
import {
  AiCompanionStage,
  type CompanionRewardToast,
} from "./ai-companion-stage";
import { AiVideoCallStage } from "./ai-video-call-stage";
import {
  PipelinedSpeechPlayer,
  prefetchInterviewTts,
} from "../lib/tts-pipeline";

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
    if (/namminh/i.test(lower)) {
      label = "Giọng Nam Việt tự nhiên (Nam Minh)";
      isNeural = true;
      priority = 110;
    } else if (/google\s*ti[eế]ng\s*vi[eệ]t|google.*viet/i.test(lower)) {
      label = "Giọng Việt tự nhiên (Google Tiếng Việt)";
      isNeural = true;
      priority = 85;
    } else if (/natural|online|neural/i.test(lower) && !/hoaimy/i.test(lower)) {
      label = `Giọng Việt tự nhiên (${name.replace(/\s*-\s*Vietnamese.*$/i, "").trim()})`;
      isNeural = true;
      priority = 80;
    } else if (/hoaimy/i.test(lower)) {
      label = "Giọng Việt trình duyệt (dự phòng)";
      isNeural = true;
      priority = 40;
    } else if (/linh|an\b|my\b/i.test(lower)) {
      label = `Giọng Việt hệ thống (${name.replace(/\s*-\s*Vietnamese.*$/i, "").trim()})`;
      priority = 30;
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
  companion: propCompanion,
  stylePacks: propStylePacks,
  usageSummary,
  onToggleSound,
  onSelectPersona,
  onCompanionSync,
  onRefreshUsage,
}: {
  industries: CatalogIndustry[];
  levels: CatalogLevel[];
  initialJobId?: string;
  initialCompanyId?: string;
  resumeTarget?: { sessionId: string; turnId: string; badgeAwarded?: boolean } | null;
  onClearResumeTarget?: () => void;
  onJumpToEduCourse: (courseId: string, sessionId: string, turnId: string) => void;
  companion?: CompanionState;
  stylePacks?: Record<CoachPersona, MascotStylePackConfig>;
  usageSummary?: UserUsageSummary | null;
  onToggleSound?: () => void;
  onSelectPersona?: (next: CoachPersona) => void;
  onCompanionSync?: (next: CompanionState) => void;
  onRefreshUsage?: () => void;
}) {
  const [localCompanion, setLocalCompanion] = useState<CompanionState>(
    propCompanion || DEFAULT_COMPANION_STATE,
  );
  const [localStylePacks, setLocalStylePacks] = useState<
    Record<CoachPersona, MascotStylePackConfig>
  >(propStylePacks || DEFAULT_STYLE_PACKS);
  const companion = propCompanion || localCompanion;
  const stylePacks = propStylePacks || localStylePacks;
  const [isMicListening, setIsMicListening] = useState(false);
  const [micPonderPhase, setMicPonderPhase] = useState(false);
  const [micEnergy, setMicEnergy] = useState(0);
  const [mouthLevel, setMouthLevel] = useState(0);
  const [jawOpen, setJawOpen] = useState(0);
  const [mouthWidth, setMouthWidth] = useState(0);
  const [wordProgress, setWordProgress] = useState(1);
  const [ttfaLabel, setTtfaLabel] = useState("");
  const ttsPlayerRef = useRef<PipelinedSpeechPlayer | null>(null);
  const [customBubble, setCustomBubble] = useState("");
  const [rewardToast, setRewardToast] = useState<CompanionRewardToast | null>(null);

  useEffect(() => {
    if (propCompanion) return;
    accountRequest("ai-companion/me")
      .then((res) => {
        if (res?.companion) setLocalCompanion(res.companion as CompanionState);
        if (res?.stylePacks) {
          setLocalStylePacks(res.stylePacks as Record<CoachPersona, MascotStylePackConfig>);
        }
      })
      .catch(() => {});
  }, [propCompanion]);

  const handleStyleSelect = useCallback(
    (next: CoachPersona) => {
      if (onSelectPersona) {
        onSelectPersona(next);
      } else {
        setLocalCompanion((prev) => ({ ...prev, coachPersona: next }));
        void accountRequest("ai-companion/customize", "PUT", {
          coachPersona: next,
        }).catch(() => {});
      }
      setCustomBubble(
        next === "strict"
          ? "Chế độ Thực chiến sắc sảo đã bật — chuẩn bị bảo vệ từng con số của bạn nhé!"
          : next === "concise"
            ? "Chế độ HR Director nhanh gọn — trình bày đúng trọng tâm theo khung STAR nhé!"
            : "Chế độ Thân thiện khích lệ — cùng phỏng vấn thử thật tự nhiên nào!",
      );
    },
    [onSelectPersona],
  );

  const handleSoundToggle = useCallback(() => {
    if (onToggleSound) {
      onToggleSound();
    } else {
      const nextSound = !localCompanion.soundEnabled;
      setLocalCompanion((prev) => ({ ...prev, soundEnabled: nextSound }));
      void accountRequest("ai-companion/customize", "PUT", {
        soundEnabled: nextSound,
      }).catch(() => {});
    }
  }, [onToggleSound, localCompanion.soundEnabled]);

  const handleMockRecordingState = useCallback((recording: boolean, energy: number) => {
    setIsMicListening(recording);
    setMicEnergy(energy);
  }, []);
  const [sessions, setSessions] = useState<InterviewSession[]>([]);
  const [activeSession, setActiveSession] = useState<InterviewSession | null>(null);
  const [activeTurnIdx, setActiveTurnIdx] = useState(0);

  // Setup form state
  const [industry, setIndustry] = useState("SALES_RETAIL");
  const [roleTitle, setRoleTitle] = useState("Chuyên viên Kinh doanh B2B");
  const [level, setLevel] = useState("MID");
  const [questionCount, setQuestionCount] = useState(4);
  const [setupMode, setSetupMode] = useState<"ai" | "manual">("ai");
  const [manualQuestionsText, setManualQuestionsText] = useState("");
  const [manualStructured, setManualStructured] = useState<Array<Record<string, any>>>([]);
  const [azotaUploading, setAzotaUploading] = useState(false);
  const [azotaInfo, setAzotaInfo] = useState("");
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
  const [ttsVoiceChoice, setTtsVoiceChoice] = useState<string>("cloud:male");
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

  const customTipTimerRef = useRef<number | null>(null);
  const showTemporaryTip = useCallback((tip: string) => {
    setCustomBubble(tip);
    if (customTipTimerRef.current) window.clearTimeout(customTipTimerRef.current);
    customTipTimerRef.current = window.setTimeout(() => {
      setCustomBubble("");
    }, 5200);
  }, []);

  useEffect(() => {
    return () => {
      if (customTipTimerRef.current) window.clearTimeout(customTipTimerRef.current);
    };
  }, []);

  // Prefer Miu Công Sở Cloud Male AI voice first; fallback to browser Vietnamese voice if offline
  useEffect(() => {
    if (userPickedVoiceRef.current) return;
    if (voiceCaps.cloudTtsAvailable) {
      setTtsVoiceChoice("cloud:male");
      return;
    }
    const bestNative = browserViVoices.find((v) => v.isNeural) || browserViVoices[0];
    if (bestNative) {
      setTtsVoiceChoice(bestNative.id);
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

  async function handleManualAzotaUpload(file: File | null) {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setError("File bộ đề cần nhỏ hơn 3 MB (.docx hoặc .txt).");
      return;
    }
    setAzotaUploading(true);
    setError("");
    setAzotaInfo("");
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Không đọc được file từ máy."));
        reader.readAsDataURL(file);
      });
      const res = await accountRequest("interview/import-azota", "POST", {
        fileName: file.name,
        contentBase64: dataUrl,
      });
      const qs = Array.isArray(res?.questions) ? res.questions.slice(0, 20) : [];
      if (!qs.length) {
        setError("Không tìm thấy câu hỏi nào trong file. Hãy tải File mẫu Word (.docx) để xem định dạng.");
        return;
      }
      setManualStructured(qs);
      setManualQuestionsText(
        qs
          .map((q: Record<string, any>, idx: number) => `${idx + 1}. ${String(q.questionText || "")}`)
          .join("\n"),
      );
      setAzotaInfo(
        `Đã nhận diện ${qs.length} câu từ "${file.name}" (${Number(res?.mcqCount || 0)} trắc nghiệm · ${Number(res?.essayCount || 0)} tự luận/hỏi đáp).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể đọc file đề tải lên.");
    } finally {
      setAzotaUploading(false);
    }
  }

  async function handleCreateSession(e: FormEvent) {
    e.preventDefault();
    if (!roleTitle.trim()) return;
    const manualLines =
      setupMode === "manual"
        ? manualQuestionsText
            .split(/\r?\n/)
            .map((line) => line.replace(/^\s*(?:câu\s*)?\d+[\.\)\:]\s*/i, "").trim())
            .filter(Boolean)
            .slice(0, 20)
        : [];
    const useStructured =
      setupMode === "manual" &&
      manualStructured.length > 0 &&
      manualStructured.length === manualLines.length;
    if (setupMode === "manual" && manualLines.length === 0) {
      setError("Vui lòng nhập ít nhất 1 câu hỏi thủ công hoặc tải file Word/TXT.");
      return;
    }
    setBusy(true);
    setBusyLabel(
      setupMode === "manual"
        ? `Đang mở buổi phỏng vấn với ${manualLines.length} câu hỏi từ bộ đề…`
        : "Đang thiết kế bộ câu hỏi cá nhân hóa theo hồ sơ & cấp bậc…",
    );
    setError("");
    setNotice("");
    try {
      const created: InterviewSession = await accountRequest(
        "interview/sessions",
        "POST",
        setupMode === "manual"
          ? {
              industry,
              roleTitle: roleTitle.trim(),
              level,
              manualQuestions: useStructured ? manualStructured : manualLines,
            }
          : {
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
    ttsPlayerRef.current?.stop();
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
    setJawOpen(0);
    setMouthWidth(0);
    setWordProgress(1);
  }, []);

  // Prefetch BOTH the active turn & next turn (N+1) with Miu's continuous Male voice
  useEffect(() => {
    if (!voiceCaps.cloudTtsAvailable || ttsVoiceChoice.startsWith("browser:")) return;
    if (!activeSession || turns.length === 0) return;
    const toWarm: string[] = [];
    if (activeTurn?.questionText) toWarm.push(activeTurn.questionText);
    const nextTurn = turns[activeTurnIdx + 1];
    if (nextTurn?.questionText) toWarm.push(nextTurn.questionText);
    if (!toWarm.length) return;
    const t = window.setTimeout(() => {
      prefetchInterviewTts(toWarm, { voice: "male", speed: ttsSpeed });
    }, 450);
    return () => window.clearTimeout(t);
  }, [activeSession, activeTurn?.questionText, turns, activeTurnIdx, voiceCaps.cloudTtsAvailable, ttsVoiceChoice, ttsSpeed]);

  useEffect(() => {
    return () => stopSpeaking();
  }, [stopSpeaking]);

  // Natural syllable Lip-Sync loop while Mock Interview TTS reads a question
  useEffect(() => {
    if (!speaking) {
      setMouthLevel(0);
      return;
    }
    const pattern = [1, 2, 3, 2, 1, 2, 0, 2, 3, 1];
    let step = 0;
    const id = window.setInterval(() => {
      step = (step + 1) % pattern.length;
      setMouthLevel(pattern[step]);
    }, Math.max(85, Math.round(125 / Math.max(0.7, ttsSpeed))));
    return () => {
      window.clearInterval(id);
      setMouthLevel(0);
    };
  }, [speaking, ttsSpeed]);

  // Alternate attentive listening -> thoughtful pondering (suy ngẫm) while candidate speaks
  useEffect(() => {
    if (!isMicListening) {
      setMicPonderPhase(false);
      return;
    }
    const id = window.setInterval(() => {
      setMicPonderPhase((v) => !v);
    }, 4200);
    return () => window.clearInterval(id);
  }, [isMicListening]);

  const speakWithBrowserVoice = useCallback(
    (cleanText: string, preferredVoiceURI?: string, fallbackReasonMsg?: string) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setSpeaking(false);
        if (fallbackReasonMsg) setNotice(fallbackReasonMsg);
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
        if (!chosenVoice) {
          setSpeaking(false);
          setNotice(
            fallbackReasonMsg ||
              "Trình duyệt trên máy bạn chưa cài sẵn giọng Tiếng Việt. Bạn vẫn có thể đọc trực tiếp câu hỏi hiển thị trên màn hình.",
          );
          return;
        }
        if (fallbackReasonMsg) setNotice(fallbackReasonMsg);

        // Speak continuously in one utterance when <= 420 chars
        const queue =
          cleanText.length <= 420
            ? [cleanText]
            : cleanText
                .split(/(?<=[.?!;])\s+/)
                .map((s) => s.trim())
                .filter(Boolean);
        setSpeaking(true);

        const playAt = (idx: number) => {
          if (speakSessionRef.current !== sessionId) return;
          if (idx >= queue.length) {
            setSpeaking(false);
            return;
          }
          const utter = new SpeechSynthesisUtterance(queue[idx]);
          utter.lang = chosenVoice?.lang || "vi-VN";
          utter.voice = chosenVoice!;
          utter.rate = ttsSpeed;
          utter.onend = () => playAt(idx + 1);
          utter.onerror = () => {
            if (speakSessionRef.current === sessionId) setSpeaking(false);
          };
          try {
            window.speechSynthesis.resume();
          } catch {
            // ignore
          }
          window.speechSynthesis.speak(utter);
        };

        window.setTimeout(() => playAt(0), 60);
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

      if (ttsVoiceChoice.startsWith("browser:")) {
        setTtfaLabel("Giọng máy");
        speakWithBrowserVoice(clean, ttsVoiceChoice.slice("browser:".length));
        return;
      }

      const gender = "male" as const;
      setTtsLoading(true);
      setWordProgress(0);
      if (!ttsPlayerRef.current) {
        ttsPlayerRef.current = new PipelinedSpeechPlayer();
      }
      try {
        await ttsPlayerRef.current.speak({
          text: clean,
          voice: gender,
          speed: ttsSpeed,
          turnKey: activeTurn?.id ? `mock:${activeTurn.id}` : undefined,
          onStart: ({ ttfaMs, cacheHit }) => {
            if (speakSessionRef.current !== sessionId) return;
            setTtsLoading(false);
            setSpeaking(true);
            setTtfaLabel(
              cacheHit
                ? `⚡ Cache ${(ttfaMs / 1000).toFixed(2)}s`
                : `⚡ TTFA ${(ttfaMs / 1000).toFixed(2)}s`,
            );
            onRefreshUsage?.();
          },
          onLipSync: (frame) => {
            if (speakSessionRef.current !== sessionId) return;
            setJawOpen(frame.jawOpen);
            setMouthWidth(frame.mouthWidth);
            setWordProgress(frame.wordProgress);
          },
          onEnd: () => {
            if (speakSessionRef.current !== sessionId) return;
            setSpeaking(false);
            setTtsLoading(false);
            setJawOpen(0);
            setMouthWidth(0);
            setWordProgress(1);
          },
          onBrowserFallback: (_reason, msg) => {
            if (speakSessionRef.current !== sessionId) return;
            setTtsLoading(false);
            setTtfaLabel("Giọng máy");
            speakWithBrowserVoice(clean, undefined, msg);
          },
        });
        return;
      } catch {
        if (speakSessionRef.current !== sessionId) return;
        setTtsLoading(false);
        speakWithBrowserVoice(clean);
      }
    },
    [
      ttsVoiceChoice,
      ttsSpeed,
      activeTurn?.id,
      stopSpeaking,
      speakWithBrowserVoice,
      onRefreshUsage,
    ],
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
          coachPersona: companion.coachPersona,
          ...(effectiveMode === "VOICE" && effectiveVoiceMeta
            ? { voiceMeta: effectiveVoiceMeta }
            : {}),
        },
      );
      if (res?.session) {
        setActiveSession(res.session);
      }
      if (res?.reward?.companion) {
        const nextComp = res.reward.companion as CompanionState;
        setLocalCompanion(nextComp);
        onCompanionSync?.(nextComp);
        setRewardToast({
          xpEarned: Number(res.reward.xpEarned || 0),
          coinsEarned: Number(res.reward.coinsEarned || 0),
          leveledUp: Boolean(res.reward.leveledUp),
          newLevel: Number(res.reward.newLevel || nextComp.level),
        });
      }
      onRefreshUsage?.();
      const updatedTurnScore = Number(res?.turn?.score ?? 0);
      if (updatedTurnScore >= 82) {
        playCompanionSound("success", companion.soundEnabled);
        setCustomBubble("Câu trả lời cực kỳ ấn tượng! Bạn nắm rất vững trọng tâm và chiều sâu thực tế.");
      } else if (updatedTurnScore >= 70) {
        playCompanionSound("coin", companion.soundEnabled);
        setCustomBubble("Rất tự hào về bạn! Chỉ cần thêm 1 con số kết quả cụ thể là chạm mốc xuất sắc.");
      } else if (updatedTurnScore >= 56) {
        playCompanionSound("tap", companion.soundEnabled);
        setCustomBubble("Hướng đi ổn rồi đấy! Xem ngay phần cần bổ sung rồi thử nói lại để nâng điểm nhé.");
      } else {
        setCustomBubble("Không sao đâu! Hãy mở Bài học nhanh 5 phút ngay bên dưới rồi thử nói lại cùng mình nhé.");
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

  const mockCompanionMood: CompanionMood = useMemo(() => {
    if (busy) return "thinking";
    if (speaking) return "speaking";
    if (isMicListening) return micPonderPhase ? "pondering" : "listening";
    if (!activeSession) return "idle";
    const curEval = activeTurn?.evaluation || null;
    if (curEval?.injectionAttempt) return "alert";
    if (microQuizResult?.passed) return "proud";
    if (typeof activeTurn?.score === "number" && !retryIntent) {
      if (activeTurn.score >= 82) return "celebrating";
      if (activeTurn.score >= 70) return "proud";
      if (activeTurn.score >= 56) return "encouraging";
      return "coaching";
    }
    if (answerDraft.trim().length >= 12) return "pondering";
    return "idle";
  }, [
    busy,
    speaking,
    isMicListening,
    micPonderPhase,
    activeSession,
    activeTurn,
    microQuizResult,
    retryIntent,
    answerDraft,
  ]);

  const activePackName =
    stylePacks[companion.coachPersona]?.name || companion.customName || "Miu Công Sở";

  const mockCompanionSpeech = useMemo(() => {
    if (busy) {
      return busyLabel || "Đợi mình một chút, mình đang phân tích kỹ câu trả lời theo chuẩn cấp bậc…";
    }
    if (speaking) {
      return "Lắng nghe kỹ câu hỏi rồi trình bày tự tin, mạch lạc như đang phỏng vấn thật nhé!";
    }
    if (isMicListening) {
      return micPonderPhase
        ? "Hmm… mình đang suy ngẫm từng ý bạn vừa nêu — cứ tiếp tục làm rõ phần hành động & kết quả nhé!"
        : "Mình đang lắng nghe bạn rất chăm chú! Cứ nói tự nhiên, rõ ràng từng luận điểm.";
    }
    if (customBubble) return customBubble;
    if (!activeSession) {
      return `Xin chào! Mình là ${activePackName}. Hãy chọn vị trí và cấp bậc để bắt đầu buổi phỏng vấn thử ${questionCount} câu nhé!`;
    }
    if (typeof activeTurn?.score !== "number" && answerDraft.trim().length >= 12) {
      return "Mình đang chăm chú theo dõi và suy ngẫm câu trả lời bạn đang soạn — nhớ lồng ghép ví dụ thực tế nhé!";
    }
    return `Câu ${activeTurn?.turnOrder || 1}/${turns.length} (${TYPE_LABELS[activeTurn?.questionType || "DOMAIN"] || "Chuyên môn"}): Bạn có thể bấm "Nghe câu hỏi" hoặc nói trực tiếp bằng micro ngay bây giờ!`;
  }, [
    busy,
    busyLabel,
    speaking,
    isMicListening,
    micPonderPhase,
    customBubble,
    activeSession,
    activePackName,
    questionCount,
    activeTurn,
    turns.length,
    answerDraft,
  ]);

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

        <div className="st-cg-workspace-grid">
          {/* Left 4-col Stitch Miu Studio Portrait Card */}
          <aside
            className="st-card"
            style={{
              padding: 20,
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 14,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  <strong style={{ fontSize: 17, color: "var(--st-ink)" }}>{activePackName}</strong>
                  <span className="st-pill st-pill-emerald">
                    <span style={{ width: 6, height: 6, borderRadius: 9999, background: "var(--st-emerald)" }} />
                    Sẵn sàng đồng hành
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSoundToggle}
                  aria-label="Bật hoặc tắt âm thanh Miu"
                  className="adm-icon-btn"
                >
                  <SpeakerHigh size={17} />
                </button>
              </div>

              <div className="st-miu-card-portrait">
                <img
                  src={stylePacks.friendly?.sprites?.idle || "/images/mascot/zootopia-cat/friendly/idle.webp"}
                  alt="Miu Công Sở — Trợ lý phỏng vấn AI"
                />
              </div>

              <div
                style={{
                  padding: "11px 13px",
                  borderRadius: 12,
                  background: "var(--st-canvas)",
                  border: "1px solid var(--st-line)",
                  fontSize: 13,
                  lineHeight: 1.55,
                  color: "var(--st-ink)",
                }}
              >
                “{mockCompanionSpeech}”
              </div>
            </div>

            <div
              style={{
                paddingTop: 12,
                borderTop: "1px solid var(--st-line)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
                flexWrap: "wrap",
              }}
            >
              <span className="st-pill st-pill-amber st-tabular">
                {formatDotNumber(companion.streakDays)} ngày
              </span>
              <span className="st-pill st-pill-sky st-tabular">
                Cấp {formatDotNumber(companion.level)} · {formatDotNumber(companion.xpTotal)} XP
              </span>
              <span className="st-tabular" style={{ fontSize: 12, fontWeight: 600, color: "var(--st-ink-2)" }}>
                {formatDotNumber(companion.dailyCompleted)}/{formatDotNumber(companion.dailyGoalTarget)} câu
              </span>
            </div>
          </aside>

        {/* Right 8-col Clean Stitch Interview Setup Form */}
        <section className="mock-setup-card st-card" style={{ margin: 0 }}>
          <div className="mock-setup-head">
            <div>
              <span className="st-pill st-pill-emerald">
                <Sparkle size={14} weight="fill" /> Phỏng vấn thử cá nhân hóa
              </span>
              <h2 style={{ marginTop: 8 }}>Luyện trả lời &amp; Chấm điểm theo đúng cấp bậc</h2>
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
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
              <button
                type="button"
                className={setupMode === "ai" ? "st-btn st-btn-primary" : "st-btn st-btn-secondary"}
                onClick={() => setSetupMode("ai")}
              >
                <Sparkle size={15} weight="fill" /> AI tự tạo câu hỏi
              </button>
              <button
                type="button"
                className={setupMode === "manual" ? "st-btn st-btn-primary" : "st-btn st-btn-secondary"}
                onClick={() => setSetupMode("manual")}
              >
                Tự nhập bộ đề thủ công
              </button>
            </div>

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
                <span>Vị trí / Tên bộ đề *</span>
                <input
                  required
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  placeholder="VD: Chuyên viên Kinh doanh B2B, Backend Node.js…"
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

              {setupMode === "ai" && (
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
              )}
            </div>

            {setupMode === "manual" && (
              <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "10px 12px",
                    borderRadius: 10,
                    background: "var(--st-canvas)",
                    border: "1px dashed var(--st-line)",
                  }}
                >
                  <div style={{ fontSize: 12.5, color: "var(--st-ink-2)" }}>
                    <strong style={{ color: "var(--st-ink)" }}>Nhập nhanh từ file soạn sẵn (kiểu Azota):</strong>{" "}
                    Word (.docx) gạch chân/bôi đỏ đáp án hoặc file .txt có sẵn câu hỏi &amp; trả lời mẫu.
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <label
                      className="st-btn st-btn-primary"
                      style={{ padding: "6px 12px", fontSize: 12.5, cursor: azotaUploading ? "wait" : "pointer" }}
                    >
                      {azotaUploading ? "Đang đọc file…" : "📄 Tải file Word / TXT"}
                      <input
                        type="file"
                        accept=".docx,.txt,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        style={{ display: "none" }}
                        disabled={azotaUploading}
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          e.target.value = "";
                          void handleManualAzotaUpload(f);
                        }}
                      />
                    </label>
                    <a
                      href="/api/v1/interview/azota-template?format=docx"
                      download="mau-de-azota-hmb-life.docx"
                      className="st-btn st-btn-secondary"
                      style={{ padding: "6px 12px", fontSize: 12.5 }}
                    >
                      ⬇ File mẫu (.docx)
                    </a>
                  </div>
                </div>

                {azotaInfo && (
                  <div className="st-pill st-pill-emerald" style={{ justifySelf: "start", padding: "5px 11px", fontSize: 12 }}>
                    <CheckCircle size={14} weight="fill" /> {azotaInfo}
                  </div>
                )}

                <label style={{ display: "grid", gap: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>
                    Danh sách câu hỏi tự nhập (mỗi dòng 1 câu, tối đa 20 câu — hoặc tải file Word/TXT ở trên)
                  </span>
                  <textarea
                    rows={6}
                    required
                    value={manualQuestionsText}
                    onChange={(e) => {
                      setManualQuestionsText(e.target.value);
                      if (manualStructured.length > 0) setManualStructured([]);
                    }}
                    placeholder={`Ví dụ:\n1. Hãy kể về một dự án bạn từng tối ưu hiệu năng hoặc doanh số cụ thể?\n2. Khi khách hàng phàn nàn về tiến độ bàn giao, bạn xử lý từng bước ra sao?\n3. Bạn đánh giá điểm mạnh nhất của bản thân cho vị trí này là gì?`}
                  />
                </label>
              </div>
            )}

            <div className="mock-setup-actions">
              <small>
                {setupMode === "manual"
                  ? "Khởi tạo ngay lập tức từ bộ câu hỏi bạn nhập tay — không cần AI tạo đề."
                  : "Dữ liệu cá nhân (SĐT, email, CCCD) được tự động ẩn trước khi chấm điểm."}
              </small>
              <button type="submit" className="st-btn st-btn-primary" style={{ padding: "11px 22px", fontSize: 14 }} disabled={busy}>
                <PlayCircle size={18} weight="fill" />{" "}
                {busy
                  ? busyLabel || "Đang khởi tạo…"
                  : setupMode === "manual"
                    ? "Bắt đầu với đề tự nhập"
                    : "Bắt đầu phỏng vấn thử"}
              </button>
            </div>
          </form>
        </section>
        </div>

        {sessions.length > 0 && (
          <section className="st-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "var(--st-ink)" }}>
                Phiên phỏng vấn thử gần đây ({formatDotNumber(sessions.length)})
              </h3>
              <span style={{ fontSize: 13, color: "var(--st-ink-2)" }}>
                Bấm vào bất kỳ phiên nào để xem nhận xét hoặc luyện lại điểm yếu
              </span>
            </div>
            <div className="st-cg-recent-grid">
              {sessions.slice(0, 9).map((s) => {
                const scoreCls =
                  s.overallScore === null
                    ? "st-pill-muted"
                    : s.overallScore >= 82
                      ? "st-pill-emerald"
                      : s.overallScore >= 65
                        ? "st-pill-sky"
                        : "st-pill-amber";
                return (
                  <article
                    key={s.id}
                    style={{
                      padding: 15,
                      borderRadius: 14,
                      background: "var(--st-canvas)",
                      border: "1px solid var(--st-line)",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      gap: 12,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
                        <strong style={{ fontSize: 15, color: "var(--st-ink)" }}>
                          {s.roleTitle}
                          {s.companyName ? ` · ${s.companyName}` : ""}
                        </strong>
                        <span className="st-tabular" style={{ fontSize: 12, color: "var(--st-ink-2)" }}>
                          {LEVEL_LABELS[s.level] || s.level} · {s.answeredCount}/{s.totalTurns} câu ·{" "}
                          {new Date(s.createdAt).toLocaleDateString("vi-VN")}
                        </span>
                      </div>
                      <span className={`st-pill ${scoreCls} st-mono`}>
                        {s.overallScore !== null ? `${s.overallScore}/100` : "Chưa chấm"}
                      </span>
                    </div>

                    <div
                      style={{
                        paddingTop: 10,
                        borderTop: "1px solid var(--st-line)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <span style={{ fontSize: 12, color: "var(--st-ink-2)" }}>
                        {s.status === "COMPLETED" ? "Đã có nhận xét STAR" : "Đang thực hiện"}
                      </span>
                      <button
                        type="button"
                        className="st-btn st-btn-secondary"
                        style={{ padding: "5px 12px", fontSize: 12 }}
                        disabled={busy}
                        onClick={() => void openSessionById(s.id)}
                      >
                        {s.status === "COMPLETED" ? "Xem nhận xét" : "Tiếp tục"}
                      </button>
                    </div>
                  </article>
                );
              })}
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
        <div className="vc-interview-stack">
          <AiVideoCallStage
            companion={companion}
            stylePacks={stylePacks}
            usageSummary={usageSummary}
            mood={mockCompanionMood}
            jawOpen={speaking ? (jawOpen > 0.01 ? jawOpen : mouthLevel / 3) : 0}
            mouthWidth={mouthWidth}
            wordProgress={wordProgress}
            micEnergy={micEnergy}
            isListening={isMicListening}
            subtitleText={
              speaking
                ? activeTurn.questionText
                : customBubble ||
                  (isScored ? mockCompanionSpeech : activeTurn.questionText)
            }
            liveTranscript={answerDraft}
            contextLabel={`${activeSession.roleTitle} · Câu ${activeTurn.turnOrder}/${turns.length}`}
            ttfaLabel={ttfaLabel}
            rewardToast={rewardToast}
            onToggleSound={handleSoundToggle}
            onSelectPersona={handleStyleSelect}
            onCustomTip={showTemporaryTip}
            dockActions={
              <>
                <button
                  type="button"
                  className={`vc-dock-btn ${speaking ? "is-primary" : ""}`}
                  disabled={ttsLoading}
                  onClick={() =>
                    speaking
                      ? stopSpeaking()
                      : void speakQuestionText(activeTurn.questionText)
                  }
                >
                  {speaking ? <StopCircle size={16} weight="fill" /> : <SpeakerHigh size={16} weight="fill" />}
                  <span>{speaking ? "Dừng đọc" : ttsLoading ? "Đang tạo giọng…" : "Miu đọc câu"}</span>
                </button>
                <button
                  type="button"
                  className={`vc-dock-btn ${showFramework ? "is-active" : ""}`}
                  onClick={() => setShowFramework((v) => !v)}
                >
                  <span>{showFramework ? "Ẩn gợi ý" : "Gợi ý STAR"}</span>
                </button>
                {activeTurnIdx + 1 < turns.length && (
                  <button
                    type="button"
                    className="vc-dock-btn"
                    onClick={() => selectTurn(activeTurnIdx + 1)}
                  >
                    <span>Câu tiếp →</span>
                  </button>
                )}
              </>
            }
          />

        <section className="mock-turn-card vc-answer-shell">
          <div className="vc-question-brief">
            <div className="vc-question-meta">
              <span className="vc-q-pill is-accent">
                Câu {activeTurn.turnOrder}/{turns.length}
              </span>
              <span className="vc-q-pill">
                {TYPE_LABELS[activeTurn.questionType] || activeTurn.questionType}
              </span>
              {activeTurn.isRetryAfterEdu && (
                <span className="ciq-badge is-level">Đã luyện lại</span>
              )}
            </div>
            <h3 className="vc-question-title">{activeTurn.questionText}</h3>
          </div>

          {/* Clean Centered Utility Strip — Male Miu Voice Speed, Hint & Auto-speak */}
          <div className="vc-utility-bar" aria-label="Tùy chỉnh tốc độ đọc và gợi ý">
            <span className="vc-voice-identity">
              <SpeakerHigh size={14} weight="fill" />
              <span>Giọng Nam Miu Công Sở</span>
            </span>

            <div className="vc-speed-pills" role="group" aria-label="Tốc độ đọc câu hỏi">
              {[0.9, 1.0, 1.15].map((spd) => (
                <button
                  key={spd}
                  type="button"
                  className={`vc-speed-pill ${ttsSpeed === spd ? "is-active" : ""}`}
                  onClick={() => setTtsSpeed(spd)}
                >
                  {spd}x
                </button>
              ))}
            </div>

            <button
              type="button"
              className={`ciq-toggle-btn ${showFramework ? "is-active" : ""}`}
              onClick={() => setShowFramework((v) => !v)}
            >
              {showFramework ? <CaretUp size={14} /> : <CaretDown size={14} />}
              {showFramework ? "Ẩn gợi ý" : "Xem gợi ý STAR"}
            </button>

            <label className="voice-auto-check">
              <input
                type="checkbox"
                checked={autoSpeakNext}
                onChange={(e) => setAutoSpeakNext(e.target.checked)}
              />
              <span>Tự đọc câu sau</span>
            </label>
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
              onRecordingStateChange={handleMockRecordingState}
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
            <div className="vc-answer-editor-head">
              <label htmlFor="mock-answer-input">Nội dung câu trả lời của bạn</label>
              {answerDraft.trim().length > 0 && (
                <button
                  type="button"
                  className="vc-clear-draft-btn"
                  onClick={() => {
                    setAnswerDraft("");
                    setPendingVoiceMeta(null);
                  }}
                >
                  Xóa nháp
                </button>
              )}
            </div>
            <textarea
              id="mock-answer-input"
              rows={6}
              value={answerDraft}
              onChange={(e) => setAnswerDraft(e.target.value)}
              placeholder={
                retryIntent
                  ? "Nhập hoặc nói lại câu trả lời cải thiện (bổ sung cấu trúc & số liệu vừa học)…"
                  : "Nhập trực tiếp câu trả lời vào đây, hoặc bấm nút micro phía trên để nói và tự động chuyển thành văn bản…"
              }
              maxLength={4000}
            />
            <div className="mock-answer-actions">
              <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                <small>{formatDotNumber(answerDraft.trim().length)} / 4.000 ký tự</small>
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
                      <strong>{formatDotNumber(evalData.voiceMetrics.wpm)} từ/phút</strong>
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
        </div>
      )}
    </div>
  );
}
