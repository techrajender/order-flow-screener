"use client";

import type { StrategyProfile } from "@/lib/engine/strategyProfiles";
import { STRATEGY_TOGGLE_HINTS } from "./strategyToggleHints";
import { StrategySection, StrategyTile } from "./StrategySection";

export function StrategyExecutionCard({
  profile,
  onChange,
}: {
  profile: StrategyProfile;
  onChange: (patch: Partial<StrategyProfile>) => void;
}) {
  return (
    <StrategySection icon="Zap" title="Execution Mode" meta="What happens when a setup passes" className="sm-execution">
      <div className="sm-bar sm-exec" role="group" aria-label="Execution mode">
        {(
          [
            ["signal", "Signal Only", "Bell"],
            ["confirm", "Manual Confirm", "Check"],
            ["auto", "Auto Trade", "Zap"],
          ] as const
        ).map(([value, label, icon]) => {
          const active = profile.executionMode === value;
          return (
            <button
              key={value}
              type="button"
              className={`sm-stat ${active ? "is-active" : ""}`}
              aria-pressed={active}
              onClick={() => onChange({ executionMode: value })}
            >
              <StrategyTile icon={icon} tone={active ? "accent" : undefined} />
              <span className="sm-text">
                <strong>{label}</strong>
                <span className="sm-meta">{STRATEGY_TOGGLE_HINTS.execution[value]}</span>
              </span>
            </button>
          );
        })}
      </div>
    </StrategySection>
  );
}
