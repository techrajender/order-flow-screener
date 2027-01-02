"use client";

import { STRATEGY_TIMEFRAME_OPTIONS, type StrategyTimeframe } from "@/lib/engine/smcStrategy";
import type { StrategyProfile } from "@/lib/engine/strategyProfiles";
import { StrategyChartSketch } from "./StrategyChartSketch";
import { StrategySessionToggles } from "./StrategySessionToggles";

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
      <StrategySessionToggles
        sessions={profile.sessions}
        onChange={(id, checked) => onChange({ sessions: { ...profile.sessions, [id]: checked } })}
      />
    </section>
  );
}
