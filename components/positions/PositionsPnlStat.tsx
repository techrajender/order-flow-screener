"use client";

import { Icon } from "@/components/ui/Icons";
import { formatBlotterPnl } from "@/lib/engine/chartOrders";
import { PositionsBarChip } from "./PositionsBarChip";

export function PositionsPnlStat({
  value,
  variant,
}: {
  value: number;
  variant: "footer" | "bar";
}) {
  const text = formatBlotterPnl(value);
  const chip = (
    <PositionsBarChip
      label="P/L"
      value={text}
      icon={<Icon.Delta />}
      tone={value < 0 ? "sell" : value > 0 ? "buy" : "flat"}
      filled
    />
  );

  if (variant === "bar") {
    return <span className="positions-bar-stats positions-bar-pnl">{chip}</span>;
  }

  return chip;
}
