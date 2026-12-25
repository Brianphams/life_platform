"use client";

import type { InputHTMLAttributes } from "react";
import { formatDotInputValue, parseDotNumber } from "../lib/format";

export interface DotNumberInputProps
  extends Omit<
    InputHTMLAttributes<HTMLInputElement>,
    "type" | "value" | "onChange"
  > {
  value: number | string | null | undefined;
  allowNegative?: boolean;
  onValueChange: (numeric: number | null, rawDigits: string) => void;
}

/**
 * Accessible numeric input that automatically formats every 3 digits with dots
 * as the user types (1000 -> 1.000, 20000000 -> 20.000.000).
 */
export function DotNumberInput({
  value,
  allowNegative = false,
  onValueChange,
  ...rest
}: DotNumberInputProps) {
  const displayValue = formatDotInputValue(value, allowNegative);

  return (
    <input
      {...rest}
      type="text"
      inputMode={allowNegative ? "text" : "numeric"}
      autoComplete="off"
      value={displayValue}
      onChange={(e) => {
        const nextText = e.target.value;
        const trimmed = nextText.trim();
        if (!trimmed) {
          onValueChange(null, "");
          return;
        }
        if (allowNegative && trimmed === "-") {
          onValueChange(null, "-");
          return;
        }
        const isNeg = allowNegative && trimmed.startsWith("-");
        const digits = trimmed.replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, "");
        if (!digits) {
          onValueChange(null, isNeg ? "-" : "");
          return;
        }
        const parsed = parseDotNumber(isNeg ? `-${digits}` : digits, allowNegative);
        onValueChange(parsed, isNeg ? `-${digits}` : digits);
      }}
    />
  );
}
