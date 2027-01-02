"use client";

import { useRef, type KeyboardEvent } from "react";
import type { ClosedChartOrder } from "@/lib/engine/chartOrders";
import type { StrategyProfile } from "@/lib/engine/strategyProfiles";
import { StrategyTile, type StrategyIconName } from "./StrategySection";
import { closedStrategyTrades } from "./strategyTrades";

export type StrategyTab = "details" | "setup" | "filters" | "scripts" | "backtest";

const TABS: { id: StrategyTab; label: string; icon: StrategyIconName }[] = [
  { id: "details", label: "Details", icon: "Info" },
  { id: "setup", label: "Setup", icon: "Sliders" },
  { id: "filters", label: "Filters", icon: "Filter" },
  { id: "scripts", label: "Scripts & Risk", icon: "Layers" },
  { id: "backtest", label: "Backtest", icon: "SessionProfile" },
];

export const STRATEGY_TABPANEL_ID = "sm-tabpanel";
export const strategyTabId = (tab: StrategyTab) => `sm-tab-${tab}`;

function tabSummaries(profile: StrategyProfile, history: ClosedChartOrder[]): Record<StrategyTab, string> {
  const trades = closedStrategyTrades(profile, history);
  const wins = trades.filter((order) => order.pnl > 0).length;
  return {
    details: "Rules & defaults",
    setup: `${profile.htfBias} › ${profile.setupTimeframe} › ${profile.entryTimeframe}`,
    filters: `Score ≥ ${profile.confluence.minScore} · ${profile.scanIntervalSec}s`,
    scripts: profile.scripts.length ? `${profile.scripts.length} enabled` : "None enabled",
    backtest: trades.length ? `${Math.round((wins / trades.length) * 100)}% win of ${trades.length}` : "No trades",
  };
}

export function StrategyTabs({
  profile,
  history,
  value,
  onChange,
}: {
  profile: StrategyProfile;
  history: ClosedChartOrder[];
  value: StrategyTab;
  onChange: (tab: StrategyTab) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const summaries = tabSummaries(profile, history);
  const blocked = profile.enabled && !profile.scripts.length;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = TABS.findIndex((item) => item.id === value);
    const next = {
      ArrowRight: (index + 1) % TABS.length,
      ArrowLeft: (index - 1 + TABS.length) % TABS.length,
      Home: 0,
      End: TABS.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onChange(TABS[next].id);
    listRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <div ref={listRef} className="sm-tabs" role="tablist" aria-label="Strategy sections" onKeyDown={onKeyDown}>
      {TABS.map((item) => {
        const active = value === item.id;
        return (
          <button
            key={item.id}
            id={strategyTabId(item.id)}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={STRATEGY_TABPANEL_ID}
            tabIndex={active ? 0 : -1}
            className={active ? "is-active" : ""}
            onClick={() => onChange(item.id)}
          >
            <StrategyTile icon={item.icon} tone={active ? "accent" : undefined} />
            <span className="sm-text">
              <strong>{item.label}</strong>
              <span className={`sm-meta ${item.id === "scripts" && blocked ? "is-warn" : ""}`}>{summaries[item.id]}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
