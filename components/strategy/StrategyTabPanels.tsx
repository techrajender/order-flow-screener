"use client";

import type { ClosedChartOrder } from "@/lib/engine/chartOrders";
import type { StrategyProfile } from "@/lib/engine/strategyProfiles";
import { StrategyNumberField } from "./StrategyNumberField";

export function StrategyFiltersPanel({
  profile,
  onChange,
}: {
  profile: StrategyProfile;
  onChange: (patch: Partial<StrategyProfile>) => void;
}) {
  return (
    <section className="sm-card sm-card-fill">
      <h3>Filters</h3>
      <p>Setups below the minimum score stay on hold. Quantity, stop, and target are set per script on Scripts & Risk.</p>
      <div className="sm-fields">
        <StrategyNumberField label="Scan interval" value={profile.scanIntervalSec} min={5} max={300} step={1} suffix="s" onChange={(scanIntervalSec) => onChange({ scanIntervalSec })} />
        <StrategyNumberField label="Cooldown" value={profile.cooldownSec} min={5} max={3600} step={1} suffix="s" onChange={(cooldownSec) => onChange({ cooldownSec })} />
        <StrategyNumberField label="Default max open" value={profile.maxOpen} min={1} max={20} step={1} onChange={(maxOpen) => onChange({ maxOpen })} />
        <StrategyNumberField
          label="Min confluence"
          value={profile.confluence.minScore}
          min={1}
          max={10}
          step={1}
          onChange={(minScore) => onChange({ confluence: { ...profile.confluence, minScore } })}
        />
      </div>
    </section>
  );
}

export function StrategyBacktestPanel({ profile, history }: { profile: StrategyProfile; history: ClosedChartOrder[] }) {
  const rows = history.filter((order) => order.algo && (order.strategyLabel ?? "").includes(profile.name));
  const wins = rows.filter((order) => order.pnl > 0).length;
  const pnl = rows.reduce((sum, order) => sum + order.pnl, 0);
  return (
    <section className="sm-card sm-card-fill">
      <h3>Backtest</h3>
      <p>Closed algo trades for {profile.name} in this account history.</p>
      <div className="sm-backtest">
        <div>
          <span>Trades</span>
          <strong>{rows.length}</strong>
        </div>
        <div>
          <span>Wins</span>
          <strong>{wins}</strong>
        </div>
        <div>
          <span>P/L</span>
          <strong>{pnl.toFixed(2)}</strong>
        </div>
      </div>
      {rows.length ? (
        <div className="sm-trade-list">
          {rows.slice(0, 8).map((order) => (
            <div key={order.id} className="sm-trade-row">
              <span>{order.symbol}</span>
              <span>{order.side}</span>
              <strong>{order.pnl.toFixed(2)}</strong>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
