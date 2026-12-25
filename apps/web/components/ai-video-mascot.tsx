"use client";

import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_STYLE_PACKS,
  type CoachPersona,
  type CompanionMood,
  type MascotSpriteKey,
  type MascotStylePackConfig,
  type MascotVideoKey,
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

const STUDIO_THEMES: Record<
  string,
  { top: string; mid: string; bot: string; glow: string; ring: string }
> = {
  office_day: {
    top: "#1b3c37",
    mid: "#102527",
    bot: "#091418",
    glow: "rgba(52, 211, 153, 0.22)",
    ring: "rgba(52, 211, 153, 0.42)",
  },
  cafe_warm: {
    top: "#3a2a1e",
    mid: "#231914",
    bot: "#120d0a",
    glow: "rgba(251, 191, 36, 0.22)",
    ring: "rgba(251, 191, 36, 0.38)",
  },
  studio_emerald: {
    top: "#0e3b35",
    mid: "#092322",
    bot: "#051315",
    glow: "rgba(45, 212, 191, 0.24)",
    ring: "rgba(45, 212, 191, 0.44)",
  },
  night_skyline: {
    top: "#172542",
    mid: "#0e172a",
    bot: "#070c16",
    glow: "rgba(56, 189, 248, 0.22)",
    ring: "rgba(56, 189, 248, 0.42)",
  },
};

function mapMoodToVideoKey(mood: CompanionMood): MascotVideoKey {
  if (mood === "speaking") return "speaking";
  if (mood === "listening" || mood === "coaching") return "listening";
  if (mood === "pondering" || mood === "thinking") return "pondering";
  if (mood === "celebrating" || mood === "proud" || mood === "encouraging") return "celebrating";
  return "idle";
}

function mapMoodToBaseSprite(mood: CompanionMood, poked: boolean): MascotSpriteKey {
  if (poked) return "encouraging";
  if (mood === "listening" || mood === "coaching") return "listening";
  if (mood === "pondering" || mood === "thinking") return "thinking";
  if (mood === "celebrating") return "celebrating";
  if (mood === "encouraging") return "encouraging";
  if (mood === "proud") return "proud";
  if (mood === "alert") return "alert";
  return "idle";
}

export interface AiVideoMascotProps {
  stylePack: CoachPersona;
  packConfig?: MascotStylePackConfig;
  mood: CompanionMood;
  jawOpen: number; // 0..1 real-time FFT jaw openness from PipelinedSpeechPlayer
  mouthWidth?: number; // 0..1 vowel spread
  micEnergy: number; // 0..1 candidate voice energy while listening
  onPoke?: () => void;
}

/**
 * Dual-Mode Video-Call Mascot Renderer:
 * 1) Real seamless looping .webm/.mp4 studio videos when configured in Admin Mascot Packs.
 * 2) 60fps HTML5 <canvas> 2.5D Procedural Animation & Real-Time FFT Lip-Sync Engine using the
 *    real 3D Zootopia Miu sprites (organic breathing, aperiodic head sway, empathetic nodding,
 *    2-stage random double-blinking, continuous jaw alpha cross-blend — ZERO 2-frame flipbook!).
 * Automatically adapts to 3 hardware tiers (`high` 60fps / `balanced` 30fps / `lite` CSS GPU-only).
 */
