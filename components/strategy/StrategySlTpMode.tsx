"use client";

import type { StrategySlTpMode } from "@/lib/engine/strategyProfiles";

const MODES: { id: StrategySlTpMode; label: string }[] = [
  { id: "pct", label: "%" },
  { id: "points", label: "Points" },
  { id: "rr", label: "R:R" },
];

export function StrategySlTpMode({
  value,
  label,
  onChange,
}: {
  value: StrategySlTpMode;
  label: string;
  onChange: (mode: StrategySlTpMode) => void;
}) {
  return (
    <div className="sm-sltp" role="group" aria-label={label}>
      {MODES.map((mode) => (
        <button
          key={mode.id}
          type="button"
          className={value === mode.id ? "is-on" : ""}
          aria-pressed={value === mode.id}
          onClick={() => onChange(mode.id)}
        >
          {mode.label}
        </button>
      ))}
    </div>
  );
}
