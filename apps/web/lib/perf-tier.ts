export type PerfTier = "high" | "balanced" | "lite";
export type PerfPreference = "auto" | PerfTier;

const STORAGE_KEY = "life:perf-pref";

export const PERF_OPTIONS: {
  value: PerfPreference;
  label: string;
  hint: string;
}[] = [
  {
    value: "auto",
    label: "Tự động",
    hint: "Tự nhận diện CPU, RAM & chế độ tiết kiệm pin",
  },
  {
    value: "high",
    label: "Cao",
    hint: "Đầy đủ hiệu ứng kính mờ, bóng đổ & chuyển động mượt",
  },
  {
    value: "balanced",
    label: "Cân bằng",
    hint: "Hiệu ứng GPU nhẹ, tắt vòng lặp nặng cho laptop/mobile",
  },
  {
    value: "lite",
    label: "Nhẹ nhất",
    hint: "Tắt kính mờ & chuyển động thừa, tốc độ phản hồi tối đa",
  },
];

export const PERF_TIER_LABELS: Record<PerfTier, string> = {
  high: "Cao (Đầy đủ)",
  balanced: "Cân bằng",
  lite: "Nhẹ (Tiết kiệm)",
};

function isSoftwareWebGl(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl =
      (canvas.getContext("webgl") as WebGLRenderingContext | null) ||
      (canvas.getContext("experimental-webgl") as WebGLRenderingContext | null);
    if (!gl) return false;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (!ext) return false;
    const renderer = String(
      gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "",
    ).toLowerCase();
    return /swiftshader|llvmpipe|software|microsoft basic render|mesa offscreen/.test(
      renderer,
    );
  } catch {
    return false;
  }
}

export function detectHardwareTier(): PerfTier {
  if (typeof window === "undefined") return "balanced";

  // 1. Respect user OS accessibility & battery/data saver preferences immediately
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return "lite";
    }
  } catch {
    // ignore
  }

  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };

  if (
    nav.connection?.saveData ||
    nav.connection?.effectiveType === "slow-2g" ||
    nav.connection?.effectiveType === "2g"
  ) {
    return "lite";
  }

  const cores = Number(nav.hardwareConcurrency || 4);
  const memory = Number(nav.deviceMemory || 0);
  let isCoarsePointer = false;
  try {
    isCoarsePointer = window.matchMedia("(pointer: coarse)").matches;
  } catch {
    isCoarsePointer = false;
  }

  // Low-end hardware or software rasterizer -> lite
  if (cores <= 3 || (memory > 0 && memory <= 3) || isSoftwareWebGl()) {
    return "lite";
  }

  // High-end desktop/workstation or flagship hardware -> high
  if (
    !isCoarsePointer &&
    cores >= 8 &&
    (memory === 0 || memory >= 8) &&
    window.innerWidth >= 1024
  ) {
    return "high";
  }

  // Flagship mobile/tablet with >= 8 cores & >= 8GB RAM -> balanced (keeps battery cool & 60fps)
  return "balanced";
}

export function savedPerfPreference(): PerfPreference {
  if (typeof window === "undefined") return "auto";
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (
      raw === "auto" ||
      raw === "high" ||
      raw === "balanced" ||
      raw === "lite"
    ) {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return "auto";
}

export function currentEffectivePerfTier(): PerfTier {
  if (typeof document === "undefined") return "balanced";
  const ds = document.documentElement.dataset.perfTier;
  if (ds === "high" || ds === "balanced" || ds === "lite") return ds;
  const pref = savedPerfPreference();
  return pref === "auto" ? detectHardwareTier() : pref;
}

export function applyPerfPreference(
  pref: PerfPreference,
  overrideDetected?: PerfTier,
): PerfTier {
  const effective: PerfTier =
    pref === "auto" ? overrideDetected || detectHardwareTier() : pref;
  if (typeof document !== "undefined") {
    document.documentElement.dataset.perfTier = effective;
    document.documentElement.dataset.perfPref = pref;
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("life:perf-tier", {
        detail: { preference: pref, tier: effective },
      }),
    );
  }
  return effective;
}

export function storePerfPreference(pref: PerfPreference): PerfTier {
  try {
    localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // ignore private browsing quota errors
  }
  return applyPerfPreference(pref);
}

/**
 * Lightweight 2.5-second startup FPS watchdog:
 * Only runs when preference is "auto" and effective tier is "high" or "balanced".
 * Automatically steps down 1 tier if sustained frame drops (< 30 FPS) are detected,
 * then disconnects completely so zero background CPU/battery is consumed.
 */
export function startAdaptiveFpsGuard(): () => void {
  if (typeof window === "undefined") return () => {};
  if (savedPerfPreference() !== "auto") return () => {};
  const initialTier = currentEffectivePerfTier();
  if (initialTier === "lite") return () => {};

  let rafId = 0;
  let lastTs = 0;
  let totalFrames = 0;
  let slowFrames = 0;
  const startedAt = performance.now();
  let stopped = false;

  const step = (ts: number) => {
    if (stopped) return;
    if (lastTs > 0) {
      const delta = ts - lastTs;
      // Ignore tab background switches (> 250ms pause)
      if (delta < 250) {
        totalFrames += 1;
        if (delta > 34) slowFrames += 1;
      }
    }
    lastTs = ts;

    if (ts - startedAt >= 2500 || totalFrames >= 75) {
      stopped = true;
      if (totalFrames >= 20 && slowFrames / totalFrames >= 0.42) {
        const nextTier: PerfTier = initialTier === "high" ? "balanced" : "lite";
        applyPerfPreference("auto", nextTier);
      }
      return;
    }
    rafId = window.requestAnimationFrame(step);
  };

  rafId = window.requestAnimationFrame(step);
  return () => {
    stopped = true;
    if (rafId) window.cancelAnimationFrame(rafId);
  };
}
