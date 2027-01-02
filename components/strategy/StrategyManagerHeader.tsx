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
import { StrategyStat, StrategyTile } from "./StrategySection";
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
          <StrategyTile icon="Zap" tone="accent" />
          <div className="sm-text">
            <strong>Strategy Manager</strong>
            <span className="sm-meta">SMC strategies, scripts, conditions and risk</span>
          </div>
        </div>
        <div className="sm-header-tools">
          <label className="sm-tool">
            <span>Mode</span>
            <select value={mode} aria-label="Strategy mode" onChange={(event) => onMode(event.target.value as StrategyManagerMode)}>
              {STRATEGY_MODE_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="sm-tool">
            <span>Preset</span>
            <select value={preset} aria-label="Strategy preset" onChange={(event) => onPreset(event.target.value as StrategyManagerPreset)}>
              {STRATEGY_PRESET_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="sm-add" onClick={onAdd}>
            <Icon.Plus /> Add Strategy
          </button>
          <button type="button" className="sm-icon-btn" aria-label="Reset selected strategy" title="Reset selected strategy" onClick={onReset}>
            <Icon.Restart />
          </button>
          <button type="button" className="sm-icon-btn" aria-label="Close strategy manager" onClick={onClose}>
            <Icon.Close />
          </button>
        </div>
      </div>
      <div className="sm-bar sm-stats">
        <StrategyStat
          icon="Play"
          tone={enabled ? "buy" : undefined}
          value={<>Auto Trade <em className={enabled ? "is-on" : ""}>{enabled ? "ON" : "OFF"}</em></>}
          label="Trades enabled strategies"
        >
          <StrategyToggle checked={enabled} onChange={onEnabled} label="Auto Trade" info={STRATEGY_TOGGLE_HINTS.autoTrade} />
        </StrategyStat>
        <StrategyStat icon="Layers" value={`${on} / ${total}`} label="Enabled" />
        <StrategyStat icon="Restart" value={reversal} label="Reversal" />
        <StrategyStat icon="ArrowUp" value={continuation} label="Continuation" />
        <label className="sm-stat">
          <StrategyTile icon="Shield" />
          <span className="sm-text">
            <select value={globalRiskPct} aria-label="Global risk per trade" onChange={(event) => onRisk(Number(event.target.value))}>
              {GLOBAL_RISK_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {value.toFixed(value % 1 ? 2 : 1)}%
                </option>
              ))}
            </select>
            <span className="sm-meta">Risk per trade</span>
          </span>
        </label>
      </div>
    </header>
  );
}
