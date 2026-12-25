"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ClosedCaptioning,
  Crown,
  Fire,
  Lightbulb,
  SpeakerHigh,
  SpeakerSlash,
  Sparkle,
  VideoCamera,
  VideoCameraSlash,
  Waveform,
  X,
} from "@phosphor-icons/react";
import {
  CAT_QUICK_TIPS,
  DEFAULT_STYLE_PACKS,
  playCompanionSound,
  type CoachPersona,
  type CompanionMood,
  type CompanionState,
  type MascotStylePackConfig,
  type UserUsageSummary,
} from "../lib/ai-companion";
import { AiVideoMascot } from "./ai-video-mascot";
import type { CompanionRewardToast } from "./ai-companion-stage";
import { formatDotNumber } from "../lib/format";

export interface AiVideoCallStageProps {
  companion: CompanionState;
  stylePacks?: Record<CoachPersona, MascotStylePackConfig>;
  usageSummary?: UserUsageSummary | null;
  mood: CompanionMood;
  jawOpen: number;
  mouthWidth?: number;
  wordProgress?: number; // 0..1 karaoke progress while Miu speaks
  micEnergy: number;
  isListening?: boolean;
  subtitleText: string;
  subtitleSpeaker?: string;
  liveTranscript?: string;
  contextLabel?: string; // e.g. "Backend Dev · Mid · Câu 2/6"
  ttfaLabel?: string; // e.g. "⚡ 0.68s" or "⚡ Cache 0.03s"
  rewardToast?: CompanionRewardToast | null;
  onToggleSound: () => void;
  onSelectPersona: (next: CoachPersona) => void;
  onCustomTip?: (tip: string) => void;
  dockActions?: ReactNode;
  starHints?: Array<{ letter: string; text: string }>;
}

const DEFAULT_STAR_HINTS = [
  { letter: "S", text: "Nêu rõ bối cảnh, mục tiêu hoặc rào cản lớn nhất trong tình huống." },
  { letter: "T", text: "Xác định rõ vai trò và trách nhiệm trực tiếp của bản thân bạn." },
  { letter: "A", text: "Trình bày 2–3 hành động cụ thể, quyết định hoặc bước ngoặt bạn thực hiện." },
  { letter: "R", text: "Đưa ra kết quả đo lường bằng số liệu (%, doanh thu, thời gian) và bài học rút ra." },
];

