"use client";

import type { ClosedChartOrder } from "@/lib/engine/chartOrders";
import type { StrategyProfile } from "@/lib/engine/strategyProfiles";
import { StrategyNumberField } from "./StrategyNumberField";
import { StrategySection, StrategyStat } from "./StrategySection";
import { closedStrategyTrades } from "./strategyTrades";

export function StrategyFiltersPanel({
  profile,
  onChange,
}: {
  profile: StrategyProfile;
  onChange: (patch: Partial<StrategyProfile>) => void;
}) {
  return (
    <StrategySection icon="Filter" title="Filters" meta="Scan timing and trade limits">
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
    </StrategySection>
  );
}

export function StrategyBacktestPanel({ profile, history }: { profile: StrategyProfile; history: ClosedChartOrder[] }) {
  const rows = closedStrategyTrades(profile, history);
  const wins = rows.filter((order) => order.pnl > 0).length;
  const pnl = rows.reduce((sum, order) => sum + order.pnl, 0);
  return (
    <StrategySection icon="SessionProfile" title="Backtest" meta={`Closed algo trades for ${profile.name} in this account history`}>
      <div className="sm-bar sm-backtest">
        <StrategyStat icon="Layers" value={rows.length} label="Trades" />
        <StrategyStat icon="Check" value={wins} label="Wins" />
        <StrategyStat icon="Target" value={rows.length ? `${Math.round((wins / rows.length) * 100)}%` : "–"} label="Win rate" />
        <StrategyStat icon="Order" value={pnl.toFixed(2)} label="P/L" valueTone={pnl > 0 ? "buy" : pnl < 0 ? "sell" : undefined} />
      </div>
      {rows.length ? (
        <div className="sm-trade-list">
          <div className="sm-trade-row is-head">
            <span>Script</span>
            <span>Side</span>
            <span>P/L</span>
          </div>
          {rows.slice(0, 8).map((order) => (
            <div key={order.id} className="sm-trade-row">
              <strong>{order.symbol}</strong>
              <span>{order.side}</span>
              <strong className={order.pnl > 0 ? "is-buy" : order.pnl < 0 ? "is-sell" : ""}>{order.pnl.toFixed(2)}</strong>
            </div>
          ))}
        </div>
      ) : (
        <p className="sm-empty">No closed trades yet. They appear here once this strategy closes a ticket.</p>
      )}
    </StrategySection>
  );
}
