"use client";

import React, { useEffect, useLayoutEffect } from "react";
import { useMarketData } from "@/hooks/useMarketData";
import { useAlerts } from "@/hooks/useAlerts";
import { useChartOrderExecution } from "@/hooks/useChartOrderExecution";
import { useSmcStrategy } from "@/hooks/useSmcStrategy";
import { useChartOrderDb } from "@/hooks/useChartOrderDb";
import { useUserPreferencesDb } from "@/hooks/useUserPreferencesDb";
import { useOrderEvents } from "@/hooks/useOrderEvents";
import { useOrderPanelPlacement } from "@/hooks/useOrderPanelPlacement";
import { useAlertStore } from "@/lib/store/alertStore";
import type { UserRole } from "@/lib/db/usersDb";
import { useStrategyStore } from "@/lib/store/strategyStore";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";
import { refreshExchangeAccounts } from "@/lib/store/exchangeAccountStore";
import OrderDock from "@/components/orders/OrderDock";
import AccountDrawer from "@/components/AccountDrawer";
import AlertToasts from "@/components/AlertToasts";
import ReplayBar from "@/components/ReplayBar";
import { MarketSessionProvider, useMarketSession, useSessionStore } from "@/lib/session/SessionContext";
import { applyDefaultExchange } from "@/lib/config/defaultExchange";
import { venuesForSelection, venueSupports } from "@/lib/adapters/capabilities";
import { FOREX_SYMBOLS } from "@/lib/config/venues";
import { isStockSymbol } from "@/lib/config/stocks";
import type { Venue } from "@/lib/types/market";
import { hydrateUIPreferences, useUIStore } from "@/lib/store/uiStore";
import { useLayoutStore } from "@/lib/store/layoutStore";
import GridWorkspace from "@/components/GridWorkspace";
import SurfacesView from "@/components/SurfacesView";
import { applyTheme } from "@/lib/theme";
import TopBar from "@/components/TopBar";
import WatchlistPanel from "@/components/WatchlistPanel";
import TerminalLockHost from "@/components/TerminalLockHost";
import type { TerminalLockSnapshot } from "@/lib/store/terminalLockStore";
import MarketStatsBar from "@/components/MarketStatsBar";
import FootprintChart from "@/components/FootprintChart";
import OrderBookPanel from "@/components/OrderBook";
import OBIPanel from "@/components/OBIPanel";
import TimeAndSales from "@/components/TimeAndSales";
import DepthOfMarket from "@/components/DepthOfMarket";
import CVDPanel from "@/components/CVDPanel";
import VolumeZScorePanel from "@/components/VolumeZScorePanel";
import VolatilityPanel from "@/components/VolatilityPanel";
import LiquidationsPanel from "@/components/LiquidationsPanel";
import OpenInterestPanel from "@/components/OpenInterestPanel";
import VenuesPanel from "@/components/VenuesPanel";
import GlobalTooltip from "@/components/GlobalTooltip";
import HoverHint from "@/components/HoverHint";
import StatusBar from "@/components/StatusBar";
import PositionsPanel from "@/components/PositionsPanel";
import BugReportDialog from "@/components/BugReportDialog";
import { Icon } from "@/components/ui/Icons";
import type { PanelVisibility } from "@/lib/types/market";

// ─── Terminal shell ──────────────────────────────────────────────
//  ┌ top bar ─────────────────────────────────────────────┐
//  ├ KPI strip ───────────────────────────────────────────┤
//  │ footprint + session profile        │ order book       │
//  │                                    │ book imbalance   │
//  ├ studies: CVD · Vol Z · OI · Liq ·  ─┤ time & sales     │
//  │          RV · Depth                 │                  │
//  └ status bar ──────────────────────────────────────────┘

const STUDIES: { key: keyof PanelVisibility; label: string; Component: React.ComponentType; perpOnly?: boolean }[] = [
  { key: "cvd", label: "Cumulative delta", Component: CVDPanel },
  { key: "volumeZ", label: "Volume z-score", Component: VolumeZScorePanel },
  { key: "openInterest", label: "Open interest", Component: OpenInterestPanel, perpOnly: true },
  { key: "liquidations", label: "Liquidations", Component: LiquidationsPanel, perpOnly: true },
  { key: "venues", label: "Venues", Component: VenuesPanel },
  { key: "volatility", label: "Volatility", Component: VolatilityPanel },
  { key: "depthOfMarket", label: "Depth", Component: DepthOfMarket },
];

