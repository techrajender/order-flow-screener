"use client";

import {
  STRATEGY_CONFIRMATION_OPTIONS,
  STRATEGY_FVG_OPTIONS,
  STRATEGY_OB_OPTIONS,
  type StrategyProfile,
} from "@/lib/engine/strategyProfiles";
import { StrategySection } from "./StrategySection";

export function StrategyStructureCard({
  profile,
  onChange,
}: {
  profile: StrategyProfile;
  onChange: (patch: Partial<StrategyProfile>) => void;
}) {
  return (
    <StrategySection icon="Network" title="Structure Settings" meta="Confirmation and zone rules">
      {profile.conditions.primary ? (
        <label className="sm-select">
          <span>{profile.baseId === "chochReversal" ? "CHoCH Confirmation" : "Confirmation"}</span>
          <select
            value={profile.structure.confirmation}
            onChange={(event) => onChange({ structure: { ...profile.structure, confirmation: event.target.value } })}
          >
            {STRATEGY_CONFIRMATION_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {profile.conditions.orderBlock ? (
        <label className="sm-select">
          <span>OB Type</span>
          <select value={profile.structure.obType} onChange={(event) => onChange({ structure: { ...profile.structure, obType: event.target.value } })}>
            {STRATEGY_OB_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {profile.conditions.fairValueGap ? (
        <label className="sm-select">
          <span>FVG Type</span>
          <select value={profile.structure.fvgType} onChange={(event) => onChange({ structure: { ...profile.structure, fvgType: event.target.value } })}>
            {STRATEGY_FVG_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {profile.conditions.fairValueGap || profile.conditions.structureValidation ? (
        <label className="sm-select">
          <span>Displacement (Min)</span>
          <span className="sm-number">
            <input
              type="number"
              min={0.5}
              max={5}
              step={0.1}
              value={profile.structure.displacement}
              onChange={(event) => onChange({ structure: { ...profile.structure, displacement: Number(event.target.value) } })}
            />
            <em>ATR</em>
          </span>
        </label>
      ) : null}
    </StrategySection>
  );
}
