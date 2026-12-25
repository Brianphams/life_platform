"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  DEFAULT_STYLE_PACKS,
  type CoachPersona,
  type CompanionMood,
  type MascotSpriteKey,
  type MascotStylePackConfig,
} from "../lib/ai-companion";

const ALL_SPRITE_KEYS: readonly MascotSpriteKey[] = [
  "idle",
  "speaking",
  "listening",
  "thinking",
  "celebrating",
  "encouraging",
  "proud",
  "alert",
];

interface Props {
  stylePack?: CoachPersona;
  packConfig?: MascotStylePackConfig;
  mood?: CompanionMood;
  mouthLevel?: number; // 0 = closed, 1..3 = open talking
  micEnergy?: number; // 0..1 while listening
  size?: number;
  interactive?: boolean;
  onPoke?: () => void;
  className?: string;
}

const BACKDROP_STYLES: Record<
  string,
  { top: string; mid: string; bottom: string; accent: string; dark?: boolean }
> = {
  office_day: { top: "#eef6f3", mid: "#e4f0ec", bottom: "#d2e5df", accent: "#0f766e" },
  cafe_warm: { top: "#fbf3e6", mid: "#f5e6d0", bottom: "#e7d0b3", accent: "#a47551" },
  studio_emerald: { top: "#0c2723", mid: "#113d37", bottom: "#0f524a", accent: "#34d399", dark: true },
  night_skyline: { top: "#0b1326", mid: "#15233d", bottom: "#1e3354", accent: "#38bdf8", dark: true },
};

function resolveSpriteKey(
  mood: CompanionMood,
  mouthLevel: number,
  blinking: boolean,
  poked: boolean,
): MascotSpriteKey {
  if (poked) return "encouraging";
  if (mood === "speaking") return mouthLevel >= 1 ? "speaking" : "idle";
  if (mood === "listening") return "listening";
  if (mood === "pondering") return "thinking";
  if (mood === "thinking") return "thinking";
  if (mood === "celebrating") return "celebrating";
  if (mood === "encouraging") return "encouraging";
  if (mood === "proud") return "proud";
  if (mood === "alert") return "alert";
  if (mood === "coaching") return "listening";
  if (blinking) return "proud";
  return "idle";
}

/**
 * Pure Full-Outfit 3D Zootopia Mascot Renderer (Zero SVG clothing/glasses overlays).
 * Switching Coach Style swaps the entire Admin-managed 3D outfit pack & studio ambiance.
 */
