"use client";

import { useRef } from "react";
import { Icon } from "@/components/ui/Icons";
import { STRATEGY_PRESET_OPTIONS, type StrategyManagerPreset } from "@/lib/engine/strategyProfiles";

export function StrategyScriptsToolbar({
  total,
  enabled,
  preset,
  onPreset,
  onApplyAll,
  onImport,
  onExport,
}: {
  total: number;
  enabled: number;
  preset: StrategyManagerPreset;
  onPreset: (preset: StrategyManagerPreset) => void;
  onApplyAll: () => void;
  onImport: (file: File) => void;
  onExport: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const disabled = Math.max(0, total - enabled);

  return (
    <div className="sm-scripts-toolbar">
      <div className="sm-scripts-stats">
        <span className="sm-scripts-stat-icon" aria-hidden>
          <Icon.Layers />
        </span>
        <div>
          <span>Total Scripts</span>
          <strong>{total}</strong>
        </div>
        <div>
          <span>Enabled</span>
          <strong className="is-on">{enabled}</strong>
        </div>
        <div>
          <span>Disabled</span>
          <strong>{disabled}</strong>
        </div>
      </div>
      <label className="sm-tool">
        <span>Risk Preset</span>
        <select value={preset} aria-label="Script risk preset" onChange={(event) => onPreset(event.target.value as StrategyManagerPreset)}>
          {STRATEGY_PRESET_OPTIONS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <div className="sm-scripts-tools">
        <button type="button" className="sm-ghost" onClick={onApplyAll}>
          <Icon.Layers /> Apply to All
        </button>
        <button type="button" className="sm-ghost" onClick={() => inputRef.current?.click()}>
          <Icon.Upload /> Import
        </button>
        <button type="button" className="sm-ghost" onClick={onExport}>
          <Icon.Download /> Export
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="application/json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onImport(file);
            event.target.value = "";
          }}
        />
      </div>
    </div>
  );
}
