"use client";

import { AssetLogo } from "@/components/AssetLogo";
import { Icon } from "@/components/ui/Icons";
import { displaySymbol } from "@/lib/config/stocks";
import type { StrategyScriptRisk, StrategySlTpMode } from "@/lib/engine/strategyProfiles";
import { StrategyNumberField } from "./StrategyNumberField";
import { StrategySlTpMode } from "./StrategySlTpMode";
import { STRATEGY_TOGGLE_HINTS } from "./strategyToggleHints";
import { StrategyToggle } from "./StrategyToggle";

export function StrategyScriptCard({
  symbol,
  enabled,
  selected,
  custom,
  risk,
  onSelect,
  onToggle,
  onPatch,
  onReset,
  onCopy,
}: {
  symbol: string;
  enabled: boolean;
  selected: boolean;
  custom: boolean;
  risk: StrategyScriptRisk;
  onSelect: () => void;
  onToggle: (enabled: boolean) => void;
  onPatch: (patch: Partial<StrategyScriptRisk>) => void;
  onReset: () => void;
  onCopy: () => void;
}) {
  const name = displaySymbol(symbol);
  const points = risk.slTpMode === "points";
  const reward = risk.slTpMode === "rr";
  const slValue = points ? risk.slPoints : risk.slPct;
  const tpValue = points ? risk.tpPoints : risk.tpPct;
  const slSuffix = points ? "Points" : "%";
  const tpSuffix = points ? "Points" : "%";

  const patchMode = (slTpMode: StrategySlTpMode) => {
    onPatch({ slTpMode, tpAuto: slTpMode === "rr" ? true : risk.tpAuto });
  };

  return (
    <article className={`sm-script-risk-card ${enabled ? "is-on" : "is-off"} ${selected ? "is-selected" : ""}`}>
      <div className="sm-script-risk-head">
        <button type="button" className="sm-script-pick" onClick={onSelect} aria-pressed={selected} aria-label={`Select ${name}`}>
          <span className="sm-tile">{selected ? <Icon.Check /> : <AssetLogo symbol={symbol} size={18} />}</span>
          <span className="sm-text">
            <strong>{name}</strong>
            <span className={`sm-meta ${enabled ? "is-on" : ""}`}>{enabled ? "Enabled" : "Disabled"}</span>
          </span>
        </button>
        <StrategyToggle
          checked={enabled}
          label={`${name} ${enabled ? "enabled" : "disabled"}`}
          info={STRATEGY_TOGGLE_HINTS.script}
          onChange={onToggle}
        />
        {enabled ? (
          <button type="button" className="sm-icon-btn" aria-label={`Reset ${name} risk`} onClick={onReset}>
            <Icon.Settings />
          </button>
        ) : null}
      </div>
      {enabled ? (
        <>
          <div className="sm-script-card-body">
            <div className="sm-script-card-col">
              <StrategyNumberField label="Quantity" value={risk.qty} min={0.001} max={1000} step={0.01} onChange={(qty) => onPatch({ qty })} />
              <StrategyNumberField label="Max open" value={risk.maxOpen} min={1} max={20} step={1} onChange={(maxOpen) => onPatch({ maxOpen })} />
              <StrategyNumberField label="Min loss" value={risk.minLossPct} min={0.05} max={20} step={0.05} suffix="%" onChange={(minLossPct) => onPatch({ minLossPct })} />
              <StrategyNumberField label="Max loss" value={risk.maxLossPct} min={risk.minLossPct} max={50} step={0.05} suffix="%" onChange={(maxLossPct) => onPatch({ maxLossPct })} />
            </div>
            <div className="sm-script-card-col">
              <div className="sm-script-mode">
                <span>SL/TP Mode</span>
                <StrategySlTpMode value={risk.slTpMode} label={`${name} SL/TP mode`} onChange={patchMode} />
              </div>
              <StrategyNumberField
                label="Stop loss"
                value={slValue}
                min={points ? 0 : risk.minLossPct}
                max={points ? 1_000_000 : risk.maxLossPct}
                step={points ? 0.5 : 0.05}
                suffix={slSuffix}
                onChange={(value) => onPatch(points ? { slPoints: value } : { slPct: value, riskPct: value })}
              />
              {reward ? (
                <StrategyNumberField
                  label="Risk : Reward"
                  value={risk.riskReward}
                  min={0.1}
                  max={20}
                  step={0.1}
                  onChange={(riskReward) => onPatch({ riskReward, tpAuto: true })}
                />
              ) : null}
              <StrategyNumberField
                label={risk.tpAuto ? "Take profit (Auto)" : "Take profit"}
                value={tpValue}
                min={points ? 0 : 0.05}
                max={points ? 1_000_000 : 50}
                step={points ? 0.5 : 0.05}
                suffix={tpSuffix}
                onChange={(value) => onPatch(points ? { tpPoints: value, tpAuto: false } : { tpPct: value, tpAuto: false })}
              />
            </div>
          </div>
          <div className="sm-script-risk-foot">
            <span className={custom ? "is-custom" : ""}>{custom ? "Custom" : "Default"}</span>
            <span>Risk/Trade: {risk.riskPct.toFixed(2)}%</span>
            <span>R:R: 1:{risk.riskReward.toFixed(1)}</span>
            <button type="button" className="sm-icon-btn" aria-label={`Copy ${name} risk`} onClick={onCopy}>
              <Icon.Copy />
            </button>
            <button type="button" className="sm-icon-btn" aria-label={`Restore ${name} defaults`} onClick={onReset}>
              <Icon.Restart />
            </button>
          </div>
        </>
      ) : null}
    </article>
  );
}
