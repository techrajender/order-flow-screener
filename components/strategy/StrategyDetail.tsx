"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icons";
import type { ClosedChartOrder } from "@/lib/engine/chartOrders";
import type { StrategyProfile } from "@/lib/engine/strategyProfiles";
import { StrategyDetailsPanel } from "./StrategyDetailsPanel";
import { StrategySetupPanel } from "./StrategySetupPanel";
import { StrategyBacktestPanel, StrategyFiltersPanel } from "./StrategyTabPanels";
import { StrategyScriptsPanel } from "./StrategyScriptsPanel";

export type StrategyTab = "details" | "setup" | "filters" | "scripts" | "backtest";

const TABS: { id: StrategyTab; label: string; icon: "Info" | "Sliders" | "Filter" | "Layers" | "SessionProfile" }[] = [
  { id: "details", label: "Details", icon: "Info" },
  { id: "setup", label: "Setup", icon: "Sliders" },
  { id: "filters", label: "Filters", icon: "Filter" },
  { id: "scripts", label: "Scripts & Risk", icon: "Layers" },
  { id: "backtest", label: "Backtest", icon: "SessionProfile" },
];

export function StrategyDetail({
  profile,
  tab,
  scripts,
  history,
  onTab,
  onChange,
  onCopy,
  onReset,
  onDelete,
}: {
  profile: StrategyProfile;
  tab: StrategyTab;
  scripts: string[];
  history: ClosedChartOrder[];
  onTab: (tab: StrategyTab) => void;
  onChange: (patch: Partial<StrategyProfile>) => void;
  onCopy: () => void;
  onReset: () => void;
  onDelete: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const shown = TABS.some((item) => item.id === tab) ? tab : "scripts";

  return (
    <section className="sm-detail">
      <div className="sm-detail-head">
        <span className="sm-detail-icon" aria-hidden>
          {profile.group === "reversal" ? <Icon.Restart /> : <Icon.ArrowUp />}
        </span>
        <div>
          <strong>
            {profile.name}
            <em className={`sm-badge ${profile.enabled ? "is-on" : ""}`}>{profile.enabled ? "Enabled" : "Disabled"}</em>
          </strong>
          <span>{profile.description}</span>
        </div>
        <em className={`sm-badge is-${profile.group}`}>{profile.group === "reversal" ? "Reversal" : "Continuation"}</em>
        <button type="button" className="sm-ghost" onClick={onCopy}>
          <Icon.Copy /> Copy
        </button>
        <button type="button" className="sm-ghost" onClick={onReset}>
          <Icon.Restart /> Reset
        </button>
        <div className="sm-more">
          <button type="button" className="sm-icon-btn" aria-label="More strategy actions" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
            <Icon.More />
          </button>
          {menuOpen ? (
            <div className="sm-more-menu" role="menu">
              <button type="button" role="menuitem" onClick={() => { onCopy(); setMenuOpen(false); }}>
                Duplicate
              </button>
              <button type="button" role="menuitem" onClick={() => { onChange({ enabled: !profile.enabled }); setMenuOpen(false); }}>
                {profile.enabled ? "Disable" : "Enable"}
              </button>
              {profile.custom ? (
                <button type="button" role="menuitem" onClick={() => { onDelete(); setMenuOpen(false); }}>
                  Delete
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      <div className="sm-tabs" role="tablist" aria-label="Strategy sections">
        {TABS.map((item) => {
          const TabIcon = Icon[item.icon];
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={shown === item.id}
              className={shown === item.id ? "is-active" : ""}
              onClick={() => onTab(item.id)}
            >
              <TabIcon />
              {item.label}
            </button>
          );
        })}
      </div>
      {shown === "details" && <StrategyDetailsPanel profile={profile} />}
      {shown === "setup" && <StrategySetupPanel profile={profile} onChange={onChange} />}
      {shown === "filters" && <StrategyFiltersPanel profile={profile} onChange={onChange} />}
      {shown === "scripts" && <StrategyScriptsPanel profile={profile} available={scripts} onChange={onChange} />}
      {shown === "backtest" && <StrategyBacktestPanel profile={profile} history={history} />}
    </section>
  );
}
