"use client";

import { STRATEGY_TIMEFRAME_OPTIONS, type StrategyTimeframe } from "@/lib/engine/smcStrategy";
import type { StrategyProfile } from "@/lib/engine/strategyProfiles";
import { StrategyChartSketch } from "./StrategyChartSketch";
import { StrategySwitchRow } from "./StrategyToggle";

export function StrategySessionCard({
  profile,
  onChange,
}: {
  profile: StrategyProfile;
  onChange: (patch: Partial<StrategyProfile>) => void;
}) {
  return (
    <section className="sm-card sm-card-chart">
      <StrategyChartSketch title={profile.name} />
      <h3>Timeframe & Session</h3>
      <label className="sm-select">
        <span>HTF Bias (Trend)</span>
        <select value={profile.htfBias} onChange={(event) => onChange({ htfBias: event.target.value as StrategyTimeframe })}>
          {STRATEGY_TIMEFRAME_OPTIONS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label className="sm-select">
        <span>Setup Timeframe</span>
        <select value={profile.setupTimeframe} onChange={(event) => onChange({ setupTimeframe: event.target.value as StrategyTimeframe })}>
          {STRATEGY_TIMEFRAME_OPTIONS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label className="sm-select">
        <span>Entry Timeframe</span>
        <select value={profile.entryTimeframe} onChange={(event) => onChange({ entryTimeframe: event.target.value as StrategyTimeframe })}>
          {STRATEGY_TIMEFRAME_OPTIONS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <div className="sm-sessions">
        <span>Trading Session</span>
        {(
          [
            ["asian", "Asian"],
            ["london", "London"],
            ["newYork", "New York"],
          ] as const
        ).map(([key, label]) => (
          <StrategySwitchRow
            key={key}
            checked={profile.sessions[key]}
            label={label}
            onChange={(checked) => onChange({ sessions: { ...profile.sessions, [key]: checked } })}
          />
        ))}
      </div>
      <StrategySwitchRow
        checked={profile.sessions.overlap}
        label="LON-NY Overlap"
        onChange={(checked) => onChange({ sessions: { ...profile.sessions, overlap: checked } })}
      />
    </section>
  );
}
