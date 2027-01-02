"use client";

import type { StrategyProfile, StrategySessionId } from "@/lib/engine/strategyProfiles";
import { STRATEGY_TOGGLE_HINTS } from "./strategyToggleHints";
import { StrategySwitchRow } from "./StrategyToggle";

const SESSIONS: { id: StrategySessionId; label: string }[] = [
  { id: "asian", label: "Asian" },
  { id: "london", label: "London" },
  { id: "newYork", label: "New York" },
  { id: "overlap", label: "LON-NY Overlap" },
];

export function StrategySessionToggles({
  sessions,
  onChange,
}: {
  sessions: StrategyProfile["sessions"];
  onChange: (id: StrategySessionId, checked: boolean) => void;
}) {
  return (
    <div className="sm-session-cat">
      <h4>Trading Session</h4>
      <div className="sm-session-grid">
        {SESSIONS.map((session) => (
          <StrategySwitchRow
            key={session.id}
            checked={sessions[session.id]}
            label={session.label}
            info={STRATEGY_TOGGLE_HINTS.session[session.id]}
            onChange={(checked) => onChange(session.id, checked)}
          />
        ))}
      </div>
    </div>
  );
}
