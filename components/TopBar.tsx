"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { useFitDensity } from "@/hooks/useFitDensity";
import { useSessionStore } from "@/lib/session/SessionContext";
import { TIMEFRAME_OPTIONS, type PanelVisibility, type ToolProfile } from "@/lib/types/market";
import { THEME_OPTIONS, type Theme } from "@/lib/theme";
import { displaySymbol } from "@/lib/config/stocks";
import { AssetLogo } from "@/components/AssetLogo";
import type { UserRole } from "@/lib/db/usersDb";
import { useUIStore } from "@/lib/store/uiStore";
import { GitHubIcon, REPO_URL, Wordmark } from "@/components/Logo";
import { Icon } from "@/components/ui/Icons";
import { Button, Menu, MenuCheckbox, MenuSection, Segmented, Select } from "@/components/ui/Primitives";
import AlertsMenu from "@/components/AlertsMenu";
import StrategyMenu from "@/components/StrategyMenu";
import { useExchangeAccountStore } from "@/lib/store/exchangeAccountStore";
import RecordingsMenu from "@/components/RecordingsMenu";
import ExportMenu from "@/components/ExportMenu";
import LayoutMenu from "@/components/LayoutMenu";
import ProfileDrawer from "@/components/ProfileDrawer";
import UserManager from "@/components/users/UserManager";
import LockDuration from "@/components/LockDuration";
import { useLayoutStore } from "@/lib/store/layoutStore";
import { useTerminalLockStore } from "@/lib/store/terminalLockStore";
import { isGridPanelId } from "@/lib/layout/gridPanels";
import "./WatchlistPanel.css";

const PROFILES: { value: ToolProfile; label: string; title: string }[] = [
  { value: "order-flow", label: "Order Flow", title: "Footprint, tape, CVD and volume z-score" },
  { value: "liquidity", label: "Liquidity", title: "Order book, depth, imbalance and traded-volume heatmap" },
  { value: "volatility", label: "Volatility", title: "Realized volatility, volume z-score and tape" },
];

const PANEL_ITEMS: { key: keyof PanelVisibility; label: string; hint: string; group: "Workspace" | "Chart" | "Studies" | "Sidebar" }[] = [
  { key: "watchlist", label: "Watchlist", hint: "Exchanges, market and symbol list", group: "Workspace" },
  { key: "volumeProfile", label: "Session profile", hint: "Volume by price beside the footprint", group: "Chart" },
  { key: "heatmap", label: "Traded-volume heatmap", hint: "Executed volume by price", group: "Chart" },
  { key: "cvd", label: "Cumulative delta", hint: "CVD, or spot vs perp CVD split", group: "Studies" },
  { key: "volumeZ", label: "Volume z-score", hint: "Unusual participation", group: "Studies" },
  { key: "openInterest", label: "Open interest", hint: "OI with price and regime (perps)", group: "Studies" },
  { key: "liquidations", label: "Liquidations", hint: "Forced closes, or estimated liquidation heatmap (perps)", group: "Studies" },
  { key: "venues", label: "Venues", hint: "Price, flow and lead / lag by venue", group: "Studies" },
  { key: "volatility", label: "Realized volatility", hint: "RV, ATR, Parkinson", group: "Studies" },
  { key: "depthOfMarket", label: "Market depth", hint: "Cumulative liquidity curve", group: "Studies" },
  { key: "orderBook", label: "Order book", hint: "Price ladder", group: "Sidebar" },
  { key: "obi", label: "Book imbalance", hint: "OBI gauge and history", group: "Sidebar" },
  { key: "timeSales", label: "Time & sales", hint: "Executed prints", group: "Sidebar" },
];

