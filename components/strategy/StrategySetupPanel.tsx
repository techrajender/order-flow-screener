"use client";

import type { StrategyProfile } from "@/lib/engine/strategyProfiles";
import { StrategyConditionsCard } from "./StrategyConditionsCard";
import { StrategyConfluenceCard } from "./StrategyConfluenceCard";
import { StrategyExecutionCard } from "./StrategyExecutionCard";
import { StrategySessionCard } from "./StrategySessionCard";
import { StrategyStructureCard } from "./StrategyStructureCard";

export function StrategySetupPanel({
  profile,
  onChange,
}: {
  profile: StrategyProfile;
  onChange: (patch: Partial<StrategyProfile>) => void;
}) {
  return (
    <div className="sm-setup">
      <StrategyConditionsCard profile={profile} onChange={onChange} />
      <StrategyStructureCard profile={profile} onChange={onChange} />
      <StrategySessionCard profile={profile} onChange={onChange} />
      <StrategyConfluenceCard profile={profile} onChange={onChange} />
      <StrategyExecutionCard profile={profile} onChange={onChange} />
    </div>
  );
}
