"use client";

import { useRef } from "react";
import { Icon } from "@/components/ui/Icons";
import { STRATEGY_PRESET_OPTIONS, type StrategyManagerPreset } from "@/lib/engine/strategyProfiles";

export function StrategyScriptsToolbar({
  preset,
  onPreset,
  onApplyAll,
  onImport,
  onExport,
}: {
  preset: StrategyManagerPreset;
  onPreset: (preset: StrategyManagerPreset) => void;
  onApplyAll: () => void;
  onImport: (file: File) => void;
  onExport: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="sm-scripts-toolbar">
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
          <Icon.Copy /> Apply to All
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
