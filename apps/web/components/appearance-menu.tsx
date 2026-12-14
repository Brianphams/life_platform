"use client";
import { useEffect, useRef, useState } from "react";
import { Palette } from "@phosphor-icons/react";
import {
  palettes,
  savedAppearance,
  storeAppearance,
  type Appearance,
} from "../lib/appearance";
import {
  currentEffectivePerfTier,
  PERF_OPTIONS,
  PERF_TIER_LABELS,
  savedPerfPreference,
  storePerfPreference,
  type PerfPreference,
  type PerfTier,
} from "../lib/perf-tier";

const modes = [
  { value: "light", label: "Sáng" },
  { value: "dark", label: "Tối" },
  { value: "system", label: "Thiết bị" },
] as const;

const names: Record<string, string> = {
  ocean: "Biển",
  forest: "Rừng",
  violet: "Tím",
  sunset: "Nắng",
  rose: "Hồng",
};

export function AppearanceMenu() {
  const root = useRef<HTMLDetailsElement>(null);
  const [value, setValue] = useState<Appearance>({
    palette: "forest",
    mode: "system",
  });
  const [perfPref, setPerfPref] = useState<PerfPreference>("auto");
  const [effectiveTier, setEffectiveTier] = useState<PerfTier>("balanced");
  const [error, setError] = useState("");

  useEffect(() => {
    const sync = () => {
      setValue(savedAppearance());
      setPerfPref(savedPerfPreference());
      setEffectiveTier(currentEffectivePerfTier());
    };
    const close = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node))
        root.current.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && root.current?.open) {
        root.current.open = false;
        root.current.querySelector("summary")?.focus();
      }
    };
    sync();
    window.addEventListener("life:appearance", sync);
    window.addEventListener("life:perf-tier", sync);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("life:appearance", sync);
      window.removeEventListener("life:perf-tier", sync);
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  function choosePerf(next: PerfPreference) {
    setPerfPref(next);
    setEffectiveTier(storePerfPreference(next));
  }

  function choose(next: Appearance) {
    setValue(next);
    try {
      storeAppearance(next);
      setError("");
    } catch {
      setError("Không thể lưu lựa chọn trên thiết bị này.");
    }
  }

  return (
    <details className="appearance-menu" ref={root}>
      <summary className="tf-header-item" aria-label="Chỉnh màu giao diện">
        <Palette size={23} />
        <span>Giao diện</span>
      </summary>
      <div className="appearance-popover">
        <div className="appearance-popover-heading">
          <strong>Giao diện của bạn</strong>
          <small>Chọn cách Life hiển thị</small>
        </div>
        <div
          className="appearance-group"
          role="group"
          aria-label="Chế độ hiển thị"
        >
          {modes.map((mode) => (
            <button
              type="button"
              key={mode.value}
              aria-pressed={value.mode === mode.value}
              onClick={() => choose({ ...value, mode: mode.value })}
            >
              {mode.label}
            </button>
          ))}
        </div>
        <span className="appearance-label">Gam màu</span>
        <div className="appearance-swatches" role="group" aria-label="Gam màu">
          {palettes.map((palette) => (
            <button
              type="button"
              data-palette={palette}
              key={palette}
              aria-pressed={value.palette === palette}
              onClick={() => choose({ ...value, palette })}
            >
              <span />
              {names[palette]}
            </button>
          ))}
        </div>
        <span className="appearance-label">Hiệu ứng &amp; Phần cứng</span>
        <div className="perf-tier-grid" role="group" aria-label="Mức hiệu ứng theo phần cứng">
          {PERF_OPTIONS.map((opt) => (
            <button
              type="button"
              key={opt.value}
              className="perf-tier-btn"
              title={opt.hint}
              aria-pressed={perfPref === opt.value}
              onClick={() => choosePerf(opt.value)}
            >
              <span>{opt.label}</span>
            </button>
          ))}
        </div>
        <div className="perf-tier-status">
          <span>Đang chạy:</span>
          <span className="perf-tier-pill">{PERF_TIER_LABELS[effectiveTier]}</span>
        </div>
        <a href="/settings/appearance">Cài đặt giao diện →</a>
        {error && <p role="alert">{error}</p>}
      </div>
    </details>
  );
}