export default function TopBar({ username, role }: { username?: string; role?: UserRole }) {
  // 0: full labels · 1: icon-only tools · 2: compact Contribute · 3: two rows.
  const [usersOpen, setUsersOpen] = useState(false);
  const closeUsers = useCallback(() => setUsersOpen(false), []);
  const [profileOpen, setProfileOpen] = useState(false);
  const [locking, setLocking] = useState(false);
  const hasPin = useTerminalLockStore((s) => s.hasPin);
  const lockedAt = useTerminalLockStore((s) => s.lockedAt);
  const hydrateLock = useTerminalLockStore((s) => s.hydrate);
  const { ref: topbarRef } = useFitDensity<HTMLElement>(3);
  const symbol = useSessionStore((s) => s.symbol);
  const timeframe = useSessionStore((s) => s.timeframe);
  const setTimeframe = useSessionStore((s) => s.setTimeframe);
  const theme = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);
  const panels = useUIStore((s) => s.panels);
  const toolProfile = useUIStore((s) => s.toolProfile);
  const setToolProfile = useUIStore((s) => s.setToolProfile);
  const setPanelVisible = useUIStore((s) => s.setPanelVisible);
  const view = useUIStore((s) => s.view);
  const setView = useUIStore((s) => s.setView);
  const layoutMode = useLayoutStore((s) => s.mode);
  const gridLayout = useLayoutStore((s) => s.layout);
  const addGridPanel = useLayoutStore((s) => s.addPanel);
  const removeGridPanel = useLayoutStore((s) => s.removePanel);
  // During a replay the market is fixed by the recording.
  const replaying = useSessionStore((s) => s.replay !== null);

  return (
    <header className="topbar" ref={topbarRef}>
      <Link className="brand" href="/" aria-label="rapoX home">
        <Wordmark size={32} />
      </Link>

      <div className="topbar-group">
        <button
          type="button"
          className="topbar-symbol"
          aria-label={`Current instrument ${displaySymbol(symbol)}`}
          title={panels.watchlist ? displaySymbol(symbol) : "Show watchlist"}
          onClick={() => {
            if (!panels.watchlist) setPanelVisible("watchlist", true);
          }}
        >
          <AssetLogo symbol={symbol} size={18} />
          <span>{displaySymbol(symbol)}</span>
        </button>
        {!panels.watchlist && view === "terminal" && (
          <Button
            className="chip"
            aria-label="Show watchlist"
            title="Show watchlist"
            onClick={() => setPanelVisible("watchlist", true)}
          >
            <Icon.Eye />
            <span className="hide-compact">Watchlist</span>
          </Button>
        )}
      </div>

      <fieldset className="topbar-market" disabled={replaying} title={replaying ? "Exit the replay to change the market" : undefined}>
        <div className="topbar-group">
          <Segmented accent value={timeframe} onChange={setTimeframe} options={TIMEFRAME_OPTIONS} ariaLabel="Candle interval" />
        </div>
      </fieldset>

      <div className="topbar-spacer" />

      <div className="topbar-group">
        <Segmented
          value={view}
          onChange={setView}
          ariaLabel="View"
          options={[
            { value: "terminal", label: <span className="view-switch-label"><Icon.Footprint /><span className="hide-compact">Terminal</span></span>, title: "Footprint, book, tape and studies" },
            { value: "surfaces", label: <span className="view-switch-label"><Icon.Box /><span className="hide-compact">3D Surfaces</span></span>, title: "Liquidity, liquidation, funding and OI surfaces in 3D" },
          ]}
        />
      </div>

      <div className="topbar-group topbar-tools">
        <Button
          className="chip"
          data-hint="Exchange accounts"
          aria-label="Accounts"
          onClick={() => useExchangeAccountStore.getState().setDrawerOpen(true)}
        >
          <Icon.Account />
          <span className="hide-compact">Account</span>
        </Button>
        <StrategyMenu />
        <AlertsMenu />
        <RecordingsMenu />
        <ExportMenu />
      </div>

      <div className="topbar-group">
        {layoutMode === "classic" && view === "terminal" && <Segmented value={toolProfile} onChange={setToolProfile} options={PROFILES} ariaLabel="Workspace" />}
        <LayoutMenu />
        <Menu hint="Panels" label={<><Icon.Layout /><span className="hide-compact">Panels</span></>}>
          {(["Workspace", "Chart", "Studies", "Sidebar"] as const).map((group) => (
            <MenuSection key={group} title={group}>
              {PANEL_ITEMS.filter((item) => item.group === group).map((item) => (
                <MenuCheckbox
                  key={item.key}
                  checked={layoutMode === "grid" && isGridPanelId(item.key) ? gridLayout.some((g) => g.i === item.key) : panels[item.key]}
                  onChange={(checked) => {
                    // In grid mode panels are placed on (or removed from) the grid.
                    if (layoutMode === "grid" && isGridPanelId(item.key)) {
                      if (checked) addGridPanel(item.key);
                      else removeGridPanel(item.key);
                    } else setPanelVisible(item.key, checked);
                  }}
                  label={item.label}
                  hint={item.hint}
                />
              ))}
            </MenuSection>
          ))}
        </Menu>
        <Select className="theme-select" value={theme} onChange={(e) => setTheme(e.target.value as Theme)} aria-label="Theme">
          {THEME_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </Select>
      </div>

      <a
        className="ui-button contribute-button is-primary"
        href={REPO_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Contribute on GitHub"
        data-hint="Contribute on GitHub"
      >
        <GitHubIcon size={15} />
        <span className="contribute-label">Contribute</span>
      </a>
      {username ? (
        <div className="topbar-group topbar-session">
          <LockDuration />
          {!lockedAt ? (
            <button
              type="button"
              className="topbar-lock-btn"
              data-hint={hasPin ? "Lock terminal" : "Set a PIN in account settings to enable lock"}
              aria-label="Lock terminal"
              aria-disabled={!hasPin}
              disabled={!hasPin || locking}
              onClick={async () => {
                setLocking(true);
                try {
                  const response = await fetch("/api/auth/lock", { method: "POST" });
                  const body = (await response.json()) as { hasPin?: boolean; lockedAt?: number | null; error?: string };
                  if (!response.ok) return;
                  hydrateLock({ hasPin: body.hasPin ?? true, lockedAt: body.lockedAt ?? Date.now() });
                  setProfileOpen(false);
                } finally {
                  setLocking(false);
                }
              }}
            >
              <Icon.Lock />
            </button>
          ) : null}
          {role === "superadmin" ? (
            <button
              type="button"
              className="topbar-lock-btn"
              data-hint="User management"
              aria-label="User management"
              aria-haspopup="dialog"
              onClick={() => setUsersOpen(true)}
            >
              <Icon.Account />
            </button>
          ) : null}
          <button
            type="button"
            className="topbar-avatar"
            data-hint="Account settings"
            aria-label="Account settings"
            onClick={() => setProfileOpen(true)}
          >
            {username.slice(0, 1).toUpperCase()}
          </button>
        </div>
      ) : null}
      {username && profileOpen ? (
        <ProfileDrawer open username={username} onClose={() => setProfileOpen(false)} />
      ) : null}
      {role === "superadmin" && usersOpen ? <UserManager onClose={closeUsers} /> : null}
      <span className="topbar-break" aria-hidden />
    </header>
  );
}
