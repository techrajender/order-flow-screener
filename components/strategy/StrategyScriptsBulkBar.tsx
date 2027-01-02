"use client";

import { Icon } from "@/components/ui/Icons";
import type { StrategySlTpMode } from "@/lib/engine/strategyProfiles";
import { StrategyNumberField } from "./StrategyNumberField";
import { StrategySlTpMode } from "./StrategySlTpMode";

const ACTIONS: { id: "enable" | "disable"; label: string }[] = [
  { id: "enable", label: "Enable" },
  { id: "disable", label: "Disable" },
];

export function StrategyScriptsBulkBar({
  action,
  mode,
  riskReward,
  slPct,
  slPoints,
  selectedCount,
  onAction,
  onApply,
  onMode,
  onRiskReward,
  onSlPct,
  onSlPoints,
}: {
  action: "enable" | "disable";
  mode: StrategySlTpMode;
  riskReward: number;
  slPct: number;
  slPoints: number;
  selectedCount: number;
  onAction: (action: "enable" | "disable") => void;
  onApply: () => void;
  onMode: (mode: StrategySlTpMode) => void;
  onRiskReward: (value: number) => void;
  onSlPct: (value: number) => void;
  onSlPoints: (value: number) => void;
}) {
  const selected = selectedCount > 0;
  const points = mode === "points";
  const reward = mode === "rr";

  return (
    <div className="sm-scripts-bulk">
      <div className="sm-scripts-bulk-group">
        <strong>
          <Icon.Layers /> Bulk
        </strong>
        <span className={`sm-scripts-bulk-count ${selected ? "" : "is-empty"}`}>
          {selected ? `${selectedCount} selected` : "None selected"}
        </span>
      </div>
      <div className="sm-scripts-bulk-group sm-scripts-bulk-run" role="group" aria-label="Bulk script action">
        {ACTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={action === item.id ? "is-on" : ""}
            aria-pressed={action === item.id}
            onClick={() => onAction(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="sm-scripts-bulk-group sm-scripts-bulk-stop">
        <span>Stop</span>
        <StrategySlTpMode value={mode} label="Bulk stop mode" onChange={onMode} />
        <StrategyNumberField
          label="SL"
          value={points ? slPoints : slPct}
          min={points ? 0 : 0.05}
          max={points ? 1_000_000 : 50}
          step={points ? 0.5 : 0.05}
          suffix={points ? "pts" : "%"}
          onChange={points ? onSlPoints : onSlPct}
        />
        {reward ? (
          <StrategyNumberField label="R:R" value={riskReward} min={0.1} max={20} step={0.1} onChange={onRiskReward} />
        ) : null}
      </div>
      <button
        type="button"
        className="sm-add sm-add-compact"
        onClick={onApply}
        disabled={!selected}
        aria-label={selected ? `Apply bulk settings to ${selectedCount} selected scripts` : "Select scripts to apply bulk settings"}
      >
        Apply
      </button>
    </div>
  );
}
