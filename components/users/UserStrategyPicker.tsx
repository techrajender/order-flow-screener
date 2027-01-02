"use client";

import { STRATEGY_CATALOG } from "@/lib/engine/strategyProfiles";
import { StrategyTile } from "@/components/strategy/StrategySection";
import { StrategyToggle } from "@/components/strategy/StrategyToggle";

/** Switch for each built-in strategy, with a shortcut for all of them. */
export function UserStrategyPicker({
  owner,
  value,
  disabled = false,
  onChange,
}: {
  owner: string;
  value: string[];
  disabled?: boolean;
  onChange: (strategies: string[]) => void;
}) {
  const all = STRATEGY_CATALOG.every((item) => value.includes(item.id));
  return (
    <fieldset className="um-picker" disabled={disabled}>
      <legend className="sm-sr">Strategies for {owner}</legend>
      <div className="sm-script-group-head">
        <strong>Strategies</strong>
        <span className="sm-script-count">
          {value.length} / {STRATEGY_CATALOG.length}
        </span>
        <button type="button" className="sm-link" onClick={() => onChange(all ? [] : STRATEGY_CATALOG.map((item) => item.id))}>
          {all ? "Unassign all" : "Assign all"}
        </button>
      </div>
      <div className="um-strategies">
        {STRATEGY_CATALOG.map((item) => {
          const assigned = value.includes(item.id);
          return (
            <div key={item.id} className="um-strategy">
              <StrategyTile icon={item.group === "reversal" ? "Restart" : "ArrowUp"} tone={assigned ? "accent" : undefined} />
              <div className="sm-text">
                <strong>{item.name}</strong>
                <span className="sm-meta">{assigned ? "Assigned" : "Not assigned"}</span>
              </div>
              <StrategyToggle
                checked={assigned}
                label={`${item.name} for ${owner}`}
                onChange={(next) => onChange(next ? [...value, item.id] : value.filter((id) => id !== item.id))}
              />
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
