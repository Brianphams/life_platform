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
import { formatDotNumber } from "../lib/format";
import { MockInterviewStudio } from "./mock-interview-studio";
import { AiPracticeTestsView } from "./ai-practice-tests-view";
import { ReportTriggerButton } from "./report-dialog";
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

type CatalogDomain = {
  id: string;
  code: string;
  name: string;
  shortLabel?: string | null;
  questionCount?: number;
  subdomains: Array<{ id: string; code: string; name: string; questionCount?: number }>;
};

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
  const [tab, setTab] = useState<"quick" | "tests" | "mock" | "review">("quick");
  const [highlightedTestId, setHighlightedTestId] = useState("");

  // Support direct deep link from assigned test notifications (/ai-coach?tab=tests&testId=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const t = sp.get("tab");
    const tid = sp.get("testId") || "";
    if (t === "tests" || t === "mock" || t === "review" || t === "quick") {
      setTab(t);
    } else if (tid) {
      setTab("tests");
    }
    if (tid) setHighlightedTestId(tid);
  }, []);

  // Catalog & Quick-Practice Question Pool (2-tier dynamic domains + fallback industries)
  const [domains, setDomains] = useState<CatalogDomain[]>([]);
  const [selectedDomainId, setSelectedDomainId] = useState("");
  const [selectedSubdomainId, setSelectedSubdomainId] = useState("");
  const [totalTests, setTotalTests] = useState(0);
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

  // Question Voice Playback (Miu Công Sở Male AI voice — continuous single utterance)
  const [browserViVoices, setBrowserViVoices] = useState<BrowserViVoiceOption[]>([]);
  const [cloudTtsAvailable, setCloudTtsAvailable] = useState(true);
  const [ttsVoiceChoice, setTtsVoiceChoice] = useState("cloud:male");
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

  // Interactive Black Cat Companion ("Miu Công Sở") & Admin-Managed Full-Outfit Style Packs
  const [companion, setCompanion] = useState<CompanionState>(DEFAULT_COMPANION_STATE);
  const [stylePacks, setStylePacks] =
    useState<Record<CoachPersona, MascotStylePackConfig>>(DEFAULT_STYLE_PACKS);
  const [usageSummary, setUsageSummary] = useState<UserUsageSummary | null>(null);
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
  const [warmupStep, setWarmupStep] = useState(0);
  const [followUpPrompt, setFollowUpPrompt] = useState<string | null>(null);
  const [followUpDraft, setFollowUpDraft] = useState("");
  const [followUpBusy, setFollowUpBusy] = useState(false);
  const [followUpFeedback, setFollowUpFeedback] = useState<string>("");
  const [quizIdx, setQuizIdx] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [quizRewarded, setQuizRewarded] = useState(false);

  const refreshCompanionState = useCallback(() => {
    accountRequest("ai-companion/me")
      .then((res) => {
        if (res?.companion) setCompanion(res.companion as CompanionState);
        if (res?.stylePacks) {
          setStylePacks(res.stylePacks as Record<CoachPersona, MascotStylePackConfig>);
        }
        if (res?.usageSummary) {
          setUsageSummary(res.usageSummary as UserUsageSummary);
        }
      })
      .catch(() => {});
  }, []);

  // Load companion, Admin style packs & live plan quota summary
  useEffect(() => {
    refreshCompanionState();
  }, [refreshCompanionState]);

  // While candidate speaks on mic, naturally alternate attentive listening -> thoughtful pondering (suy ngẫm)
  useEffect(() => {
    if (!isMicListening) {
      setMicPonderPhase(false);
      return;
    }
    const timer = window.setInterval(() => {
      setMicPonderPhase((v) => !v);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [isMicListening]);

  // Natural syllable Lip-Sync loop while TTS is speaking
  useEffect(() => {
    if (!speaking) {
      setMouthLevel(0);
      return;
    }
    const pattern = [1, 2, 3, 2, 1, 2, 0, 2, 3, 1];
    let step = 0;
    const interval = window.setInterval(() => {
      step = (step + 1) % pattern.length;
      setMouthLevel(pattern[step]);
    }, Math.max(85, Math.round(125 / Math.max(0.7, ttsSpeed))));
    return () => {
      window.clearInterval(interval);
      setMouthLevel(0);
    };
  }, [speaking, ttsSpeed]);

  const handleToggleCompanionSound = useCallback(() => {
    const nextSound = !companion.soundEnabled;
    setCompanion((prev) => ({ ...prev, soundEnabled: nextSound }));
    if (nextSound) playCompanionSound("select", true);
    void accountRequest("ai-companion/customize", "PUT", {
      soundEnabled: nextSound,
    }).catch(() => {});
  }, [companion.soundEnabled]);

  const handleCyclePersona = useCallback(
    (nextPersona: CoachPersona) => {
      setCompanion((prev) => ({ ...prev, coachPersona: nextPersona }));
      playCompanionSound("select", companion.soundEnabled);
      setCustomBubble(
        nextPersona === "strict"
          ? "Đã chuyển sang chế độ Thực chiến sắc sảo — mình sẽ soi kỹ số liệu và độ sâu chuyên môn của bạn!"
          : nextPersona === "concise"
            ? "Đã chuyển sang chế độ HR Director nhanh gọn — ưu tiên cấu trúc STAR súc tích nhé!"
            : "Đã chuyển sang chế độ Gia sư thân thiện — cùng luyện thoải mái và nâng điểm từng bước nào!",
      );
      void accountRequest("ai-companion/customize", "PUT", {
        coachPersona: nextPersona,
      }).catch(() => {});
    },
    [companion.soundEnabled],
  );

  const handleRecordingState = useCallback((recording: boolean, energy: number) => {
    setIsMicListening(recording);
    setMicEnergy(energy);
  }, []);

  // Load saved bookmarks, history & voice config on mount
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const qTab = sp.get("tab");
      if (qTab === "mock" || qTab === "review" || qTab === "tests") setTab(qTab);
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
        setDomains(Array.isArray(cat.domains) ? cat.domains : []);
        setTotalTests(Number(cat.totalTests || 0));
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

  useEffect(() => {
    if (userPickedVoiceRef.current) return;
    if (cloudTtsAvailable) {
      setTtsVoiceChoice("cloud:male");
      return;
    }
    const bestNative = browserViVoices.find((v) => v.isNeural) || browserViVoices[0];
    if (bestNative) setTtsVoiceChoice(bestNative.id);
  }, [browserViVoices, cloudTtsAvailable]);

  // Fetch instant question pool whenever domain/subdomain/industry/level changes (0s LLM wait!)
  const loadPool = useCallback(
    async (ind: string, lvl: string, domId: string, subId: string) => {
      setLoadingPool(true);
      setError("");
      try {
        const qs = new URLSearchParams({
          level: lvl,
          limit: "15",
        });
        if (domId) {
          qs.set("domainId", domId);
          if (subId) qs.set("subdomainId", subId);
        } else {
          qs.set("industry", ind);
        }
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
    },
    [],
  );

  useEffect(() => {
    void loadPool(industry, level, selectedDomainId, selectedSubdomainId);
  }, [industry, level, selectedDomainId, selectedSubdomainId, loadPool]);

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

  // Prefetch BOTH the active question & next question (N+1) with Miu's continuous Male voice
  useEffect(() => {
    if (!cloudTtsAvailable || ttsVoiceChoice.startsWith("browser:")) return;
    if (tab !== "quick") return;
    const toWarm: string[] = [];
    if (activeQuestion?.questionText) toWarm.push(activeQuestion.questionText);
    if (pool.length > 1) {
      const nextQ = pool[(poolIdx + 1) % pool.length];
      if (nextQ?.questionText && nextQ.questionText !== activeQuestion?.questionText) {
        toWarm.push(nextQ.questionText);
      }
    }
    if (!toWarm.length) return;
    const t = window.setTimeout(() => {
      prefetchInterviewTts(toWarm, { voice: "male", speed: ttsSpeed });
    }, 450);
    return () => window.clearTimeout(t);
  }, [activeQuestion?.questionText, pool, poolIdx, tab, cloudTtsAvailable, ttsVoiceChoice, ttsSpeed]);

  useEffect(() => () => stopSpeaking(), [stopSpeaking]);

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
        let chosen = preferredVoiceURI
          ? allVoices.find((v) => v.voiceURI === preferredVoiceURI)
          : undefined;
        if (!chosen) {
          const topVi = discoverVietnameseBrowserVoices()[0];
          if (topVi) chosen = allVoices.find((v) => v.voiceURI === topVi.voiceURI);
        }
        if (!chosen) {
          setSpeaking(false);
          setNotice(
            fallbackReasonMsg ||
              "Trình duyệt trên máy bạn chưa cài sẵn giọng Tiếng Việt (VD: Microsoft Edge / Chrome có sẵn giọng Hoài My). Vui lòng thử lại sau hoặc đọc trực tiếp câu hỏi hiển thị.",
          );
          return;
        }
        if (fallbackReasonMsg) setNotice(fallbackReasonMsg);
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
          utter.lang = chosen?.lang || "vi-VN";
          utter.voice = chosen!;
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
        // Short 60ms delay prevents Chromium from cancelling the newly queued utterance after cancel()
        window.setTimeout(() => playAt(0), 60);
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
          turnKey: activeQuestion?.id ? `quick:${activeQuestion.id}` : undefined,
          onStart: ({ ttfaMs, cacheHit }) => {
            if (speakSessionRef.current !== sessionId) return;
            setTtsLoading(false);
            setSpeaking(true);
            setTtfaLabel(
              cacheHit
                ? `⚡ Cache ${(ttfaMs / 1000).toFixed(2)}s`
                : `⚡ TTFA ${(ttfaMs / 1000).toFixed(2)}s`,
            );
            refreshCompanionState();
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
      activeQuestion?.id,
      stopSpeaking,
      speakWithBrowserVoice,
      refreshCompanionState,
    ],
  );

  function resetActiveQuestionState() {
    stopSpeaking();
    setAnswerDraft("");
    setPendingVoiceMeta(null);
    setEvalResult(null);
    setPrevScore(null);
    setShowFramework(false);
    setWarmupStep(0);
    setShowSample(false);
    setMicroLesson(null);
    setMicroLessonOpen(false);
    setFollowUpPrompt(null);
    setFollowUpDraft("");
    setFollowUpFeedback("");
    setQuizIdx(0);
    setQuizAnswers({});
    setQuizRewarded(false);
    setCustomBubble("");
    setRewardToast(null);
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
    setBusyLabel("Đang chấm điểm câu trả lời theo đúng cấp bậc…");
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
        coachPersona: companion.coachPersona,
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
      setFollowUpPrompt(typeof res?.followUpQuestion === "string" ? res.followUpQuestion : null);
      setFollowUpDraft("");
      setFollowUpFeedback("");
      if (res?.reward?.companion) {
        setCompanion(res.reward.companion as CompanionState);
        setRewardToast({
          xpEarned: Number(res.reward.xpEarned || 0),
          coinsEarned: Number(res.reward.coinsEarned || 0),
          leveledUp: Boolean(res.reward.leveledUp),
          newLevel: Number(res.reward.newLevel || companion.level),
          cappedReason: res.reward.cappedReason || null,
        });
      }
      if (res?.evaluation?.injectionAttempt) {
        playCompanionSound("wrong", companion.soundEnabled);
        setCustomBubble("Khoan đã! Mình phát hiện nội dung cố tác động thang chấm — hãy trả lời đúng trọng tâm câu hỏi nhé!");
      } else if (score >= 80) {
        playCompanionSound("success", companion.soundEnabled);
        setCustomBubble(
          res?.followUpQuestion
            ? `Đỉnh quá (${score}/100)! ${res.followUpQuestion}`
            : `Tuyệt vời (${score}/100)! Câu trả lời rất thuyết phục và rõ cấu trúc!`,
        );
      } else if (score >= 60) {
        playCompanionSound("coin", companion.soundEnabled);
        setCustomBubble(
          res?.followUpQuestion
            ? `Khá chắc rồi (${score}/100)! Thử đáp nhanh câu hỏi vặn để lên 85+ nhé: ${res.followUpQuestion}`
            : `Tốt rồi (${score}/100)! Bổ sung thêm 1 số liệu đo được là chạm mốc Xuất sắc ngay.`,
        );
      } else {
        playCompanionSound("tap", companion.soundEnabled);
        setCustomBubble(
          `Không sao đâu (${score}/100)! Bấm "Học nhanh 5 phút" bên dưới để mình ôn cùng bạn rồi nói lại nhé.`,
        );
      }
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
    setBusyLabel("Đang tạo bài học nhanh 5 phút lấp đúng lỗ hổng…");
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

  async function handleFollowUpSubmit(e: FormEvent) {
    e.preventDefault();
    if (!activeQuestion || !followUpPrompt || followUpDraft.trim().length < 10) return;
    setFollowUpBusy(true);
    setError("");
    try {
      const res = await accountRequest("interview/quick-evaluate", "POST", {
        questionId: activeQuestion.id,
        industry: activeQuestion.industry,
        level: activeQuestion.level,
        roleTitle: activeQuestion.roleGroup,
        questionType: activeQuestion.questionType,
        questionText: `${activeQuestion.questionText}\n[Câu hỏi vặn đào sâu]: ${followUpPrompt}`,
        whyAsked: activeQuestion.intent,
        skillTag: activeQuestion.linkedSkillName,
        rubric: activeQuestion.rubric,
        answer: followUpDraft.trim(),
        inputMode: "TEXT",
        coachPersona: companion.coachPersona,
        isFollowUp: true,
      });
      const fScore = Number(res?.score ?? 0);
      const tip = res?.evaluation?.actionableTips?.[0] || res?.evaluation?.strengths?.[0] || "";
      setFollowUpFeedback(
        `Phản xạ hỏi vặn đạt ${fScore}/100${tip ? ` — ${tip}` : "!"}`,
      );
      if (res?.reward?.companion) {
        setCompanion(res.reward.companion as CompanionState);
        if (res.reward.xpEarned > 0 || res.reward.coinsEarned > 0) {
          setRewardToast({
            xpEarned: Number(res.reward.xpEarned || 0),
            coinsEarned: Number(res.reward.coinsEarned || 0),
            leveledUp: Boolean(res.reward.leveledUp),
            newLevel: Number(res.reward.newLevel || companion.level),
          });
        }
      }
      playCompanionSound(fScore >= 70 ? "success" : "coin", companion.soundEnabled);
      setCustomBubble(`Phản xạ rất nhanh! Vòng hỏi vặn của bạn đạt ${fScore}/100 — tự tin hơn hẳn rồi đó!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chưa chấm được câu hỏi vặn.");
    } finally {
      setFollowUpBusy(false);
    }
  }

  async function handleSelectQuizOption(qIndex: number, optIdx: number) {
    if (!microLesson || quizAnswers[qIndex] !== undefined) return;
    const nextAnswers = { ...quizAnswers, [qIndex]: optIdx };
    setQuizAnswers(nextAnswers);
    const isCorrect = microLesson.quiz[qIndex]?.answerIndex === optIdx;
    playCompanionSound(isCorrect ? "success" : "wrong", companion.soundEnabled);
    setCustomBubble(
      isCorrect
        ? `Chính xác! ${microLesson.quiz[qIndex]?.explanation || "Bạn nắm bài rất chắc!"}`
        : `Gần đúng rồi! ${microLesson.quiz[qIndex]?.explanation || "Xem giải thích bên cạnh để nhớ kỹ hơn nhé."}`,
    );

    const totalQ = microLesson.quiz.length;
    if (totalQ > 0 && Object.keys(nextAnswers).length === totalQ && !quizRewarded) {
      setQuizRewarded(true);
      const correctCount = microLesson.quiz.filter(
        (q, i) => nextAnswers[i] === q.answerIndex,
      ).length;
      const pct = Math.round((correctCount / totalQ) * 100);
      try {
        const res = await accountRequest("ai-companion/reward-quiz", "POST", {
          refId: `ml:${activeQuestion?.id || "q"}`,
          score: Math.max(50, pct),
        });
        if (res?.reward?.companion) {
          setCompanion(res.reward.companion as CompanionState);
          setRewardToast({
            xpEarned: Number(res.reward.xpEarned || 0),
            coinsEarned: Number(res.reward.coinsEarned || 0),
            leveledUp: Boolean(res.reward.leveledUp),
            newLevel: Number(res.reward.newLevel || companion.level),
          });
        }
      } catch {
        // ignore guest quiz reward
      }
    }
  }

  const companionMood: CompanionMood = useMemo(() => {
    if (busy || followUpBusy) return "thinking";
    if (speaking) return "speaking";
    if (isMicListening) return micPonderPhase ? "pondering" : "listening";
    if (evalResult?.injectionAttempt) return "alert";
    if (quizRewarded) return "proud";
    if (evalResult) {
      if (evalResult.score >= 82) return "celebrating";
      if (evalResult.score >= 70) return "proud";
      if (evalResult.score >= 56) return "encouraging";
      return "coaching";
    }
    if (answerDraft.trim().length >= 12) return "pondering";
    return "idle";
  }, [busy, followUpBusy, speaking, isMicListening, micPonderPhase, evalResult, quizRewarded, answerDraft]);

  const activePackName =
    stylePacks[companion.coachPersona]?.name || companion.customName || "Miu Công Sở";

  const companionSpeech = useMemo(() => {
    if (busy || followUpBusy) {
      return busyLabel || "Đợi mình 2 giây nhé, mình đang đọc kỹ từng ý và chấm điểm theo khung chuẩn…";
    }
    if (speaking) {
      return "Nghe kỹ câu hỏi rồi trả lời tự nhiên như đang ngồi phỏng vấn thật nhé!";
    }
    if (isMicListening) {
      return micPonderPhase
        ? "Hmm, ý hay đấy… mình đang suy ngẫm xem bạn có thêm con số kết quả cụ thể nào không nhé!"
        : "Mình đang lắng nghe rất chăm chú! Cứ nói mạch lạc theo Bối cảnh → Hành động → Kết quả nhé.";
    }
    if (customBubble) return customBubble;
    if (!evalResult && answerDraft.trim().length >= 12) {
      return "Mình đang đọc và suy ngẫm phần bạn đang soạn — nhớ chốt rõ hành động cá nhân và kết quả đo được nhé!";
    }
    if (activeQuestion) {
      return `Chào bạn! Mình là ${activePackName}. Hãy bấm "Ôn nhanh 30s" hoặc nhấn Micro nói luôn câu này nhé!`;
    }
    return `Chào bạn! Mình là ${activePackName}, trợ lý phỏng vấn HMB Life của riêng bạn.`;
  }, [busy, followUpBusy, busyLabel, speaking, isMicListening, micPonderPhase, customBubble, evalResult, answerDraft, activeQuestion, activePackName]);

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
          <h1>Luyện phỏng vấn &amp; Ôn tập cùng AI</h1>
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
          aria-selected={tab === "tests"}
          className={tab === "tests" ? "is-active" : ""}
          onClick={() => setTab("tests")}
        >
          <Sparkle size={16} weight={tab === "tests" ? "fill" : "regular"} /> Bài kiểm tra tính giờ
          {totalTests > 0 ? ` (${totalTests})` : ""}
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
          <section className="aic-filter-strip" aria-label="Chọn nhanh lĩnh vực và cấp bậc">
            {domains.length > 0 ? (
              <>
                <label className="aic-select-field">
                  <span>Lĩnh vực lớn</span>
                  <select
                    value={selectedDomainId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setPinnedQuestion(null);
                      setSelectedDomainId(nextId);
                      setSelectedSubdomainId("");
                      const hit = domains.find((d) => d.id === nextId);
                      if (hit?.code) setIndustry(hit.code);
                      resetActiveQuestionState();
                    }}
                  >
                    <option value="">Theo ngành tổng hợp ({industries.find((i) => i.code === industry)?.shortLabel || industry})</option>
                    {domains.map((dom) => (
                      <option key={dom.id} value={dom.id}>
                        {dom.name}
                      </option>
                    ))}
                  </select>
                </label>

                {(() => {
                  const activeDom = domains.find((d) => d.id === selectedDomainId);
                  if (!activeDom || !activeDom.subdomains.length) return null;
                  return (
                    <label className="aic-select-field">
                      <span>Chuyên môn ({activeDom.shortLabel || activeDom.name})</span>
                      <select
                        value={selectedSubdomainId}
                        onChange={(e) => {
                          setPinnedQuestion(null);
                          setSelectedSubdomainId(e.target.value);
                          resetActiveQuestionState();
                        }}
                      >
                        <option value="">Tất cả đầu mục</option>
                        {activeDom.subdomains.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })()}
              </>
            ) : (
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
            )}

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
            <div className="vc-interview-stack">
              <AiVideoCallStage
                companion={companion}
                stylePacks={stylePacks}
                usageSummary={usageSummary}
                mood={companionMood}
                jawOpen={speaking ? (jawOpen > 0.01 ? jawOpen : mouthLevel / 3) : 0}
                mouthWidth={mouthWidth}
                wordProgress={wordProgress}
                micEnergy={micEnergy}
                isListening={isMicListening}
                subtitleText={
                  speaking
                    ? activeQuestion.questionText
                    : customBubble ||
                      (evalResult ? companionSpeech : activeQuestion.questionText)
                }
                liveTranscript={answerDraft}
                contextLabel={`${LEVEL_SHORT[activeQuestion.level] || activeQuestion.level}${
                  pool.length > 0 && !pinnedQuestion ? ` · Câu ${poolIdx + 1}/${pool.length}` : ""
                }`}
                ttfaLabel={ttfaLabel}
                rewardToast={rewardToast}
                onToggleSound={handleToggleCompanionSound}
                onSelectPersona={handleCyclePersona}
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
                          : void speakQuestion(activeQuestion.questionText)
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
                    <button
                      type="button"
                      className="vc-dock-btn"
                      disabled={loadingPool || pool.length <= 1}
                      onClick={nextQuickQuestion}
                    >
                      <ArrowsClockwise size={15} />
                      <span>Đổi câu</span>
                    </button>
                  </>
                }
              />

            <section className="mock-turn-card vc-answer-shell">
              <div className="vc-question-brief">
                <div className="vc-question-meta">
                  {pool.length > 0 && !pinnedQuestion && (
                    <span className="vc-q-pill is-accent">
                      Câu {poolIdx + 1}/{pool.length}
                    </span>
                  )}
                  <span className="vc-q-pill">
                    {TYPE_LABELS[activeQuestion.questionType] || activeQuestion.questionType}
                  </span>
                  <span className="vc-q-pill">
                    {LEVEL_SHORT[activeQuestion.level] || activeQuestion.level}
                  </span>
                  <ReportTriggerButton
                    targetType="AI_QUESTION"
                    targetId={activeQuestion.id}
                    targetPreview={activeQuestion.questionText.slice(0, 80)}
                    label="Báo lỗi"
                  />
                </div>
                <h2 className="vc-question-title">{activeQuestion.questionText}</h2>
              </div>

              {/* Clean Centered Utility Strip — Male Miu Voice Speed & 30s Warmup */}
              <div className="vc-utility-bar" aria-label="Tùy chỉnh tốc độ đọc và thẻ ôn nhanh">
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
                  onClick={() => {
                    setShowFramework((v) => !v);
                    setWarmupStep(0);
                    playCompanionSound("select", companion.soundEnabled);
                  }}
                >
                  {showFramework ? <CaretUp size={14} /> : <CaretDown size={14} />}
                  {showFramework ? "Ẩn thẻ ôn nhanh" : "Ôn nhanh 30s (3 thẻ)"}
                </button>
              </div>

              {showFramework && (() => {
                const warmupCards = [
                  {
                    badge: "Thẻ 1/3 · Nhà tuyển dụng muốn kiểm tra gì?",
                    title: "Ý định ẩn sau câu hỏi",
                    body: activeQuestion.intent,
                  },
                  {
                    badge: "Thẻ 2/3 · Cấu trúc ghi điểm cao",
                    title: "Khung trả lời chuẩn 30 giây",
                    body: activeQuestion.answerFramework,
                  },
                  {
                    badge: "Thẻ 3/3 · Tránh mất điểm oan",
                    title: "Bẫy thường gặp & Tiêu chí Xuất sắc",
                    body:
                      (activeQuestion.commonPitfalls && activeQuestion.commonPitfalls.length > 0
                        ? `Tránh: ${activeQuestion.commonPitfalls.join(" • ")}`
                        : "") +
                      (activeQuestion.rubric?.exceeds
                        ? ` ${activeQuestion.commonPitfalls?.length ? " | " : ""}Mốc Xuất sắc: ${activeQuestion.rubric.exceeds}`
                        : "Nêu rõ đóng góp cá nhân và ít nhất 1 con số đo lường được."),
                  },
                ];
                const card = warmupCards[warmupStep] || warmupCards[0];
                return (
                  <div className="airlearn-warmup-deck" role="region" aria-label="Thẻ ôn nhanh 30 giây">
                    <div className="airlearn-warmup-top">
                      <span className="airlearn-warmup-badge">{card.badge}</span>
                      <div className="airlearn-warmup-dots">
                        {warmupCards.map((_, i) => (
                          <button
                            key={i}
                            type="button"
                            className={`airlearn-warmup-dot ${i === warmupStep ? "is-active" : ""}`}
                            onClick={() => setWarmupStep(i)}
                            aria-label={`Xem thẻ ${i + 1}`}
                          />
                        ))}
                      </div>
                    </div>
                    <h4>{card.title}</h4>
                    <p>{card.body}</p>
                    <div className="airlearn-warmup-nav">
                      <button
                        type="button"
                        className="ciq-toggle-btn"
                        disabled={warmupStep === 0}
                        onClick={() => setWarmupStep((s) => Math.max(0, s - 1))}
                      >
                        ← Thẻ trước
                      </button>
                      {warmupStep < warmupCards.length - 1 ? (
                        <button
                          type="button"
                          className="ciq-toggle-btn is-primary-lite"
                          onClick={() => {
                            setWarmupStep((s) => Math.min(warmupCards.length - 1, s + 1));
                            playCompanionSound("select", companion.soundEnabled);
                          }}
                        >
                          Hiểu rồi, thẻ tiếp →
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="ciq-toggle-btn is-primary-lite"
                          onClick={() => {
                            setShowFramework(false);
                            document.getElementById("quick-answer-input")?.focus();
                          }}
                        >
                          Sẵn sàng trả lời! ✓
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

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
                  onRecordingStateChange={handleRecordingState}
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
                <div className="vc-answer-editor-head">
                  <label htmlFor="quick-answer-input">Nội dung câu trả lời của bạn</label>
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
                  id="quick-answer-input"
                  rows={5}
                  value={answerDraft}
                  onChange={(e) => setAnswerDraft(e.target.value)}
                  placeholder="Nhập trực tiếp câu trả lời vào đây, hoặc bấm nút micro phía trên để nói và tự động chuyển thành văn bản…"
                  maxLength={4000}
                />
                <div className="mock-answer-actions">
                  <small>{formatDotNumber(answerDraft.trim().length)} / 4.000 ký tự</small>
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
                          <strong>{formatDotNumber(evalResult.voiceMetrics.wpm)} từ/phút</strong>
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

                  {/* Interactive Follow-Up Challenge Turn (Airlearn Dialogue Loop) */}
                  {followUpPrompt && (
                    <form onSubmit={handleFollowUpSubmit} className="cat-followup-card">
                      <div className="cat-followup-head">
                        <span className="rag-chip">
                          <Sparkle size={13} weight="fill" /> Vòng hỏi vặn thực chiến (+15 XP · +10 Xu)
                        </span>
                        <strong>{companion.customName} hỏi thêm:</strong>
                        <p>{followUpPrompt}</p>
                      </div>
                      <textarea
                        rows={2}
                        value={followUpDraft}
                        onChange={(e) => setFollowUpDraft(e.target.value)}
                        placeholder="Trả lời nhanh 2–3 câu để chứng minh chiều sâu thực tế của bạn…"
                        maxLength={1500}
                      />
                      <div className="cat-followup-actions">
                        <button
                          type="submit"
                          className="mock-primary-btn"
                          disabled={followUpBusy || followUpDraft.trim().length < 10}
                        >
                          {followUpBusy ? "Đang chấm câu hỏi vặn…" : "Đáp vặn ngay (+10 Xu)"}
                        </button>
                        {followUpFeedback && (
                          <span className="cat-followup-result">{followUpFeedback}</span>
                        )}
                      </div>
                    </form>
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

                      {/* Interactive Card-by-Card Micro-Quiz (Airlearn Style) */}
                      {Array.isArray(microLesson.quiz) && microLesson.quiz.length > 0 && (() => {
                        const q = microLesson.quiz[quizIdx] || microLesson.quiz[0];
                        const picked = quizAnswers[quizIdx];
                        const answered = picked !== undefined;
                        return (
                          <div className="airlearn-quiz-card">
                            <div className="airlearn-quiz-head">
                              <strong>
                                Kiểm tra nhanh {quizIdx + 1}/{microLesson.quiz.length}
                              </strong>
                              <span>Hoàn thành nhận +25 XP · +15 Xu</span>
                            </div>
                            <p className="airlearn-quiz-q">{q.question}</p>
                            <div className="airlearn-quiz-options">
                              {q.options.map((opt, oi) => {
                                const isPicked = picked === oi;
                                const isRight = q.answerIndex === oi;
                                const cls = answered
                                  ? isRight
                                    ? "is-correct"
                                    : isPicked
                                      ? "is-wrong"
                                      : ""
                                  : "";
                                return (
                                  <button
                                    key={oi}
                                    type="button"
                                    disabled={answered}
                                    className={`airlearn-quiz-opt ${cls}`}
                                    onClick={() => void handleSelectQuizOption(quizIdx, oi)}
                                  >
                                    <span className="airlearn-quiz-letter">
                                      {String.fromCharCode(65 + oi)}
                                    </span>
                                    <span>{opt}</span>
                                  </button>
                                );
                              })}
                            </div>
                            {answered && (
                              <div className="airlearn-quiz-explain">
                                <p>{q.explanation}</p>
                                {quizIdx < microLesson.quiz.length - 1 ? (
                                  <button
                                    type="button"
                                    className="ciq-toggle-btn is-primary-lite"
                                    onClick={() => setQuizIdx((i) => i + 1)}
                                  >
                                    Câu kiểm tra tiếp theo →
                                  </button>
                                ) : (
                                  <span className="airlearn-quiz-done">
                                    ✓ Đã hoàn thành bài ôn nhanh! Thử nói lại câu phỏng vấn nhé.
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </section>
                  )}
                </div>
              )}
            </section>
            </div>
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
          companion={companion}
          stylePacks={stylePacks}
          usageSummary={usageSummary}
          onToggleSound={handleToggleCompanionSound}
          onSelectPersona={handleCyclePersona}
          onCompanionSync={(next) => setCompanion(next)}
          onRefreshUsage={refreshCompanionState}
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
              <h3>Câu hỏi đã lưu ({formatDotNumber(savedIds.length)})</h3>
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

      {tab === "tests" && (
        <AiPracticeTestsView domains={domains} highlightedTestId={highlightedTestId} />
      )}
    </div>
  );
}
