"use client";

import { displaySymbol } from "@/lib/config/stocks";
import type { ClosedChartOrder } from "@/lib/engine/chartOrders";
import {
  defaultScriptRisk,
  patchScriptRisk,
  scriptRiskFor,
  type StrategyProfile,
  type StrategyScriptRisk,
} from "@/lib/engine/strategyProfiles";
import { StrategyToggle } from "./StrategyToggle";

function NumberField({
  label,
  value,
  min,
  max,
  step,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="sm-select">
      <span>{label}</span>
      <span className="sm-number">
        <input type="number" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
        {suffix ? <em>{suffix}</em> : null}
      </span>
    </label>
  );
}

export function StrategyEntryExitPanel({
  profile,
  onChange,
}: {
  profile: StrategyProfile;
  onChange: (patch: Partial<StrategyProfile>) => void;
}) {
  return (
    <section className="sm-card sm-card-fill">
      <h3>Entry & Exit</h3>
      <p>Tickets stay open until stop loss or take profit is hit. These defaults seed each script until you set risk on Scripts & Risk.</p>
      <div className="sm-fields">
        <NumberField label="Default quantity" value={profile.qty} min={0.001} max={1000} step={0.01} onChange={(qty) => onChange({ qty })} />
        <NumberField label="Scan interval" value={profile.scanIntervalSec} min={5} max={300} step={1} suffix="s" onChange={(scanIntervalSec) => onChange({ scanIntervalSec })} />
        <NumberField label="Default stop loss" value={profile.slPct} min={profile.minLossPct} max={profile.maxLossPct} step={0.05} suffix="%" onChange={(slPct) => onChange({ slPct })} />
        <NumberField label="Default take profit" value={profile.tpPct} min={0.05} max={50} step={0.05} suffix="%" onChange={(tpPct) => onChange({ tpPct })} />
        <NumberField label="Default min loss" value={profile.minLossPct} min={0.05} max={20} step={0.05} suffix="%" onChange={(minLossPct) => onChange({ minLossPct })} />
        <NumberField label="Default max loss" value={profile.maxLossPct} min={profile.minLossPct} max={50} step={0.05} suffix="%" onChange={(maxLossPct) => onChange({ maxLossPct })} />
      </div>
    </section>
  );
}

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
      <p>Setups below the minimum score stay on hold.</p>
      <div className="sm-fields">
        <NumberField label="Scan interval" value={profile.scanIntervalSec} min={5} max={300} step={1} suffix="s" onChange={(scanIntervalSec) => onChange({ scanIntervalSec })} />
        <NumberField label="Cooldown" value={profile.cooldownSec} min={5} max={3600} step={1} suffix="s" onChange={(cooldownSec) => onChange({ cooldownSec })} />
        <NumberField label="Default max open" value={profile.maxOpen} min={1} max={20} step={1} onChange={(maxOpen) => onChange({ maxOpen })} />
        <NumberField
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

export function StrategyScriptsPanel({
  profile,
  available,
  onChange,
}: {
  profile: StrategyProfile;
  available: string[];
  onChange: (patch: Partial<StrategyProfile>) => void;
}) {
  const toggleScript = (symbol: string, enabled: boolean) => {
    const key = symbol.toUpperCase();
    const scripts = enabled
      ? profile.scripts.includes(key) ? profile.scripts : [...profile.scripts, key]
      : profile.scripts.filter((item) => item !== key);
    onChange({
      scripts,
      scriptRisk: enabled && !profile.scriptRisk[key]
        ? { ...profile.scriptRisk, [key]: defaultScriptRisk(profile) }
        : profile.scriptRisk,
    });
  };

  const patchRisk = (symbol: string, patch: Partial<StrategyScriptRisk>) => {
    onChange({ scriptRisk: patchScriptRisk(profile, symbol, patch) });
  };

  return (
    <section className="sm-card sm-card-fill">
      <h3>Scripts & Risk</h3>
      <p>
        {profile.scripts.length
          ? "Each enabled script uses its own quantity, stop, target, and max open."
          : "No script selected, so the manager scripts use the default risk from Entry & Exit."}
      </p>
      <div className="sm-script-risk">
        {available.map((symbol) => {
          const enabled = profile.scripts.includes(symbol);
          const risk = scriptRiskFor(profile, symbol);
          return (
            <article key={symbol} className={`sm-script-risk-card ${enabled ? "" : "is-off"}`}>
              <div className="sm-script-risk-head">
                <strong>{displaySymbol(symbol)}</strong>
                <StrategyToggle
                  checked={enabled}
                  label={`${displaySymbol(symbol)} ${enabled ? "enabled" : "disabled"}`}
                  onChange={(checked) => toggleScript(symbol, checked)}
                />
              </div>
              <div className="sm-fields">
                <NumberField label="Quantity" value={risk.qty} min={0.001} max={1000} step={0.01} onChange={(qty) => patchRisk(symbol, { qty })} />
                <NumberField label="Max open" value={risk.maxOpen} min={1} max={20} step={1} onChange={(maxOpen) => patchRisk(symbol, { maxOpen })} />
                <NumberField label="Stop loss" value={risk.slPct} min={risk.minLossPct} max={risk.maxLossPct} step={0.05} suffix="%" onChange={(slPct) => patchRisk(symbol, { slPct })} />
                <NumberField label="Take profit" value={risk.tpPct} min={0.05} max={50} step={0.05} suffix="%" onChange={(tpPct) => patchRisk(symbol, { tpPct })} />
                <NumberField label="Min loss" value={risk.minLossPct} min={0.05} max={20} step={0.05} suffix="%" onChange={(minLossPct) => patchRisk(symbol, { minLossPct })} />
                <NumberField label="Max loss" value={risk.maxLossPct} min={risk.minLossPct} max={50} step={0.05} suffix="%" onChange={(maxLossPct) => patchRisk(symbol, { maxLossPct })} />
              </div>
            </article>
          );
        })}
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
