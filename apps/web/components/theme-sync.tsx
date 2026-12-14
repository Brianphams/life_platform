"use client";
import { useEffect } from "react";
import {
  applyAppearance,
  hasLocalAppearance,
  savedAppearance,
  storeAppearance,
} from "../lib/appearance";
import {
  applyPerfPreference,
  savedPerfPreference,
  startAdaptiveFpsGuard,
} from "../lib/perf-tier";

export function ThemeSync() {
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

    const apply = () => applyAppearance(savedAppearance());
    const applyPerf = () => applyPerfPreference(savedPerfPreference());

    apply();
    applyPerf();
    const stopGuard = startAdaptiveFpsGuard();

    void fetch("/api/v1/users/me/appearance", { cache: "no-store" })
      .then(async (response) => (response.ok ? response.json() : null))
      .then((value) => {
        if (value && !hasLocalAppearance()) storeAppearance(value);
      })
      .catch(() => {});

    const onStorage = () => {
      apply();
      applyPerf();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("life:appearance", apply);
    media.addEventListener("change", apply);
    reducedMotion.addEventListener("change", applyPerf);

    return () => {
      stopGuard();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("life:appearance", apply);
      media.removeEventListener("change", apply);
      reducedMotion.removeEventListener("change", applyPerf);
    };
  }, []);
  return null;
}
