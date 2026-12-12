"use client";
import { useEffect, useRef, useState } from "react";
import { Palette } from "@phosphor-icons/react";
import {
  palettes,
  savedAppearance,
  storeAppearance,
  type Appearance,
} from "../lib/appearance";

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
  const [error, setError] = useState("");

  useEffect(() => {
    const sync = () => setValue(savedAppearance());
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
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("life:appearance", sync);
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, []);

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
        <a href="/settings/appearance">Cài đặt giao diện →</a>
        {error && <p role="alert">{error}</p>}
      </div>
    </details>
  );
}
