"use client";

import { Icon } from "@/components/ui/Icons";
import {
  GLOBAL_RISK_OPTIONS,
  STRATEGY_MODE_OPTIONS,
  STRATEGY_PRESET_OPTIONS,
  type StrategyManagerMode,
  type StrategyManagerPreset,
  type StrategyProfile,
} from "@/lib/engine/strategyProfiles";
import { STRATEGY_TOGGLE_HINTS } from "./strategyToggleHints";
import { StrategyToggle } from "./StrategyToggle";

export function StrategyManagerHeader({
  enabled,
  profiles,
  globalRiskPct,
  mode,
  preset,
  onEnabled,
  onRisk,
  onMode,
  onPreset,
  onAdd,
  onReset,
  onClose,
}: {
  enabled: boolean;
  profiles: StrategyProfile[];
  globalRiskPct: number;
  mode: StrategyManagerMode;
  preset: StrategyManagerPreset;
  onEnabled: (enabled: boolean) => void;
  onRisk: (value: number) => void;
  onMode: (mode: StrategyManagerMode) => void;
  onPreset: (preset: StrategyManagerPreset) => void;
  onAdd: () => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const total = profiles.length;
  const on = profiles.filter((profile) => profile.enabled).length;
  const reversal = profiles.filter((profile) => profile.group === "reversal" && profile.enabled).length;
  const continuation = profiles.filter((profile) => profile.group === "continuation" && profile.enabled).length;

  return (
    <header className="sm-header">
      <div className="sm-header-top">
        <div className="sm-brand">
          <span className="sm-brand-icon" aria-hidden>
            <Icon.Zap />
          </span>
          <div>
            <strong>Strategy Manager</strong>
            <span>Configure SMC strategies, scripts, conditions and risk for automated or assisted trading.</span>
          </div>
        </div>
        <div className="sm-header-tools">
          <label className="sm-tool">
            <span>Mode:</span>
            <select value={mode} aria-label="Strategy mode" onChange={(event) => onMode(event.target.value as StrategyManagerMode)}>
              {STRATEGY_MODE_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="sm-tool">
            <span>Preset:</span>
            <select value={preset} aria-label="Strategy preset" onChange={(event) => onPreset(event.target.value as StrategyManagerPreset)}>
              {STRATEGY_PRESET_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="sm-icon-btn" aria-label="Reset selected strategy" onClick={onReset}>
            <Icon.Settings />
          </button>
          <button type="button" className="sm-icon-btn" aria-label="Close strategy manager" onClick={onClose}>
            <Icon.Close />
          </button>
        </div>
      </div>
      <div className="sm-stats">
        <div className="sm-stat sm-stat-trade">
          <div>
            <strong>
              Auto Trade {enabled ? <em>ON</em> : <em className="is-off">OFF</em>}
            </strong>
            <span>Open and close trades from enabled strategies.</span>
          </div>
          <StrategyToggle checked={enabled} onChange={onEnabled} label="Auto Trade" info={STRATEGY_TOGGLE_HINTS.autoTrade} />
        </div>
        <div className="sm-stat">
          <span>Enabled Strategies</span>
          <strong>
            {on} / {total}
          </strong>
        </div>
        <div className="sm-stat">
          <span>Reversal</span>
          <strong>{reversal}</strong>
        </div>
        <div className="sm-stat">
          <span>Continuation</span>
          <strong>{continuation}</strong>
        </div>
        <label className="sm-stat sm-risk">
          <span>Global Risk (per trade)</span>
          <select value={globalRiskPct} aria-label="Global risk per trade" onChange={(event) => onRisk(Number(event.target.value))}>
            {GLOBAL_RISK_OPTIONS.map((value) => (
              <option key={value} value={value}>
                {value.toFixed(value % 1 ? 2 : 1)}%
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="sm-add" onClick={onAdd}>
          <Icon.Plus /> Add Strategy
        </button>
      </div>
    </header>
  );
}
