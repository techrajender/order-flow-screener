"use client";

import { Icon } from "@/components/ui/Icons";
import { formatBlotterPnl, type RiskRewardSummary } from "@/lib/engine/chartOrders";
import { PositionsBarChip } from "./PositionsBarChip";

export function OpenPositionRiskStats({
  risk,
  variant,
}: {
  risk: RiskRewardSummary;
  variant: "footer" | "bar";
}) {
  const rr = risk.rr !== null ? `1 : ${risk.rr.toFixed(2)}` : "—";
  const sl = risk.slPnl === null ? "—" : formatBlotterPnl(risk.slPnl);
  const tp = risk.tpPnl === null ? "—" : formatBlotterPnl(risk.tpPnl);
  const chips = (
    <>
      <PositionsBarChip
        label="R:R"
        value={rr}
        title="Combined target USD divided by combined stop-loss USD"
      />
      <PositionsBarChip
        label="SL"
        value={sl}
        icon={<Icon.Shield />}
        tone={risk.slPnl !== null ? "sell" : undefined}
        title="Sum of stop-loss USD on open trades"
      />
      <PositionsBarChip
        label="Target"
        value={tp}
        icon={<Icon.Crosshair />}
        tone={risk.tpPnl !== null ? "buy" : undefined}
        title="Sum of take-profit USD on open trades"
      />
    </>
  );

  if (variant === "bar") {
    return <span className="positions-bar-stats positions-bar-risk">{chips}</span>;
  }

  return chips;
}
