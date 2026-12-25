/**
 * Deterministic Vietnamese 3-digit dot-grouped number formatters & input parsers
 * (e.g. 1000 -> "1.000", 100000 -> "100.000", 9650000 -> "9.650.000 ₫")
 */
export function formatDotNumber(
  value: number | string | null | undefined,
  maxDecimals = 0,
): string {
  if (value === null || value === undefined || value === "") return "0";
  const cleaned =
    typeof value === "string"
      ? value.trim().replace(/\.(?=\d{3}(?:\D|$))/g, "").replace(",", ".")
      : value;
  const num = Number(cleaned);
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

export function formatSignedDotNumber(
  value: number | string | null | undefined,
  maxDecimals = 0,
): string {
  const num = Number(value);
  if (!Number.isFinite(num) || num === 0) return formatDotNumber(value, maxDecimals);
  return num > 0
    ? `+${formatDotNumber(num, maxDecimals)}`
    : formatDotNumber(num, maxDecimals);
}

export function formatVnd(value: number | string | null | undefined): string {
  return `${formatDotNumber(value)} ₫`;
}

/**
 * Formats a raw user-typed numeric string with 3-digit dot grouping
 * (e.g. "1000000" -> "1.000.000", "-2500" -> "-2.500" when allowNegative=true).
 */
export function formatDotInputValue(
  raw: string | number | null | undefined,
  allowNegative = false,
): string {
  if (raw === null || raw === undefined) return "";
  const str = String(raw).trim();
  if (!str) return "";
  const isNeg = allowNegative && str.startsWith("-");
  const digits = str.replace(/[^0-9]/g, "");
  if (!digits) return isNeg ? "-" : "";
  const normalized = digits.replace(/^0+(?=\d)/, "");
  const grouped = normalized.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return isNeg ? `-${grouped}` : grouped;
}

/**
 * Parses a dot-formatted input string back to a plain numeric string or number.
 */
export function parseDotNumber(
  raw: string | number | null | undefined,
  allowNegative = false,
): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  const str = raw.trim();
  if (!str || str === "-") return null;
  const isNeg = allowNegative && str.startsWith("-");
  const digits = str.replace(/[^0-9]/g, "");
  if (!digits) return null;
  const num = Number(digits);
  if (!Number.isFinite(num)) return null;
  return isNeg ? -num : num;
}

export function formatFileSizeDot(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes >= 1024 * 1024) {
    return `${formatDotNumber(bytes / (1024 * 1024), 1)} MB`;
  }
  return `${formatDotNumber(Math.max(1, Math.round(bytes / 1024)))} KB`;
}
