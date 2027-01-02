"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icons";
import type { ClosedChartOrder } from "@/lib/engine/chartOrders";
import type { StrategyProfile } from "@/lib/engine/strategyProfiles";
import { StrategyDetailsPanel } from "./StrategyDetailsPanel";
import { StrategyTile } from "./StrategySection";
import { StrategySetupPanel } from "./StrategySetupPanel";
import { StrategyBacktestPanel, StrategyFiltersPanel } from "./StrategyTabPanels";
import { StrategyScriptsPanel } from "./StrategyScriptsPanel";
import { STRATEGY_TABPANEL_ID, strategyTabId, StrategyTabs, type StrategyTab } from "./StrategyTabs";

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

  return (
    <section className="sm-detail">
      <div className="sm-detail-head">
        <StrategyTile icon={profile.group === "reversal" ? "Restart" : "ArrowUp"} tone="accent" />
        <div className="sm-text">
          <div className="sm-detail-title">
            <strong>{profile.name}</strong>
            <em className={`sm-badge ${profile.enabled ? "is-on" : ""}`}>{profile.enabled ? "Enabled" : "Disabled"}</em>
            <em className="sm-badge">{profile.group === "reversal" ? "Reversal" : "Continuation"}</em>
          </div>
          <span className="sm-meta" title={profile.description}>
            {profile.description}
          </span>
        </div>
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
      <StrategyTabs profile={profile} history={history} value={tab} onChange={onTab} />
      <div id={STRATEGY_TABPANEL_ID} role="tabpanel" aria-labelledby={strategyTabId(tab)}>
        {tab === "details" && <StrategyDetailsPanel profile={profile} />}
        {tab === "setup" && <StrategySetupPanel profile={profile} onChange={onChange} />}
        {tab === "filters" && <StrategyFiltersPanel profile={profile} onChange={onChange} />}
        {tab === "scripts" && <StrategyScriptsPanel profile={profile} available={scripts} onChange={onChange} />}
        {tab === "backtest" && <StrategyBacktestPanel profile={profile} history={history} />}
      </div>
    </section>
  );
}
