"use client";
import { useEffect } from "react";
import { applyAppearance, hasLocalAppearance, savedAppearance, storeAppearance } from "../lib/appearance";
export function ThemeSync() {
 useEffect(() => {
  const media = matchMedia("(prefers-color-scheme: dark)");
  const apply = () => applyAppearance(savedAppearance());
  apply();
  void fetch("/api/v1/users/me/appearance", {cache:"no-store"}).then(async response => response.ok ? response.json() : null).then(value => {if(value && !hasLocalAppearance()) storeAppearance(value);}).catch(() => {});
  window.addEventListener("storage",apply); window.addEventListener("life:appearance",apply); media.addEventListener("change",apply);
  return () => {window.removeEventListener("storage",apply);window.removeEventListener("life:appearance",apply);media.removeEventListener("change",apply);};
 }, []);
 return null;
}
