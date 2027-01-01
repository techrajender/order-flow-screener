"use client";

import type { ReactNode } from "react";

export function PositionsBarChip({
  label,
  value,
  icon,
  tone,
  filled = false,
  title,
}: {
  label: string;
  value: string;
  icon?: ReactNode;
  tone?: "buy" | "sell" | "history" | "pending" | "alert" | "flat";
  filled?: boolean;
  title?: string;
}) {
  return (
    <span
      className={`positions-bar-chip ${tone ? `is-${tone}` : ""} ${filled ? "is-filled" : ""}`}
      title={title}
    >
      {icon ? <span className="positions-bar-chip-icon">{icon}</span> : null}
      <span className="positions-bar-chip-copy">
        <small>{label}</small>
        <b>{value}</b>
      </span>
    </span>
  );
}
