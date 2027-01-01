"use client";

import { formatBlotterPnl } from "@/lib/engine/chartOrders";

export function PositionsPnlStat({
  value,
  variant,
}: {
  value: number;
  variant: "footer" | "bar";
}) {
  const tone = value < 0 ? "is-sell" : value > 0 ? "is-buy" : variant === "bar" ? "is-flat" : "";
  const text = formatBlotterPnl(value);

  if (variant === "bar") {
    return (
      <span className="positions-bar-stats positions-bar-pnl">
        <span className={tone}>
          P/L <b>{text}</b>
        </span>
      </span>
    );
  }

  return (
    <span className={`positions-total is-pnl ${tone}`}>
      Total P/L, USD <strong>{text}</strong>
    </span>
  );
}
