/**
 * Deterministic Vietnamese 3-digit dot-grouped number formatters
 * (e.g. 100000 -> "100.000", 21501 -> "21.501", 9650000 -> "9.650.000 ₫")
 */
export function formatDotNumber(
  value: number | string | null | undefined,
  maxDecimals = 0,
): string {
  if (value === null || value === undefined || value === "") return "0";
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value);
  const sign = num < 0 ? "-" : "";
  const abs = Math.abs(num);
  if (maxDecimals > 0) {
    const fixed = abs.toFixed(maxDecimals);
    const [intPart, decPart] = fixed.split(".");
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    const trimmedDec = decPart ? decPart.replace(/0+$/, "") : "";
    return trimmedDec ? `${sign}${grouped},${trimmedDec}` : `${sign}${grouped}`;
  }
  const intPart = Math.round(abs).toString();
  return `${sign}${intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

export function formatVnd(value: number | string | null | undefined): string {
  return `${formatDotNumber(value)} ₫`;
}
