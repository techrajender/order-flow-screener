"use client";

import { KeyboardEvent, useRef } from "react";
import { PIN_LENGTH } from "@/lib/auth/constants";

function digitsFrom(value: string): string[] {
  return Array.from({ length: PIN_LENGTH }, (_, index) => value[index] ?? "");
}

export default function PinPad({
  value,
  onChange,
  masked = false,
  autoFocus = false,
  disabled = false,
  ariaLabel,
}: {
  value: string;
  onChange: (next: string) => void;
  masked?: boolean;
  autoFocus?: boolean;
  disabled?: boolean;
  ariaLabel: string;
}) {
  const inputs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = digitsFrom(value.replace(/\D/g, "").slice(0, PIN_LENGTH));

  const commit = (nextDigits: string[]) => {
    onChange(nextDigits.join("").slice(0, PIN_LENGTH));
  };

  const onDigit = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, "");
    if (!cleaned) {
      const next = [...digits];
      next[index] = "";
      commit(next);
      return;
    }
    const next = [...digits];
    const chars = cleaned.slice(0, PIN_LENGTH - index).split("");
    chars.forEach((char, offset) => {
      next[index + offset] = char;
    });
    commit(next);
    inputs.current[Math.min(index + chars.length, PIN_LENGTH - 1)]?.focus();
  };

  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      const next = [...digits];
      next[index - 1] = "";
      commit(next);
      inputs.current[index - 1]?.focus();
    }
    if (event.key === "ArrowLeft" && index > 0) inputs.current[index - 1]?.focus();
    if (event.key === "ArrowRight" && index < PIN_LENGTH - 1) inputs.current[index + 1]?.focus();
  };

  return (
    <div className="pin-pad" role="group" aria-label={ariaLabel}>
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(node) => {
            inputs.current[index] = node;
          }}
          type={masked ? "password" : "text"}
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={PIN_LENGTH}
          value={digit}
          disabled={disabled}
          aria-label={`${ariaLabel} digit ${index + 1}`}
          autoFocus={autoFocus && index === 0}
          onChange={(event) => onDigit(index, event.target.value)}
          onKeyDown={(event) => onKeyDown(index, event)}
          onFocus={(event) => event.currentTarget.select()}
        />
      ))}
    </div>
  );
}
