"use client";
import { useEffect, useState, type FormEvent } from "react";
import { accountRequest } from "../lib/account";
import {
  hasLocalAppearance,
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

const names: Record<string, string> = {
  ocean: "Biển",
  forest: "Rừng",
  violet: "Tím",
  sunset: "Nắng",
  rose: "Hồng",
};
const modes = [
  { value: "light", label: "Sáng" },
  { value: "dark", label: "Tối" },
  { value: "system", label: "Theo thiết bị" },
];

export function AppearanceSettings() {
  const [value, setValue] = useState<Appearance>({
    palette: "forest",
    mode: "system",
  });
  const [perfPref, setPerfPref] = useState<PerfPreference>("auto");
  const [effectiveTier, setEffectiveTier] = useState<PerfTier>("balanced");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setValue(savedAppearance());
    setPerfPref(savedPerfPreference());
    setEffectiveTier(currentEffectivePerfTier());
    const syncPerf = () => {
      setPerfPref(savedPerfPreference());
      setEffectiveTier(currentEffectivePerfTier());
    };
    window.addEventListener("life:perf-tier", syncPerf);
    void accountRequest("users/me/appearance")
      .then((data) => {
        if (!hasLocalAppearance()) {
          setValue(data);
          storeAppearance(data);
        }
      })
      .catch(() => setMessage("Bạn có thể chọn giao diện trên thiết bị này."));
    return () => window.removeEventListener("life:perf-tier", syncPerf);
  }, []);

  function choose(next: Appearance) {
    setValue(next);
    setMessage("");
    try {
      storeAppearance(next);
    } catch {
      setMessage("Không thể lưu trên thiết bị này.");
    }
  }

  function choosePerf(next: PerfPreference) {
    setPerfPref(next);
    const tier = storePerfPreference(next);
    setEffectiveTier(tier);
    setMessage(`Đã chuyển hiệu ứng sang mức: ${PERF_TIER_LABELS[tier]}.`);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      await accountRequest("users/me/appearance", "PATCH", value);
      setMessage("Đã lưu giao diện vào tài khoản.");
    } catch {
      setMessage("Đã áp dụng trên thiết bị; chưa đồng bộ được tài khoản.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="account-form" onSubmit={save}>
      <h2>Không gian mang màu sắc của bạn</h2>
      <p>Thay đổi được xem trước ngay trên trang và tự thích ứng phần cứng.</p>
      <fieldset>
        <legend>Chế độ hiển thị</legend>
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
      </fieldset>
      <fieldset>
        <legend>Gam màu</legend>
        <div className="life-palette-options">
          {palettes.map((palette) => (
            <button
              type="button"
              key={palette}
              data-palette={palette}
              aria-pressed={value.palette === palette}
              onClick={() => choose({ ...value, palette })}
            >
              <span className="life-palette-swatch" />
              <strong>{names[palette]}</strong>
              <span>{value.palette === palette ? "Đang chọn" : "Chọn màu"}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Hiệu ứng &amp; Hiệu năng theo phần cứng</legend>
        <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 0 }}>
          Mức đang áp dụng trên thiết bị này:{" "}
          <strong>{PERF_TIER_LABELS[effectiveTier]}</strong>
        </p>
        <div className="perf-tier-grid" role="group" aria-label="Hiệu ứng theo phần cứng">
          {PERF_OPTIONS.map((opt) => (
            <button
              type="button"
              key={opt.value}
              className="perf-tier-btn"
              aria-pressed={perfPref === opt.value}
              onClick={() => choosePerf(opt.value)}
            >
              <strong>{opt.label}</strong>
              <span style={{ fontSize: 11.5, fontWeight: 400, color: "var(--muted)" }}>
                {opt.hint}
              </span>
            </button>
          ))}
        </div>
      </fieldset>
      <p role="status">{message}</p>
      <button disabled={busy}>{busy ? "Đang lưu…" : "Lưu vào tài khoản"}</button>
    </form>
  );
}
