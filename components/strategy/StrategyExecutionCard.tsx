"use client";

import type { StrategyProfile } from "@/lib/engine/strategyProfiles";
import { STRATEGY_TOGGLE_HINTS } from "./strategyToggleHints";
import { StrategySwitchRow } from "./StrategyToggle";

export function StrategyExecutionCard({
  profile,
  onChange,
}: {
  profile: StrategyProfile;
  onChange: (patch: Partial<StrategyProfile>) => void;
}) {
  return (
    <section className="sm-card sm-card-chart">
      <h3>Execution Mode</h3>
      <div className="sm-exec-grid">
        {(
          [
            ["signal", "Signal Only"],
            ["confirm", "Manual Confirm"],
            ["auto", "Auto Trade"],
          ] as const
        ).map(([value, label]) => (
          <StrategySwitchRow
            key={value}
            checked={profile.executionMode === value}
            label={label}
            info={STRATEGY_TOGGLE_HINTS.execution[value]}
            onChange={() => onChange({ executionMode: value })}
          />
        ))}
      </div>
    </section>
  );
}
