"use client";

import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icons";

export type StrategyIconName = keyof typeof Icon;
export type StrategyTone = "accent" | "buy" | "sell";

/** Icon column used by every header, stat and tab in the manager. */
export function StrategyTile({ icon, tone }: { icon: StrategyIconName; tone?: StrategyTone }) {
  const TileIcon = Icon[icon];
  return (
    <span className={`sm-tile ${tone ? `is-${tone}` : ""}`} aria-hidden="true">
      <TileIcon />
    </span>
  );
}

/** One cell of a stat bar: icon on the left, value over its label on the right. */
export function StrategyStat({
  icon,
  tone,
  value,
  label,
  valueTone,
  children,
}: {
  icon: StrategyIconName;
  tone?: StrategyTone;
  value: ReactNode;
  label: string;
  valueTone?: "buy" | "sell";
  children?: ReactNode;
}) {
  return (
    <div className="sm-stat">
      <StrategyTile icon={icon} tone={tone} />
      <div className="sm-text">
        <strong className={valueTone ? `is-${valueTone}` : ""}>{value}</strong>
        <span className="sm-meta">{label}</span>
      </div>
      {children}
    </div>
  );
}

/** Card with the shared icon and text header. */
export function StrategySection({
  icon,
  tone,
  title,
  meta,
  action,
  wide = false,
  className = "",
  children,
}: {
  icon: StrategyIconName;
  tone?: StrategyTone;
  title: string;
  meta?: ReactNode;
  action?: ReactNode;
  wide?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <section className={`sm-card ${wide ? "is-wide" : ""} ${className}`}>
      <div className="sm-card-head">
        <StrategyTile icon={icon} tone={tone} />
        <div className="sm-text">
          <h3>{title}</h3>
          {meta ? <span className="sm-meta">{meta}</span> : null}
        </div>
        {action}
      </div>
      <div className="sm-card-body">{children}</div>
    </section>
  );
}
