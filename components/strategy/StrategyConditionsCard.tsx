"use client";

import { strategyConditionLabels, type StrategyProfile } from "@/lib/engine/strategyProfiles";
import { StrategySwitchRow } from "./StrategyToggle";

export function StrategyConditionsCard({
  profile,
  onChange,
}: {
  profile: StrategyProfile;
  onChange: (patch: Partial<StrategyProfile>) => void;
}) {
  const labels = strategyConditionLabels(profile.baseId);
  return (
    <section className="sm-card">
      <h3>Strategy Conditions</h3>
      {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => (
        <StrategySwitchRow
          key={key}
          checked={profile.conditions[key]}
          label={labels[key]}
          onChange={(checked) => onChange({ conditions: { ...profile.conditions, [key]: checked } })}
        />
      ))}
    </section>
  );
}
