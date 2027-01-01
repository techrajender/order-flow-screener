"use client";

import { formatBlotterPnl, type RiskRewardSummary } from "@/lib/engine/chartOrders";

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
  const slTone = risk.slPnl !== null ? "is-sell" : "";
  const tpTone = risk.tpPnl !== null ? "is-buy" : "";

  if (variant === "bar") {
    return (
      <span className="positions-bar-stats positions-bar-risk">
        <span title="Combined target USD divided by combined stop-loss USD">
          R:R <b>{rr}</b>
        </span>
        <span className={slTone} title="Sum of stop-loss USD on open trades">
          SL <b>{sl}</b>
        </span>
        <span className={tpTone} title="Sum of take-profit USD on open trades">
          Target <b>{tp}</b>
        </span>
      </span>
    );
  }

  return (
    <>
      <span className="positions-total is-risk" title="Combined target USD divided by combined stop-loss USD">
        R:R <strong>{rr}</strong>
      </span>
      <span className={`positions-total is-risk ${slTone}`} title="Sum of stop-loss USD on open trades">
        SL, USD <strong>{sl}</strong>
      </span>
      <span className={`positions-total is-risk ${tpTone}`} title="Sum of take-profit USD on open trades">
        Target, USD <strong>{tp}</strong>
      </span>
    </>
  );
}
