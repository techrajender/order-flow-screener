"use client";

import type { StrategyProfile } from "@/lib/engine/strategyProfiles";
import { StrategySwitchRow } from "./StrategyToggle";

export function StrategyExecutionCard({
  profile,
  onChange,
}: {
  profile: StrategyProfile;
  onChange: (patch: Partial<StrategyProfile>) => void;
}) {
  return (
    <section className="sm-card">
      <h3>Execution Mode</h3>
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
          onChange={() => onChange({ executionMode: value })}
        />
      ))}
    </section>
  );
}
