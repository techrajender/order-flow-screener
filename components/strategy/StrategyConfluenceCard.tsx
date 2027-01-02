"use client";

import { strategyConfluenceLabels, type StrategyConfluenceWeights, type StrategyProfile } from "@/lib/engine/strategyProfiles";
import { strategyConfluenceHint } from "./strategyToggleHints";
import { StrategyToggle } from "./StrategyToggle";

const SCORE_KEYS: (keyof StrategyConfluenceWeights)[] = [
  "htfAlignment",
  "primaryConfirmed",
  "validOrderBlock",
  "activeFvg",
  "liquiditySweep",
  "sessionTiming",
  "entryCandle",
];

export function StrategyConfluenceCard({
  profile,
  onChange,
}: {
  profile: StrategyProfile;
  onChange: (patch: Partial<StrategyProfile>) => void;
}) {
  const labels = strategyConfluenceLabels(profile.baseId);
  const score = SCORE_KEYS.reduce((sum, key) => sum + (profile.confluence[key] ? profile.confluenceWeights[key] : 0), 0);

  return (
    <section className="sm-card">
      <h3>Confluence & Scoring</h3>
      {SCORE_KEYS.map((key) => (
        <div key={key} className="sm-score">
          <span>{labels[key]}</span>
          {profile.confluence[key] ? (
            <select
              aria-label={`${labels[key]} score`}
              value={profile.confluenceWeights[key]}
              onChange={(event) => onChange({ confluenceWeights: { ...profile.confluenceWeights, [key]: Number(event.target.value) } })}
            >
              {[0, 1, 2, 3].map((value) => (
                <option key={value} value={value}>
                  +{value}
                </option>
              ))}
            </select>
          ) : null}
          <StrategyToggle
            checked={profile.confluence[key]}
            label={labels[key]}
            info={strategyConfluenceHint(profile.baseId, key)}
            onChange={(checked) => onChange({ confluence: { ...profile.confluence, [key]: checked } })}
          />
        </div>
      ))}
      <label className="sm-select">
        <span>Min Score to Trade</span>
        <select
          value={profile.confluence.minScore}
          onChange={(event) => onChange({ confluence: { ...profile.confluence, minScore: Number(event.target.value) } })}
        >
          {Array.from({ length: 10 }, (_, index) => index + 1).map((value) => (
            <option key={value} value={value}>
              {value} / 10
            </option>
          ))}
        </select>
      </label>
      <p className="sm-score-total">Current score {Math.min(10, score)} / 10</p>
    </section>
  );
}