export function AiVideoMascot({
  stylePack,
  packConfig,
  mood,
  jawOpen,
  mouthWidth = 0,
  micEnergy,
  onPoke,
}: AiVideoMascotProps) {
  const pack = packConfig || DEFAULT_STYLE_PACKS[stylePack] || DEFAULT_STYLE_PACKS.friendly;
  const studio = STUDIO_THEMES[pack.backdrop] || STUDIO_THEMES.office_day;
  const videoKey = mapMoodToVideoKey(mood);
  const activeVideoUrl = pack.videos?.[videoKey] || pack.videos?.idle || "";

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const imagesRef = useRef<Partial<Record<MascotSpriteKey, HTMLImageElement>>>({});
  const pointerRef = useRef({ x: 0, y: 0 });
  const livePropsRef = useRef({ mood, jawOpen, mouthWidth, micEnergy, poked: false });
  const [poked, setPoked] = useState(false);
  const [perfTier, setPerfTier] = useState<"high" | "balanced" | "lite">("balanced");

  livePropsRef.current = { mood, jawOpen, mouthWidth, micEnergy, poked };

  useEffect(() => {
    const syncTier = () => {
      const t = document.documentElement.dataset.perfTier;
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      setPerfTier(reduced ? "lite" : t === "high" || t === "lite" ? t : "balanced");
    };
    syncTier();
    window.addEventListener("life:perf-tier", syncTier);
    return () => window.removeEventListener("life:perf-tier", syncTier);
  }, []);

  // Preload all 8 Zootopia 3D sprites for the active style pack so 60fps cross-blending never flickers
  useEffect(() => {
    if (activeVideoUrl) return;
    let cancelled = false;
    const loaded: Partial<Record<MascotSpriteKey, HTMLImageElement>> = {};
    for (const k of ALL_SPRITE_KEYS) {
      const url = pack.sprites[k] || DEFAULT_STYLE_PACKS[stylePack]?.sprites[k];
      if (!url) continue;
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      img.onload = () => {
        if (!cancelled) {
          loaded[k] = img;
          imagesRef.current = { ...imagesRef.current, [k]: img };
        }
      };
    }
    return () => {
      cancelled = true;
    };
  }, [pack, stylePack, activeVideoUrl]);

  // Subtle eye/head pointer tracking on high-tier desktops
  useEffect(() => {
    if (perfTier !== "high") return;
    const onMove = (e: MouseEvent) => {
      const el = wrapRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      pointerRef.current.x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2));
      pointerRef.current.y = Math.max(-1, Math.min(1, ((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2));
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMove);
  }, [perfTier]);

  // 60fps (high) / 30fps (balanced) Continuous Studio Canvas Animation Loop
  useEffect(() => {
    if (activeVideoUrl || perfTier === "lite") return;
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, perfTier === "high" ? 2 : 1.5);
      canvas.width = Math.max(320, Math.round(rect.width * dpr));
      canvas.height = Math.max(260, Math.round(rect.height * dpr));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    let rafId = 0;
    let lastFrame = performance.now();
    const minFrameMs = perfTier === "high" ? 15 : 32;

    // Continuous organic choreography state
    let blinkAlpha = 0;
    let blinkPhase: 0 | 1 | 2 = 0;
    let doubleBlink = false;
    let nextBlinkAt = performance.now() + 2600 + Math.random() * 2400;
    let smoothJaw = 0;
    let smoothMic = 0;
    let nodPhase = 0;
    let prevSpriteKey: MascotSpriteKey = "idle";
    let spriteBlend = 1;

    const bokehNodes = [
      { x: 0.14, y: 0.24, r: 0.16, sp: 0.28 },
      { x: 0.86, y: 0.22, r: 0.19, sp: -0.22 },
      { x: 0.2, y: 0.72, r: 0.13, sp: 0.18 },
      { x: 0.82, y: 0.68, r: 0.15, sp: -0.17 },
    ];

    const render = (now: number) => {
      rafId = requestAnimationFrame(render);
      const elapsedMs = now - lastFrame;
      if (elapsedMs < minFrameMs) return;
      const dt = Math.min(0.06, elapsedMs / 1000);
      lastFrame = now;
      const t = now / 1000;

      const { mood: m, jawOpen: rawJaw, micEnergy: rawMic, poked: isPoked } = livePropsRef.current;
      const W = canvas.width;
      const H = canvas.height;
      const cx = W * 0.5;
      const cy = H * 0.52;

      // 1. Studio Depth Backdrop & Moving Warm/Emerald Bokeh
      const bg = ctx.createRadialGradient(cx, H * 0.36, Math.min(W, H) * 0.08, cx, cy, Math.max(W, H) * 0.78);
      bg.addColorStop(0, studio.top);
      bg.addColorStop(0.55, studio.mid);
      bg.addColorStop(1, studio.bot);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      if (perfTier === "high") {
        for (const b of bokehNodes) {
          const bx = W * b.x + Math.sin(t * b.sp + b.x * 9) * 16;
          const by = H * b.y + Math.cos(t * b.sp * 0.8 + b.y * 7) * 11;
          const rad = Math.min(W, H) * b.r;
          const g = ctx.createRadialGradient(bx, by, 2, bx, by, rad);
          g.addColorStop(0, studio.glow);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(bx, by, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 2. Smooth reactive acoustic variables
      const targetJaw = m === "speaking" ? Math.max(0, Math.min(1, rawJaw)) : 0;
      smoothJaw += (targetJaw - smoothJaw) * Math.min(1, dt * 16);
      smoothMic += (Math.max(0, Math.min(1, rawMic)) - smoothMic) * Math.min(1, dt * 10);

      // 3. Organic 2-stage random blinking (with 24% natural double-blink!)
      if (now >= nextBlinkAt && blinkPhase === 0 && m !== "celebrating" && m !== "alert") {
        blinkPhase = 1;
        doubleBlink = Math.random() < 0.24;
      }
      if (blinkPhase === 1) {
        blinkAlpha += dt * 12;
        if (blinkAlpha >= 1) {
          blinkAlpha = 1;
          blinkPhase = 2;
        }
      } else if (blinkPhase === 2) {
        blinkAlpha -= dt * 9;
        if (blinkAlpha <= 0) {
          blinkAlpha = 0;
          if (doubleBlink) {
            doubleBlink = false;
            blinkPhase = 1;
          } else {
            blinkPhase = 0;
            nextBlinkAt = now + 2800 + Math.random() * 3100;
          }
        }
      }

      // 4. Studio Acoustic Ring reacting directly to Miu's voice OR candidate's mic
      const ringStrength = m === "speaking" ? smoothJaw : m === "listening" || m === "pondering" ? smoothMic : 0.08;
      const baseR = Math.min(W, H) * 0.34;
      ctx.save();
      ctx.strokeStyle = studio.ring;
      ctx.globalAlpha = 0.16 + ringStrength * 0.45;
      ctx.lineWidth = Math.max(2, baseR * 0.018);
      ctx.beginPath();
      ctx.arc(cx, cy * 0.94, baseR * (1 + ringStrength * 0.14), 0, Math.PI * 2);
      ctx.stroke();
      if (ringStrength > 0.12) {
        ctx.globalAlpha = ringStrength * 0.22;
        ctx.beginPath();
        ctx.arc(cx, cy * 0.94, baseR * (1.14 + ringStrength * 0.2), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // 5. Organic Biological Motion Matrix (Breathing + Aperiodic Sway + Listening Nod + Vocal Stress)
      const breathe = Math.sin(t * 1.68); // ~3.7s breath cycle
      const swayX = (Math.sin(t * 0.58) * 5.5 + Math.sin(t * 1.19) * 2.2) + pointerRef.current.x * 7;
      const swayRot =
        Math.sin(t * 0.52) * 0.022 +
        pointerRef.current.x * 0.02 +
        (m === "pondering" || m === "thinking" ? 0.036 : 0) +
        (m === "listening" ? -0.025 : 0);

      if (m === "listening" && smoothMic > 0.08) {
        nodPhase += dt * 3.4;
      } else {
        nodPhase += dt * 0.8;
      }
      const nodY =
        m === "listening"
          ? Math.sin(nodPhase) * (3.5 + smoothMic * 8)
          : m === "speaking"
            ? smoothJaw * 4.8 + Math.sin(t * 2.1) * 1.6
            : m === "celebrating"
              ? -Math.abs(Math.sin(t * 6)) * 12
              : breathe * 3.4;

      const scaleX = 1 - breathe * 0.009 + smoothJaw * 0.012;
      const scaleY = 1 + breathe * 0.014 + smoothJaw * 0.02 + (isPoked ? 0.04 : 0);

      // Smooth cross-dissolve between expression sprites
      const targetBaseKey = mapMoodToBaseSprite(m, isPoked);
      if (targetBaseKey !== prevSpriteKey) {
        spriteBlend = Math.min(1, spriteBlend + dt * 5.5);
        if (spriteBlend >= 0.99) {
          prevSpriteKey = targetBaseKey;
          spriteBlend = 1;
        }
      }

      const imgs = imagesRef.current;
      const baseImg = imgs.idle || imgs.speaking || imgs.listening;
      const isWidescreenStudio = Boolean(
        baseImg && baseImg.naturalWidth > 0 && baseImg.naturalHeight > 0 && baseImg.naturalWidth / baseImg.naturalHeight > 1.22,
      );

      ctx.save();
      if (isWidescreenStudio) {
        // Gentle full-bleed studio camera breathing (keeps edges covered on 16:9 portrait)
        ctx.translate(cx + swayX * 0.45, cy + nodY * 0.45);
        ctx.rotate(swayRot * 0.35);
        ctx.scale(1.06 * scaleX, 1.06 * scaleY);
      } else {
        ctx.translate(cx + swayX, cy + nodY);
        ctx.rotate(swayRot);
        ctx.scale(scaleX, scaleY);
      }

      const drawSprite = (key: MascotSpriteKey, alpha: number, extraScaleY = 1, extraOffsetY = 0) => {
        if (alpha <= 0.01) return;
        const img = imgs[key] || imgs.idle;
        if (!img || !img.complete || img.naturalWidth === 0) return;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        if (extraScaleY !== 1 || extraOffsetY !== 0) {
          ctx.translate(0, extraOffsetY);
          ctx.scale(1, extraScaleY);
        }
        const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
        if (aspect > 1.22) {
          // Aspect-ratio-preserving object-fit: cover centered on Miu's face/shoulders
          const coverScale = Math.max(W / img.naturalWidth, H / img.naturalHeight);
          const dw = img.naturalWidth * coverScale;
          const dh = img.naturalHeight * coverScale;
          ctx.drawImage(img, -dw * 0.5, -dh * 0.48, dw, dh);
        } else {
          const drawSize = Math.min(W * 0.78, H * 0.88);
          ctx.drawImage(img, -drawSize * 0.5, -drawSize * 0.52, drawSize, drawSize);
        }
        ctx.restore();
      };

      if (m === "speaking") {
        // TRUE continuous audio-driven lip-sync cross-blend (idle <-> speaking proportional to FFT jawOpen!)
        const openAlpha = Math.max(0, Math.min(1, smoothJaw * 1.15));
        drawSprite("idle", 1 - openAlpha * 0.88);
        drawSprite("speaking", openAlpha, 1 + smoothJaw * 0.012, smoothJaw * 1.6);
      } else {
        if (spriteBlend < 1 && prevSpriteKey !== targetBaseKey) {
          drawSprite(prevSpriteKey, 1 - spriteBlend);
          drawSprite(targetBaseKey, spriteBlend);
        } else {
          drawSprite(targetBaseKey, 1);
        }
      }

      // Soft blink overlay only for legacy square closed-eyelid sprites (not widescreen studio photos)
      if (!isWidescreenStudio && blinkAlpha > 0.05 && m !== "speaking") {
        drawSprite("proud", blinkAlpha * 0.78);
      }

      ctx.restore();
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [activeVideoUrl, perfTier, studio]);

  const handleClick = () => {
    setPoked(true);
    window.setTimeout(() => setPoked(false), 950);
    onPoke?.();
  };

  // Lite-tier fallback sprite URL
  const liteKey: MascotSpriteKey =
    mood === "speaking" && jawOpen > 0.25 ? "speaking" : mapMoodToBaseSprite(mood, poked);
  const liteUrl = pack.sprites[liteKey] || pack.sprites.idle;

  return (
    <div
      ref={wrapRef}
      className="vc-mascot-viewport"
      onClick={handleClick}
      role="button"
      tabIndex={0}
      aria-label={`Chạm vào ${pack.name} để nhận mẹo phỏng vấn`}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleClick();
        }
      }}
      style={{
        background: `radial-gradient(circle at 50% 38%, ${studio.top} 0%, ${studio.mid} 55%, ${studio.bot} 100%)`,
      }}
    >
      {activeVideoUrl ? (
        <video
          key={activeVideoUrl}
          className="vc-mascot-video"
          src={activeVideoUrl}
          autoPlay
          loop
          muted
          playsInline
          style={{
            transform: `scale(${1 + (mood === "speaking" ? jawOpen * 0.025 : 0)})`,
          }}
        />
      ) : perfTier === "lite" ? (
        <img
          src={liteUrl}
          alt={pack.name}
          className={`vc-mascot-lite-img ${mood === "speaking" ? "is-talking" : ""}`}
          style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 22%" }}
          draggable={false}
        />
      ) : (
        <canvas ref={canvasRef} className="vc-mascot-canvas" />
      )}
    </div>
  );
}