export default function Terminal({
  username,
  role,
  initialLock = { hasPin: false, lockedAt: null },
}: {
  username?: string;
  role?: UserRole;
  initialLock?: TerminalLockSnapshot;
}) {
  return (
    <MarketSessionProvider>
      <SessionTerminal username={username} role={role} initialLock={initialLock} />
    </MarketSessionProvider>
  );
}

function SessionTerminal({ username, role, initialLock }: { username?: string; role?: UserRole; initialLock: TerminalLockSnapshot }) {
  useMarketData();
  useAlerts();
  useChartOrderDb();
  useUserPreferencesDb();
  useChartOrderExecution();
  useSmcStrategy();
  useOrderEvents();

  useEffect(() => {
    void refreshExchangeAccounts().catch(() => undefined);
  }, []);

  const panels = useUIStore((s) => s.panels);
  const theme = useUIStore((s) => s.theme);
  const studiesCollapsed = useUIStore((s) => s.studiesCollapsed);
  const setStudiesCollapsed = useUIStore((s) => s.setStudiesCollapsed);
  const positionsAboveStudies = useUIStore((s) => s.positionsAboveStudies);
  const setPositionsAboveStudies = useUIStore((s) => s.setPositionsAboveStudies);
  const [sidebarWidth, setSidebarWidth] = React.useState(320);
  const [watchlistWidth, setWatchlistWidth] = React.useState(280);
  const [dockHeight, setDockHeight] = React.useState(236);
  const [blotterHeight, setBlotterHeight] = React.useState(228);
  const [blotterCollapsed, setBlotterCollapsed] = React.useState(false);
  const [obiHeight, setObiHeight] = React.useState(160);
  const [bookShare, setBookShare] = React.useState(0.56);
  const sidebarRef = React.useRef<HTMLElement>(null);
  const workspaceMainRef = React.useRef<HTMLDivElement>(null);

  const session = useMarketSession();
  const sessionRestoredRef = React.useRef(false);
  useLayoutEffect(() => {
    // Restore saved indicators, absorption settings, and the rest of the UI prefs before the browser paints.
    hydrateUIPreferences();
    let cancelled = false;
    void Promise.all([
      useAlertStore.persist.rehydrate(),
      useStrategyStore.persist.rehydrate(),
      useLayoutStore.persist.rehydrate(),
    ]).then(() => {
      if (cancelled) return;
      const { defaultVenue, defaultMarketType, lastSymbol } = useUIStore.getState();
      applyDefaultExchange(session.store, { venue: defaultVenue, marketType: defaultMarketType });
      if (lastSymbol) {
        const st = session.store.getState();
        const fits =
          st.marketType === "forex"
            ? (FOREX_SYMBOLS as readonly string[]).includes(lastSymbol)
            : isStockSymbol(lastSymbol)
              ? st.marketType === "perpetual" &&
                (st.venue === "all-perps" || venueSupports(st.venue as Venue, lastSymbol, "perpetual"))
              : !lastSymbol.includes("/") &&
                (st.venue === "all-perps" || st.venue === "all-spot"
                  ? venuesForSelection(st.venue, st.marketType, lastSymbol).length > 0
                  : venueSupports(st.venue as Venue, lastSymbol, st.marketType));
        if (fits && st.symbol !== lastSymbol) {
          st.setSymbol(lastSymbol);
          if (st.venue === "all-perps" || st.venue === "all-spot") {
            session.store.getState().setSelectedVenues(venuesForSelection(st.venue, st.marketType, lastSymbol));
          }
        }
      }
      sessionRestoredRef.current = true;
      useUIStore.getState().setActiveScript(session.store.getState().symbol, false);
    });
    return () => {
      cancelled = true;
    };
  }, [session]);

  const layoutMode = useLayoutStore((s) => s.mode);
  const view = useUIStore((s) => s.view);
  const { docked: orderPanelDocked } = useOrderPanelPlacement();
  const setOrderPanelOpen = useChartOrderStore((s) => s.setPanelOpen);

  useLayoutEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // Keep Order Flow, Imbalance, Absorption, and Chart settings scoped to the active symbol ("script").
  const symbol = useSessionStore((s) => s.symbol);
  useLayoutEffect(() => {
    if (!sessionRestoredRef.current) return;
    useUIStore.getState().setActiveScript(symbol, true);
  }, [symbol]);

  // The value-area % is a UI preference but the profile is computed in the session.
  const valueAreaPct = useUIStore((s) => s.indicators.valueAreaPct);
  const setValueAreaPct = useSessionStore((s) => s.setValueAreaPct);
  useEffect(() => setValueAreaPct(valueAreaPct), [valueAreaPct, setValueAreaPct]);

  // Absorption thresholds are UI preferences, applied to the live detector in the session.
  const absorptionSettings = useUIStore((s) => s.absorption);
  useEffect(() => {
    session.manager.setAbsorptionOptions?.(absorptionSettings);
  }, [session, absorptionSettings]);

  const marketType = useSessionStore((s) => s.marketType);
  // Liquidations and open interest exist only for perpetual markets.
  const studies = STUDIES.filter((study) => panels[study.key] && (!study.perpOnly || marketType === "perpetual"));
  const showSidebar = panels.orderBook || panels.obi || panels.timeSales;
  const classicStudies = layoutMode === "classic" && view !== "surfaces" && studies.length > 0;
  const equalizePanes = () => {
    setStudiesCollapsed(false);
    setBlotterCollapsed(false);
    const main = workspaceMainRef.current;
    const available = Math.max(360, (main?.clientHeight ?? 640) - 120 - 16);
    const each = clamp(Math.round(available / 2), 180, 560);
    setDockHeight(each);
    setBlotterHeight(each);
  };
  const blotter = (
    <PositionsPanel
      height={blotterHeight}
      onHeightChange={setBlotterHeight}
      collapsed={blotterCollapsed}
      onCollapsedChange={setBlotterCollapsed}
      onEqualize={classicStudies ? equalizePanes : undefined}
    />
  );
  const studiesDock = classicStudies ? (
    studiesCollapsed ? (
      <div className={`studies-dock is-collapsed ${positionsAboveStudies ? "is-below-blotter" : ""}`}>
        <button type="button" className="studies-bar" aria-expanded={false} onClick={() => setStudiesCollapsed(false)}>
          <strong>Studies</strong>
          <span className="studies-bar-list">{studies.map((study) => study.label).join("  ·  ")}</span>
          <span className="studies-bar-chevron" style={{ transform: "rotate(180deg)" }}><Icon.Chevron /></span>
        </button>
        <button
          type="button"
          className="studies-swap"
          aria-label="Equalize studies and positions"
          title="Equalize studies and positions"
          onClick={equalizePanes}
        >
          <Icon.Equal />
        </button>
        <button
          type="button"
          className="studies-swap"
          aria-label={positionsAboveStudies ? "Move studies above positions" : "Move studies below positions"}
          title={positionsAboveStudies ? "Move studies above positions" : "Move studies below positions"}
          onClick={() => setPositionsAboveStudies(!positionsAboveStudies)}
        >
          {positionsAboveStudies ? <Icon.ChevronUp /> : <Icon.Chevron />}
        </button>
      </div>
    ) : (
      <div className={`studies-dock ${positionsAboveStudies ? "is-below-blotter" : ""}`} style={{ height: dockHeight }}>
        <ResizeHandle
          direction="top"
          onResize={(d) => setDockHeight((h) => clamp(h - d, 180, 560))}
          onDoubleClick={equalizePanes}
        />
        <button type="button" className="studies-collapse" aria-expanded onClick={() => setStudiesCollapsed(true)}>
          <Icon.Chevron /> Hide studies
        </button>
        <button
          type="button"
          className="studies-swap is-equalize"
          aria-label="Equalize studies and positions"
          title="Equalize studies and positions"
          onClick={equalizePanes}
        >
          <Icon.Equal />
        </button>
        <button
          type="button"
          className="studies-swap"
          aria-label={positionsAboveStudies ? "Move studies above positions" : "Move studies below positions"}
          title={positionsAboveStudies ? "Move studies above positions" : "Move studies below positions"}
          onClick={() => setPositionsAboveStudies(!positionsAboveStudies)}
        >
          {positionsAboveStudies ? <Icon.ChevronUp /> : <Icon.Chevron />}
        </button>
        {studies.map(({ key, Component }) => (
          <div key={key} className="study-slot">
            <Component />
          </div>
        ))}
      </div>
    )
  ) : null;

  return (
    <div className="terminal">
      <GlobalTooltip />
      <HoverHint />
      <BugReportDialog />
      <TerminalLockHost initialLock={initialLock} />
      <TopBar username={username} role={role} />
      <ReplayBar />
      <MarketStatsBar />

      {view === "surfaces" ? (
        <SurfacesView />
      ) : (
      <div className="workspace">
        {panels.watchlist && (
          <aside className="watchlist-rail" style={{ width: watchlistWidth }}>
            <ResizeHandle direction="right" onResize={(d) => setWatchlistWidth((w) => clamp(w + d, 240, 420))} />
            <WatchlistPanel />
          </aside>
        )}
        {layoutMode === "grid" ? (
        <div className={`grid-shell ${positionsAboveStudies ? "is-positions-above" : ""}`}>
          <GridWorkspace />
          {blotter}
        </div>
        ) : (
        <>
        <div className={`workspace-main ${positionsAboveStudies ? "is-positions-above" : ""}`} ref={workspaceMainRef}>
          <div className="chart-area">
            <FootprintChart />
          </div>
          {studiesDock}
          {blotter}
        </div>

        {orderPanelDocked && (
          <OrderDock onClose={() => setOrderPanelOpen(false)} />
        )}

        {showSidebar && (
          <aside className="sidebar" style={{ width: sidebarWidth }} ref={sidebarRef}>
            <ResizeHandle direction="left" onResize={(d) => setSidebarWidth((w) => clamp(w - d, 260, 520))} />
            {panels.orderBook && (
              <div className="sidebar-slot" style={{ flex: panels.timeSales ? `${bookShare} 1 0` : "1 1 0" }}>
                <OrderBookPanel />
                {panels.timeSales && (
                  <ResizeHandle
                    direction="bottom"
                    onResize={(d) => {
                      const total = sidebarRef.current?.clientHeight ?? 800;
                      setBookShare((s) => clamp(s + d / total, 0.25, 0.8));
                    }}
                  />
                )}
              </div>
            )}
            {panels.obi && (
              <div className="sidebar-slot" style={{ flex: `0 0 ${obiHeight}px` }}>
                <OBIPanel />
                <ResizeHandle direction="bottom" onResize={(d) => setObiHeight((h) => clamp(h + d, 140, 340))} />
              </div>
            )}
            {panels.timeSales && (
              <div className="sidebar-slot" style={{ flex: panels.orderBook ? `${1 - bookShare} 1 0` : "1 1 0" }}>
                <TimeAndSales />
              </div>
            )}
          </aside>
        )}
        </>
        )}
      </div>
      )}

      <StatusBar />
      <AccountDrawer />
      <AlertToasts />
    </div>
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function ResizeHandle({
  direction,
  onResize,
  onDoubleClick,
}: {
  direction: "left" | "right" | "top" | "bottom";
  onResize: (delta: number) => void;
  onDoubleClick?: () => void;
}) {
  const start = React.useRef(0);
  const vertical = direction === "top" || direction === "bottom";
  return (
    <span
      className={`resize-handle resize-handle-${direction}`}
      role="separator"
      aria-orientation={vertical ? "horizontal" : "vertical"}
      title={onDoubleClick ? "Drag to resize · double-click to equalize" : undefined}
      onDoubleClick={onDoubleClick}
      onPointerDown={(event) => {
        event.preventDefault();
        start.current = vertical ? event.clientY : event.clientX;
        const move = (moveEvent: PointerEvent) => {
          const current = vertical ? moveEvent.clientY : moveEvent.clientX;
          const delta = current - start.current;
          if (delta !== 0) {
            onResize(delta);
            start.current = current;
          }
        };
        const stop = () => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", stop);
          document.body.classList.remove("is-resizing", "is-resizing-row");
        };
        document.body.classList.add("is-resizing");
        if (vertical) document.body.classList.add("is-resizing-row");
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", stop, { once: true });
      }}
    />
  );
}
