export const palettes = ["ocean", "forest", "violet", "sunset", "rose"] as const;
export type Appearance = { palette: string; mode: string };
export function hasLocalAppearance() {
  try { return localStorage.getItem("life:appearance") !== null; }
  catch { return false; }
}
export function applyAppearance(value: Appearance) {
  const palette = palettes.includes(value.palette as typeof palettes[number]) ? value.palette : "forest";
  const mode = ["light", "dark", "system"].includes(value.mode) ? value.mode : "system";
  document.documentElement.dataset.palette = palette;
  document.documentElement.dataset.theme = mode === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : mode;
}
export function savedAppearance(): Appearance {
  try { return JSON.parse(localStorage.getItem("life:appearance") || "null") || {palette:"forest",mode:localStorage.getItem("talentflow:theme") || "system"}; }
  catch { return {palette:"forest",mode:"system"}; }
}
export function storeAppearance(value: Appearance) {
  applyAppearance(value);
  localStorage.setItem("life:appearance", JSON.stringify(value));
  window.dispatchEvent(new Event("life:appearance"));
}