export function AiCompanionAvatar({
  stylePack = "friendly",
  packConfig,
  mood = "idle",
  mouthLevel = 0,
  micEnergy = 0,
  size = 212,
  interactive = true,
  onPoke,
  className = "",
}: Props) {
  const uid = useId().replace(/:/g, "");
  const pack = packConfig || DEFAULT_STYLE_PACKS.friendly;
  const bg = BACKDROP_STYLES[pack.backdrop] || BACKDROP_STYLES.office_day;

  const [blinking, setBlinking] = useState(false);
  const [poked, setPoked] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const [perfTier, setPerfTier] = useState<"high" | "balanced" | "lite">("balanced");
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const syncTier = () => {
      const t = document.documentElement.dataset.perfTier;
      setPerfTier(t === "high" || t === "lite" ? t : "balanced");
    };
    syncTier();
    window.addEventListener("life:perf-tier", syncTier);
    return () => window.removeEventListener("life:perf-tier", syncTier);
  }, []);

  // Natural blinking into real 3D closed-eyelid `proud.webp` (paused on lite tier)
  useEffect(() => {
    if (perfTier === "lite") return;
    let t1: number | undefined;
    let t2: number | undefined;
    const schedule = () => {
      const delay = 3100 + Math.random() * 2700;
      t1 = window.setTimeout(() => {
        setBlinking(true);
        t2 = window.setTimeout(() => {
          setBlinking(false);
          schedule();
        }, 150);
      }, delay);
    };
    schedule();
    return () => {
      if (t1) window.clearTimeout(t1);
      if (t2) window.clearTimeout(t2);
    };
  }, [perfTier]);

  // Subtle 3D perspective head-follow tilt on high-performance desktop devices
  useEffect(() => {
    if (perfTier !== "high" || !interactive) {
      setTilt({ rx: 0, ry: 0 });
      return;
    }
    const onMove = (e: MouseEvent) => {
      const el = wrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height * 0.45;
      const dx = Math.max(-1, Math.min(1, (e.clientX - cx) / 340));
      const dy = Math.max(-1, Math.min(1, (e.clientY - cy) / 300));
      setTilt({
        ry: Math.round(dx * 7 * 10) / 10,
        rx: Math.round(-dy * 5 * 10) / 10,
      });
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMove);
  }, [perfTier, interactive]);

  const handleClick = () => {
    if (!interactive) return;
    setPoked(true);
    window.setTimeout(() => setPoked(false), 950);
    onPoke?.();
  };

  const activeKey = resolveSpriteKey(mood, mouthLevel, blinking, poked);
  const micScale =
    mood === "listening" || mood === "pondering"
      ? 1 + Math.min(0.24, micEnergy * 0.28)
      : 1;

  // On `lite` hardware render only the active sprite to save memory; otherwise preload all 8 for 0ms crossfade
  const keysToRender: readonly MascotSpriteKey[] =
    perfTier === "lite" ? [activeKey] : ALL_SPRITE_KEYS;

  return (
    <div
      ref={wrapRef}
      className={`cat-avatar-wrap cat-zootopia-stage is-mood-${mood} ${poked ? "is-poked" : ""} ${perfTier === "lite" ? "is-lite" : ""} ${className}`}
      style={{
        width: size,
        height: size,
        background: `linear-gradient(180deg, ${bg.top} 0%, ${bg.mid} 55%, ${bg.bottom} 100%)`,
      }}
      onClick={handleClick}
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? `Chạm vào ${pack.name} để nhận mẹo phỏng vấn` : undefined}
      onKeyDown={(e) => {
        if (interactive && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          handleClick();
        }
      }}
    >
      {/* Layer 1: Clean Studio Ambiance Backdrop */}
      <svg viewBox="0 0 512 512" className="cat-backdrop-layer" aria-hidden="true">
        <defs>
          <radialGradient id={`studioGlow-${uid}`} cx="50%" cy="42%" r="54%">
            <stop
              offset="0%"
              stopColor={bg.dark ? bg.accent : "#ffffff"}
              stopOpacity={bg.dark ? "0.28" : "0.78"}
            />
            <stop offset="100%" stopColor={bg.bottom} stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect x="0" y="0" width="512" height="512" fill={`url(#studioGlow-${uid})`} />

        {pack.backdrop === "office_day" && (
          <g opacity="0.5">
            <rect x="38" y="42" width="144" height="176" rx="14" fill="#ffffff" />
            <line x1="110" y1="42" x2="110" y2="218" stroke="#cbd5e1" strokeWidth="4" />
            <line x1="38" y1="128" x2="182" y2="128" stroke="#cbd5e1" strokeWidth="4" />
            <circle cx="426" cy="96" r="56" fill="#ffffff" opacity="0.5" />
          </g>
        )}
        {pack.backdrop === "cafe_warm" && (
          <g opacity="0.48">
            <circle cx="96" cy="92" r="58" fill="#fde68a" />
            <rect x="320" y="76" width="136" height="14" rx="7" fill="#b89572" />
            <rect x="342" y="46" width="24" height="30" rx="4" fill="#92400e" />
            <rect x="376" y="38" width="28" height="38" rx="4" fill="#0f766e" />
          </g>
        )}
        {pack.backdrop === "studio_emerald" && (
          <g>
            <circle cx="256" cy="236" r="188" fill="#10b981" opacity="0.14" />
            <circle
              cx="256"
              cy="236"
              r="138"
              stroke="#5eead4"
              strokeWidth="2.5"
              strokeDasharray="10 10"
              opacity="0.38"
              fill="none"
            />
          </g>
        )}
        {pack.backdrop === "night_skyline" && (
          <g>
            <rect x="34" y="182" width="58" height="220" fill="#1e293b" opacity="0.82" />
            <rect x="102" y="132" width="66" height="270" fill="#334155" opacity="0.72" />
            <rect x="352" y="152" width="70" height="250" fill="#1e293b" opacity="0.82" />
            <circle cx="418" cy="78" r="22" fill="#fef08a" opacity="0.88" />
            <rect x="118" y="158" width="10" height="10" rx="2" fill="#fde68a" opacity="0.85" />
            <rect x="368" y="176" width="10" height="10" rx="2" fill="#38bdf8" opacity="0.75" />
          </g>
        )}

        {/* Acoustic Listening Halo behind cat */}
        {(mood === "listening" || (mood === "pondering" && micEnergy > 0.05)) && (
          <g className="cat-mic-ring">
            <circle
              cx="256"
              cy="228"
              r={154 * micScale}
              fill="none"
              stroke={bg.accent}
              strokeWidth="6"
              strokeOpacity="0.45"
            />
            <circle
              cx="256"
              cy="228"
              r={182 * micScale}
              fill="none"
              stroke={bg.accent}
              strokeWidth="3"
              strokeOpacity="0.22"
            />
          </g>
        )}
      </svg>

      {/* Layer 2: Pure Full-Outfit 3D Zootopia WebP Sprites (Zero slapped-on clothing overlays) */}
      <div
        className={`cat-zootopia-rig ${mood === "speaking" && mouthLevel >= 1 ? "is-talking-beat" : ""}`}
        style={
          perfTier === "high" && interactive
            ? {
                transform: `perspective(680px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
              }
            : undefined
        }
      >
        <div className="cat-sprite-stack">
          {keysToRender.map((key) => {
            const isActive = key === activeKey;
            const spriteSrc =
              pack.sprites?.[key] ||
              `/images/mascot/zootopia-cat/friendly/${key}.webp`;
            return (
              <img
                key={`${pack.id}-${key}-${spriteSrc}`}
                src={spriteSrc}
                alt={isActive ? `${pack.name} — ${pack.outfitLabel}` : ""}
                aria-hidden={!isActive}
                draggable={false}
                decoding="async"
                className={`cat-sprite-img ${isActive ? "is-visible" : ""}`}
                style={{ objectFit: "contain", objectPosition: "center bottom" }}
              />
            );
          })}
        </div>

        {/* Minimal Ambient Mood FX only (thinking dots, celebration sparkles, alert icon) */}
        <svg viewBox="0 0 512 512" className="cat-overlay-svg" aria-hidden="true">
          {(mood === "thinking" || mood === "pondering") && (
            <g className="cat-think-dots">
              <circle cx="404" cy="116" r="8" fill={bg.accent} opacity={mood === "thinking" ? "0.65" : "0.42"} />
              <circle cx="430" cy="88" r="11" fill={bg.accent} opacity={mood === "thinking" ? "0.85" : "0.58"} />
              <circle cx="458" cy="58" r="14" fill={bg.accent} opacity={mood === "thinking" ? "1" : "0.72"} />
            </g>
          )}
          {(mood === "celebrating" || mood === "proud" || poked) && (
            <g className="cat-sparkles">
              <path d="M74 86 L80 102 L96 108 L80 114 L74 130 L68 114 L52 108 L68 102 Z" fill="#facc15" />
              <path d="M430 78 L435 90 L447 95 L435 100 L430 112 L425 100 L413 95 L425 90 Z" fill="#10b981" />
              <circle cx="96" cy="168" r="8" fill="#fb7185" />
              <circle cx="424" cy="164" r="7" fill="#38bdf8" />
            </g>
          )}
          {mood === "alert" && (
            <g transform="translate(404, 44)">
              <circle cx="34" cy="34" r="30" fill="#ef4444" />
              <rect x="30.5" y="16" width="7" height="22" rx="3.5" fill="#ffffff" />
              <circle cx="34" cy="48" r="4.5" fill="#ffffff" />
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
