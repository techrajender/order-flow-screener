"use client";

import { strategyConditionLabels, type StrategyProfile } from "@/lib/engine/strategyProfiles";
import { strategyConditionHint } from "./strategyToggleHints";
import { StrategySection } from "./StrategySection";
import { StrategySwitchRow } from "./StrategyToggle";

export function StrategyConditionsCard({
  profile,
  onChange,
}: {
  profile: StrategyProfile;
  onChange: (patch: Partial<StrategyProfile>) => void;
}) {
  const labels = strategyConditionLabels(profile.baseId);
  const keys = Object.keys(labels) as (keyof typeof labels)[];
  const required = keys.filter((key) => profile.conditions[key]).length;
  return (
    <StrategySection icon="Check" title="Strategy Conditions" meta={`${required} of ${keys.length} required`}>
      {keys.map((key) => (
        <StrategySwitchRow
          key={key}
          checked={profile.conditions[key]}
          label={labels[key]}
          info={strategyConditionHint(profile.baseId, key)}
          onChange={(checked) => onChange({ conditions: { ...profile.conditions, [key]: checked } })}
        />
      ))}
    </StrategySection>
  );
}
