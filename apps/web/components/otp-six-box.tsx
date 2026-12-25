"use client";

import { useRef, type ClipboardEvent, type KeyboardEvent } from "react";

export function OtpSixBox({
  value,
  onChange,
  disabled = false,
  idPrefix = "otp",
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  idPrefix?: string;
}) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || "");

  function updateAt(index: number, raw: string) {
    const clean = raw.replace(/\D/g, "");
    if (!clean) {
      const next = digits.slice();
      next[index] = "";
      onChange(next.join(""));
      return;
    }
    const next = digits.slice();
    for (let offset = 0; offset < clean.length && index + offset < 6; offset++) {
      next[index + offset] = clean[offset];
    }
    onChange(next.join(""));
    const focusIdx = Math.min(5, index + clean.length);
    inputsRef.current[focusIdx]?.focus();
  }

  function onKeyDown(index: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      e.preventDefault();
      const next = digits.slice();
      next[index - 1] = "";
      onChange(next.join(""));
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === "ArrowLeft" && index > 0) {
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < 5) {
      inputsRef.current[index + 1]?.focus();
    }
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    onChange(pasted);
    inputsRef.current[Math.min(5, pasted.length)]?.focus();
  }

  return (
    <div className="st-otp-grid" role="group" aria-label="Nhập mã OTP 6 chữ số">
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputsRef.current[idx] = el;
          }}
          id={`${idPrefix}-${idx}`}
          type="text"
          inputMode="numeric"
          autoComplete={idx === 0 ? "one-time-code" : "off"}
          maxLength={6}
          disabled={disabled}
          value={digit}
          aria-label={`Chữ số thứ ${idx + 1}`}
          className="st-otp-box"
          onChange={(e) => updateAt(idx, e.target.value)}
          onKeyDown={(e) => onKeyDown(idx, e)}
          onPaste={onPaste}
        />
      ))}
    </div>
  );
}