const MOOD_LABELS: Record<CompanionMood, string> = {
  idle: "Sẵn sàng phỏng vấn",
  speaking: "Đang nói trực tiếp…",
  listening: "Đang lắng nghe bạn…",
  pondering: "Đang suy ngẫm câu trả lời…",
  thinking: "Đang chấm điểm & phân tích…",
  celebrating: "Xuất sắc lắm!",
  encouraging: "Khá ổn — nâng lên 85+!",
  coaching: "Ôn nhanh 2 phút cùng Miu",
  proud: "Rất ấn tượng!",
  alert: "Cảnh báo nội dung bất thường",
};

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function AiVideoCallStage({
  companion,
  stylePacks,
  usageSummary,
  mood,
  jawOpen,
  mouthWidth = 0,
  wordProgress = 1,
  micEnergy,
  isListening = false,
  subtitleText,
  subtitleSpeaker,
  liveTranscript,
  contextLabel,
  ttfaLabel,
  rewardToast,
  onToggleSound,
  onSelectPersona,
  onCustomTip,
  dockActions,
  starHints,
}: AiVideoCallStageProps) {
  const packs = stylePacks || DEFAULT_STYLE_PACKS;
  const activePack = packs.friendly || DEFAULT_STYLE_PACKS.friendly;

  const [tipIdx, setTipIdx] = useState(0);
  const [ccOpen, setCcOpen] = useState(true);
  const [starOpen, setStarOpen] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const resolvedStarHints = starHints && starHints.length > 0 ? starHints : DEFAULT_STAR_HINTS;

  // Opt-in strictly local-only mirror webcam in candidate PiP (NEVER uploaded)
  const [camOn, setCamOn] = useState(false);
  const [camError, setCamError] = useState("");
  const camVideoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const stopMirrorCam = () => {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((tr) => tr.stop());
      camStreamRef.current = null;
    }
    if (camVideoRef.current) {
      camVideoRef.current.srcObject = null;
    }
    setCamOn(false);
  };

  useEffect(() => () => stopMirrorCam(), []);

  async function toggleMirrorCam() {
    if (camOn) {
      stopMirrorCam();
      return;
    }
    setCamError("");
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCamError("Trình duyệt không hỗ trợ camera.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 320 }, height: { ideal: 240 } },
        audio: false,
      });
      camStreamRef.current = stream;
      setCamOn(true);
      requestAnimationFrame(() => {
        if (camVideoRef.current) {
          camVideoRef.current.srcObject = stream;
        }
      });
    } catch {
      setCamError("Chưa cấp quyền camera.");
    }
  }

  const handlePoke = () => {
    playCompanionSound("tap", companion.soundEnabled);
    const nextTip = CAT_QUICK_TIPS[tipIdx % CAT_QUICK_TIPS.length];
    setTipIdx((n) => n + 1);
    onCustomTip?.(nextTip);
  };

  // Determine subtitle content & karaoke cursor
  const showingCandidate = Boolean(isListening && liveTranscript && liveTranscript.trim().length > 0);
  const displaySpeaker = showingCandidate
    ? "BẠN · ĐANG TRẢ LỜI TRỰC TIẾP"
    : subtitleSpeaker || `${activePack.name.toUpperCase()} · PHỎNG VẤN VIÊN`;
  const displaySentence = showingCandidate ? liveTranscript!.trim() : subtitleText;
  const words = displaySentence ? displaySentence.split(/\s+/).filter(Boolean) : [];
  const activeWordIdx =
    mood === "speaking" && !showingCandidate && words.length > 0
      ? Math.min(words.length - 1, Math.floor(Math.max(0, Math.min(1, wordProgress)) * words.length))
      : words.length;

  const evalQuota = usageSummary?.usage?.find((u) => u.feature === "mockEvalDaily");
  const ttsQuota = usageSummary?.usage?.find((u) => u.feature === "voiceTtsDaily");

  return (
    <section
      className={`st-studio-grid ${starOpen ? "star-open" : ""}`}
      aria-label={`Phòng phỏng vấn trực tuyến cùng ${activePack.name}`}
    >
      {/* Main Teams/Zoom Video Stage (12 cols default, 8 cols when STAR sidebar open) */}
      <div className="st-studio-shell">
        {/* 1. TEAMS/ZOOM TOP MEETING HEADER BAR */}
        <div className="st-studio-topbar">
          <div className="st-studio-topbar-left">
            <span className="st-live-badge">
              <span className={`st-live-dot ${isListening ? "recording" : ""}`} aria-hidden="true" />
              <span>{MOOD_LABELS[mood]}</span>
            </span>
            <span className="st-mono" style={{ fontSize: 13, color: "var(--st-stage-ink)" }}>
              {formatElapsed(elapsedSec)}
            </span>
            {contextLabel && (
              <>
                <span style={{ color: "var(--st-stage-border)" }} aria-hidden="true">|</span>
                <span style={{ fontSize: 13, fontWeight: 600, color: "var(--st-stage-ink-muted)" }}>
                  {contextLabel}
                </span>
              </>
            )}
          </div>
        </div>

        {/* 2. LARGE THEATER PARTICIPANT CANVAS */}
        <div className="st-studio-canvas">
          <AiVideoMascot
            stylePack="friendly"
            packConfig={activePack}
            mood={mood}
            jawOpen={jawOpen}
            mouthWidth={mouthWidth}
            micEnergy={micEnergy}
            onPoke={handlePoke}
          />

          {/* Bottom-Left Active Speaker Nameplate */}
          <div className="st-studio-nameplate">
            <Waveform size={16} weight="bold" style={{ color: "var(--st-stage-active)" }} />
            <span>{activePack.name} (AI)</span>
          </div>

          {/* Bottom-Center Live Subtitle / Question Banner */}
          {ccOpen && displaySentence && (
            <div className="st-studio-caption" role="status" aria-live="polite">
              <div className="st-studio-caption-head">
                <span style={{ color: showingCandidate ? "#38bdf8" : "var(--st-stage-active)" }}>
                  {displaySpeaker}
                </span>
                {rewardToast && (rewardToast.xpEarned > 0 || rewardToast.coinsEarned > 0) && (
                  <span style={{ color: "#fbbf24" }}>
                    +{formatDotNumber(rewardToast.xpEarned)} XP
                  </span>
                )}
              </div>
              <p>
                {words.map((w, i) => (
                  <span
                    key={i}
                    style={{
                      opacity: i <= activeWordIdx ? 1 : 0.78,
                      color:
                        i === activeWordIdx && mood === "speaking" && !showingCandidate
                          ? "#6ee7b7"
                          : "var(--st-stage-ink)",
                    }}
                  >
                    {w}{" "}
                  </span>
                ))}
              </p>
            </div>
          )}

          {/* Bottom-Right Self-View Participant Tile (16:9 PiP) */}
          <div className="st-studio-pip">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "2px 8px",
                  borderRadius: 9999,
                  background: "var(--st-stage-bg)",
                  border: "1px solid var(--st-stage-border)",
                  fontSize: 11,
                  fontWeight: 600,
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 9999,
                    background: isListening ? "#ef4444" : "var(--st-stage-active)",
                  }}
                />
                <span>{isListening ? "Đang nói" : "Mic sẵn sàng"}</span>
              </span>
              <button
                type="button"
                onClick={() => void toggleMirrorCam()}
                aria-label={camOn ? "Tắt camera gương" : "Bật camera gương"}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 9999,
                  background: "var(--st-stage-bg)",
                  border: "1px solid var(--st-stage-border)",
                  color: camOn ? "var(--st-stage-active)" : "var(--st-stage-ink-muted)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                {camOn ? <VideoCamera size={14} weight="fill" /> : <VideoCameraSlash size={14} />}
              </button>
            </div>

            {camOn ? (
              <video
                ref={camVideoRef}
                autoPlay
                muted
                playsInline
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  transform: "scaleX(-1)",
                  zIndex: -1,
                }}
              />
            ) : (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 3, margin: "auto 0" }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9999,
                    background: "#14532d",
                    border: "1px solid var(--st-stage-border)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 12,
                    fontWeight: 700,
                    color: "#fff",
                  }}
                >
                  Tôi
                </div>
                <span style={{ fontSize: 11, color: "var(--st-stage-ink-muted)" }}>
                  {camError || "Camera đang tắt"}
                </span>
              </div>
            )}

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: "var(--st-stage-ink)" }}>
                Bạn (Ứng viên)
              </span>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: 14 }} aria-hidden="true">
                {[0.45, 0.85, 0.6, 1].map((mult, idx) => {
                  const h = isListening
                    ? Math.max(4, Math.min(14, Math.round((0.25 + micEnergy * mult) * 14)))
                    : 4 + (idx % 2) * 4;
                  return (
                    <span
                      key={idx}
                      style={{
                        width: 3,
                        height: h,
                        borderRadius: 9999,
                        background: "var(--st-stage-active)",
                      }}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* 3. TEAMS/ZOOM BOTTOM MEETING CONTROL DOCK */}
        <div className="st-studio-dock">
          <div className="st-studio-dock-controls">
            <button
              type="button"
              className="st-dock-btn"
              aria-pressed={camOn}
              onClick={() => void toggleMirrorCam()}
            >
              {camOn ? <VideoCamera size={17} weight="fill" /> : <VideoCameraSlash size={17} />}
              <span>{camOn ? "Tắt Camera" : "Bật Camera"}</span>
            </button>

            <button
              type="button"
              className="st-dock-btn"
              aria-pressed={ccOpen}
              onClick={() => setCcOpen((v) => !v)}
            >
              <ClosedCaptioning size={17} weight={ccOpen ? "fill" : "regular"} />
              <span>Phụ đề</span>
            </button>

            <button
              type="button"
              className="st-dock-btn"
              aria-expanded={starOpen}
              onClick={() => setStarOpen((v) => !v)}
            >
              <Lightbulb size={17} weight={starOpen ? "fill" : "regular"} />
              <span>Gợi ý STAR</span>
            </button>

            <button
              type="button"
              className="st-dock-btn"
              aria-pressed={companion.soundEnabled}
              onClick={onToggleSound}
            >
              {companion.soundEnabled ? <SpeakerHigh size={17} /> : <SpeakerSlash size={17} />}
              <span>{companion.soundEnabled ? "Âm bật" : "Âm tắt"}</span>
            </button>
          </div>

          {dockActions && (
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              {dockActions}
            </div>
          )}
        </div>

        {/* 4. COMPACT TELEMETRY & QUOTA FOOTER STRIP */}
        <div className="vc-meta-strip">
          <div className="vc-meta-left">
            <span className="vc-meta-chip">
              <Fire size={14} weight="fill" style={{ color: "#f97316" }} />
              Chuỗi <b>{formatDotNumber(companion.streakDays)}</b> ngày
            </span>
            <span className="vc-meta-chip">
              <Sparkle size={14} weight="fill" style={{ color: "#10b981" }} />
              Cấp <b>{formatDotNumber(companion.level)}</b> ({formatDotNumber(companion.xpTotal)} XP)
            </span>
            <span className="vc-meta-chip">
              Mục tiêu: <b>{formatDotNumber(companion.dailyCompleted)}/{formatDotNumber(companion.dailyGoalTarget)}</b> câu
            </span>
          </div>
          {usageSummary && (
            <div className="vc-meta-right">
              <span className="vc-meta-chip">
                <Crown size={13} weight="fill" style={{ color: "#eab308" }} />
                Gói <b>{usageSummary.plan.name}</b>
              </span>
              {evalQuota && (
                <span className="vc-meta-chip">
                  Chấm AI: <b>{evalQuota.unlimited ? "∞" : `${formatDotNumber(evalQuota.remaining)}/${formatDotNumber(evalQuota.limit)}`}</b>
                </span>
              )}
              {ttsQuota && (
                <span className="vc-meta-chip">
                  Giọng AI: <b>{ttsQuota.unlimited ? "∞" : `${formatDotNumber(ttsQuota.remaining)}/${formatDotNumber(ttsQuota.limit)}`}</b>
                </span>
              )}
              {(usageSummary.bonusCredits?.total ?? 0) > 0 && (
                <span className="vc-meta-chip" style={{ color: "#10b981" }}>
                  <Sparkle size={13} weight="fill" />
                  Lượt thưởng: <b>+{formatDotNumber(usageSummary.bonusCredits?.total)}</b>
                </span>
              )}
              <Link href="/pricing" className="vc-upgrade-link">
                Nâng cấp →
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Collapsible STAR Coaching Side Panel (Hidden by Default for Clean Focus) */}
      {starOpen && (
        <aside className="st-star-drawer" aria-label="Gợi ý cấu trúc STAR">
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                paddingBottom: 12,
                borderBottom: "1px solid var(--st-line)",
              }}
            >
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "var(--st-ink)" }}>
                Gợi ý cấu trúc STAR
              </h2>
              <button
                type="button"
                aria-label="Ẩn bảng gợi ý STAR"
                onClick={() => setStarOpen(false)}
                className="adm-icon-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {resolvedStarHints.map((item) => (
                <div key={item.letter} style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                  <span className="st-star-letter">{item.letter}</span>
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: "var(--st-ink-2)" }}>
                    {item.text}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div
            style={{
              paddingTop: 12,
              borderTop: "1px solid var(--st-line)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              fontSize: 12,
              color: "var(--st-ink-2)",
            }}
          >
            <span>
              {usageSummary?.plan?.name || "HMB Life"} · Cấp {formatDotNumber(companion.level)} ({formatDotNumber(companion.xpTotal)} XP)
            </span>
          </div>
        </aside>
      )}
    </section>
  );
}
