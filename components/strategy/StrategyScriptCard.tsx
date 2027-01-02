"use client";

import { AssetLogo } from "@/components/AssetLogo";
import { Icon } from "@/components/ui/Icons";
import { displaySymbol } from "@/lib/config/stocks";
import type { StrategyScriptRisk, StrategySlTpMode } from "@/lib/engine/strategyProfiles";
import { StrategyNumberField } from "./StrategyNumberField";
import { StrategySlTpMode } from "./StrategySlTpMode";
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
  const suffix = points ? "pts" : "%";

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
            <span className="sm-meta">
              {enabled ? (
                <>
                  <em className={custom ? "is-custom" : ""}>{custom ? "Custom" : "Default"}</em> · Risk {risk.riskPct.toFixed(2)}% · R:R 1:{risk.riskReward.toFixed(1)}
                </>
              ) : (
                `Qty ${risk.qty} · SL ${slValue}${points ? " pts" : "%"}`
              )}
            </span>
          </span>
        </button>
        {enabled ? (
          <>
            <button type="button" className="sm-icon-btn" aria-label={`Copy ${name} risk`} title="Copy risk" onClick={onCopy}>
              <Icon.Copy />
            </button>
            <button type="button" className="sm-icon-btn" aria-label={`Restore ${name} defaults`} title="Restore defaults" onClick={onReset}>
              <Icon.Restart />
            </button>
          </>
        ) : null}
        <StrategyToggle
          checked={enabled}
          label={`${name} ${enabled ? "enabled" : "disabled"}`}
          onChange={onToggle}
        />
      </div>
      {enabled ? (
        <div className="sm-script-fields">
          <div className="sm-script-set is-exit" role="group" aria-label={`${name} exits`}>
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
              suffix={suffix}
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
              label={risk.tpAuto ? "TP (auto)" : "Take profit"}
              value={tpValue}
              min={points ? 0 : 0.05}
              max={points ? 1_000_000 : 50}
              step={points ? 0.5 : 0.05}
              suffix={suffix}
              onChange={(value) => onPatch(points ? { tpPoints: value, tpAuto: false } : { tpPct: value, tpAuto: false })}
            />
          </div>
          <div className="sm-script-set" role="group" aria-label={`${name} size and limits`}>
            <StrategyNumberField label="Quantity" value={risk.qty} min={0.001} max={1000} step={0.01} onChange={(qty) => onPatch({ qty })} />
            <StrategyNumberField label="Max open" value={risk.maxOpen} min={1} max={20} step={1} onChange={(maxOpen) => onPatch({ maxOpen })} />
            <StrategyNumberField label="Min loss" value={risk.minLossPct} min={0.05} max={20} step={0.05} suffix="%" onChange={(minLossPct) => onPatch({ minLossPct })} />
            <StrategyNumberField label="Max loss" value={risk.maxLossPct} min={risk.minLossPct} max={50} step={0.05} suffix="%" onChange={(maxLossPct) => onPatch({ maxLossPct })} />
          </div>
        </div>
      ) : null}
    </article>
  );
}
