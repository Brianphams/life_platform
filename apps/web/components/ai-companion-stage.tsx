"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Crown,
  Fire,
  SpeakerHigh,
  SpeakerSlash,
  Sparkle,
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
import { AiCompanionAvatar } from "./ai-companion-avatar";
import { formatDotNumber } from "../lib/format";

export interface CompanionRewardToast {
  xpEarned: number;
  coinsEarned: number;
  leveledUp: boolean;
  newLevel: number;
  cappedReason?: string | null;
}

export function AiCompanionStage({
  companion,
  stylePacks,
  usageSummary,
  mood,
  mouthLevel,
  micEnergy,
  speechText,
  rewardToast,
  onToggleSound,
  onSelectPersona,
  onCustomTip,
}: {
  companion: CompanionState;
  stylePacks?: Record<CoachPersona, MascotStylePackConfig>;
  usageSummary?: UserUsageSummary | null;
  mood: CompanionMood;
  mouthLevel: number;
  micEnergy: number;
  speechText: string;
  rewardToast?: CompanionRewardToast | null;
  onToggleSound: () => void;
  onSelectPersona: (next: CoachPersona) => void;
  onCustomTip?: (tip: string) => void;
}) {
  const [tipIdx, setTipIdx] = useState(0);
  const packs = stylePacks || DEFAULT_STYLE_PACKS;
  const activePack = packs.friendly || DEFAULT_STYLE_PACKS.friendly;

  const handlePoke = () => {
    playCompanionSound("tap", companion.soundEnabled);
    const nextTip = CAT_QUICK_TIPS[tipIdx % CAT_QUICK_TIPS.length];
    setTipIdx((n) => n + 1);
    onCustomTip?.(nextTip);
  };

  const moodLabel: Record<CompanionMood, string> = {
    idle: "Sẵn sàng đồng hành",
    speaking: "Đang đọc câu hỏi…",
    listening: "Đang lắng nghe bạn…",
    pondering: "Đang suy ngẫm câu trả lời của bạn…",
    thinking: "Đang phân tích & chấm điểm…",
    celebrating: "Xuất sắc lắm!",
    encouraging: "Khá ổn — nâng nhẹ lên 85+!",
    coaching: "Cùng ôn nhanh 2 phút nhé!",
    proud: "Rất tự hào về bạn!",
    alert: "Cảnh báo nội dung bất thường",
  };

  const goalPct = Math.min(
    100,
    Math.round((companion.dailyCompleted / Math.max(1, companion.dailyGoalTarget)) * 100),
  );

  const evalQuota = usageSummary?.usage?.find((u) => u.feature === "mockEvalDaily");
  const ttsQuota = usageSummary?.usage?.find((u) => u.feature === "voiceTtsDaily");

  return (
    <aside className="cat-stage-card" aria-label={`Trợ lý ${activePack.name}`}>
      <div className="cat-stage-top">
        <div className="cat-stage-identity">
          <strong>{activePack.name}</strong>
          <span className={`cat-mood-pill is-${mood}`}>{moodLabel[mood]}</span>
        </div>
        <div className="cat-stage-tools">
          <button
            type="button"
            className="cat-tool-icon-btn"
            onClick={onToggleSound}
            title={companion.soundEnabled ? "Tắt âm phản hồi" : "Bật âm phản hồi"}
            aria-label={companion.soundEnabled ? "Tắt âm phản hồi" : "Bật âm phản hồi"}
          >
            {companion.soundEnabled ? <SpeakerHigh size={15} /> : <SpeakerSlash size={15} />}
          </button>
        </div>
      </div>

      <div className="cat-stage-visual">
        <AiCompanionAvatar
          stylePack="friendly"
          packConfig={activePack}
          mood={mood}
          mouthLevel={mouthLevel}
          micEnergy={micEnergy}
          size={218}
          onPoke={handlePoke}
        />
        <span className="cat-poke-hint">
          {activePack.outfitLabel} · Chạm vào mèo để nhận mẹo
        </span>
      </div>

      <div className="cat-speech-bubble" role="status" aria-live="polite">
        <p>{speechText}</p>
        {rewardToast && (rewardToast.xpEarned > 0 || rewardToast.coinsEarned > 0) && (
          <div className="cat-reward-pop">
            <span>+{rewardToast.xpEarned} XP</span>
            {rewardToast.leveledUp && (
              <span className="is-levelup">Lên Cấp {rewardToast.newLevel}!</span>
            )}
          </div>
        )}
      </div>

      {/* Streak + Level + Daily Goal */}
      <div className="cat-stats-grid is-two">
        <div className="cat-stat-pill" title={`Kỷ lục chuỗi: ${formatDotNumber(companion.bestStreakDays)} ngày`}>
          <Fire size={15} weight="fill" style={{ color: "#f97316" }} />
          <div>
            <strong>{formatDotNumber(companion.streakDays)} ngày</strong>
            <small>Chuỗi luyện</small>
          </div>
        </div>
        <div className="cat-stat-pill">
          <Sparkle size={15} weight="fill" style={{ color: "#10b981" }} />
          <div>
            <strong>Cấp {formatDotNumber(companion.level)}</strong>
            <small>{formatDotNumber(companion.xpTotal)} XP</small>
          </div>
        </div>
      </div>

      <div className="cat-progress-block">
        <div className="cat-progress-row">
          <span>Mục tiêu hôm nay</span>
          <strong>
            {formatDotNumber(companion.dailyCompleted)}/{formatDotNumber(companion.dailyGoalTarget)} câu
          </strong>
        </div>
        <div className="cat-progress-track">
          <div className="cat-progress-fill" style={{ width: `${goalPct}%` }} />
        </div>
      </div>

      {/* Live Service Plan Quota Strip */}
      {usageSummary && (
        <div className="cat-quota-box">
          <div className="cat-quota-top">
            <span>
              <Crown size={13} weight="fill" style={{ color: "#eab308" }} /> Gói{" "}
              <strong>{usageSummary.plan.name}</strong>
            </span>
            <Link href="/pricing" className="cat-quota-upgrade">
              Nâng cấp →
            </Link>
          </div>
          <div className="cat-quota-metrics">
            {evalQuota && (
              <span>
                Chấm AI:{" "}
                <strong>
                  {evalQuota.unlimited ? "∞" : `${formatDotNumber(evalQuota.remaining)}/${formatDotNumber(evalQuota.limit)}`}
                </strong>
              </span>
            )}
            {ttsQuota && (
              <span>
                Giọng AI:{" "}
                <strong>
                  {ttsQuota.unlimited ? "∞" : `${formatDotNumber(ttsQuota.remaining)}/${formatDotNumber(ttsQuota.limit)}`}
                </strong>
              </span>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
