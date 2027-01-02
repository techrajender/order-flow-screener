"use client";

import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { useSessionStore } from "@/lib/session/SessionContext";
import {
  DEFAULT_CANDLE_POC_COLOR,
  formatBubbleAge,
  getActivePaneId,
  selectPaneAbsorption,
  selectPaneCandleStyle,
  selectPaneCandleVa,
  selectPaneImbalance,
  selectPaneIndicators,
  selectPaneSmc,
  selectPaneSrStyle,
  useUIStore,
  type FootprintMode,
  type FootprintView,
  type IndicatorSettings,
} from "@/lib/store/uiStore";
import { useCanvas, withAlpha, monoFont, type Palette } from "@/hooks/useCanvas";
import { formatCandleCountdown, formatCandleOpen, formatClock, formatCompact, formatPriceValue, formatSigned, priceDecimals, VENUE_LABEL } from "@/lib/format";
import { Icon } from "@/components/ui/Icons";
import { FitLabel, Button, Panel, Segmented } from "@/components/ui/Primitives";
import { showTooltip, hideTooltip } from "./GlobalTooltip";
import IndicatorsMenu from "./IndicatorsMenu";
import ChartSettingsMenu from "./ChartSettingsMenu";
import ChartContextMenu from "./ChartContextMenu";
import OrderDock from "./orders/OrderDock";
import SmcSettingsMenu from "./SmcSettingsMenu";
import { chartOrderLabel, effectiveEntryPrice, getContractSize, getOrderPriceStep, getOrderTypeLabel, getPipSize, isOpenPositionStatus, isPendingStatus } from "@/lib/engine/chartOrders";
import { drawChartOrderOverlays, hitTestOrderOverlay, hitTestOrderZoneEdge, orderHitIsHandle, orderZoneBoxFromPixels, orderZoneMaxRight, type OrderHit, type OrderOverlayTarget, type OrderZoneRect, type OrderZoneResize } from "@/lib/render/chartOrderOverlay";
import { advanceOrderLevelDrag, orderTargetsWithDragPreview, type OrderLevelDrag } from "@/lib/render/orderLevelDrag";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";
import { commitPlacedHandle } from "@/lib/exchange/liveOrders";
import SplitCandlestickPane from "./SplitCandlestickPane";
import ChartPaneBadge from "./ChartPaneBadge";
import { usePaneCandles } from "@/hooks/usePaneCandles";
import { useOrderPanelPlacement } from "@/hooks/useOrderPanelPlacement";
import {
  MAX_CHART_PANES,
  countLeaves,
  type ChartLayoutNode,
  type ChartLeafNode,
  type ChartPaneView,
  type SplitDirection,
} from "@/lib/engine/chartLayout";
import { computeSmcStructure } from "@/lib/engine/smc";
import { drawSmcStructure } from "@/lib/render/smcRenderer";
import { type ChartSplitMode } from "@/lib/store/uiStore";
import { ARRIVAL_SLACK_MS } from "@/lib/engine/derivatives";
import { candleRemainingMs } from "@/lib/engine/orderFlowEngine";
import { useMarketNow } from "@/hooks/useMarketNow";
import { imbalanceForLevel, resolveZoneDash, stackedRuns, stackedZones, type ImbalanceOptions } from "@/lib/engine/imbalance";
import { computeCandleValueArea, resolveCandleVaBorderColor, resolveCandleVaColor } from "@/lib/engine/candleValueArea";
import { anchorScrollToMaxPrice, clampPriceScroll, followPriceScroll, horizontalPanBounds, includePricesInBounds, normalizeWheelDelta, verticalPanPad } from "@/lib/engine/priceFollow";
import { DEPTH_CAPACITY } from "@/lib/engine/depthHistory";
import { LiquidityHeatmapRenderer } from "@/lib/render/liquidityHeatmap";
import { drawChartWatermark } from "@/lib/render/chartWatermark";
import {
  AXIS_DRAG_SCALE,
  AXIS_W,
  COL_W,
  DRAG_THRESHOLD,
  HEADER_H,
  RIGHT_PAD,
  ROW_H,
  STRIP_W,
  SmoothViewAnimator,
  ZOOM_STEP,
  candleIndexAt,
  clampText,
  clampTo,
  computePriceBounds,
  fitVisiblePriceView,
  drawCandlestick,
  drawChartGrid,
  drawCrosshair,
  drawLastPriceLine,
  drawOhlcStrip,
  drawPriceAxis,
  drawTimeAxisHeader,
  nearLiveEdge,
  scaledFont,
  textScale,
  wheelZoomFactor,
  type ChartDragState as DragState,
  type ChartLayout as Layout,
  type ChartView as View,
  type ChartZone as Zone,
  type PriceAxisTag,
} from "@/lib/render/priceChart";
import { drawVenueBadge, onVenueLogosReady, preloadVenueLogos, selectBadged } from "@/lib/render/venueBadges";
import type { MicroEvent } from "@/lib/engine/microstructure";
import { useMarketSession } from "@/lib/session/SessionContext";
import { usePriorSessions } from "@/hooks/usePriorSessions";
import { TIMEFRAME_OPTIONS, type BigTrade, type FootprintCandle, type NormalizedLiquidation, type VolumeProfile } from "@/lib/types/market";
import { displaySymbol } from "@/lib/config/stocks";

type BadgeHit = { x: number; y: number; r: number };
type Bubble =
  | { x: number; y: number; r: number; badge?: BadgeHit; kind: "liquidation"; liq: NormalizedLiquidation }
  | { x: number; y: number; r: number; badge?: BadgeHit; kind: "trade"; trade: BigTrade };
const MAX_BUBBLES = 400;
const ICE = "#7dd3fc";

interface MicroHit {
  x: number;
  y: number;
  w: number;
  h: number;
  event: MicroEvent;
}

const shortDay = (day: number) => {
  const d = new Date(day);
  return `${(d.getUTCMonth() + 1).toString().padStart(2, "0")}/${d.getUTCDate().toString().padStart(2, "0")}`;
};

// ─── Footprint Chart ─────────────────────────────────────────────
// Price × time × executed volume. Each column is one candle; each row is
// one tick-sized price level on a contiguous ladder shared with the
// attached session volume profile on the left.

const SUMMARY_ROWS = ["Volume", "Delta", "CVD", "Trades"] as const;
const SUMMARY_ROW_H = 15;

function summaryLabels(ind: IndicatorSettings): string[] {
  const rows: string[] = [];
  if (ind.summaryRows) rows.push(...SUMMARY_ROWS);
  if (ind.deltaChange) rows.push("Δ Delta");
  return rows;
}

function candleDeltaChange(candle: FootprintCandle, prev: FootprintCandle | undefined): number {
  return candle.delta - (prev?.delta ?? 0);
}

function levelDeltaChange(level: { price: number; delta: number }, prev: FootprintCandle | undefined): number {
  return level.delta - (prev?.levels.get(level.price)?.delta ?? 0);
}
const VIEWS: { value: FootprintView; label: React.ReactNode; title: string }[] = [
  { value: "cluster", label: <FitLabel icon={<Icon.Cluster />}>Cluster</FitLabel>, title: "Equal-width footprint cells" },
  { value: "profile", label: <FitLabel icon={<Icon.Profile />}>Profile</FitLabel>, title: "Volume-profile width footprint cells" },
  { value: "candle", label: <FitLabel icon={<Icon.Candles />}>Candles</FitLabel>, title: "Candlestick chart only (no footprint ladder)" },
];

const SPLIT_OPTIONS: { value: ChartSplitMode; label: React.ReactNode; title: string }[] = [
  { value: "off", label: <FitLabel icon={<Icon.Single />}>Single</FitLabel>, title: "Single chart view" },
  { value: "side", label: <FitLabel icon={<Icon.SplitSide />}>Split</FitLabel>, title: "Footprint + Candlestick side by side" },
  { value: "stack", label: <FitLabel icon={<Icon.SplitStack />}>Stack</FitLabel>, title: "Footprint + Candlestick stacked" },
];

const MODES: { value: FootprintMode; label: React.ReactNode; title: string }[] = [
  { value: "bidask", label: <FitLabel icon={<Icon.BidAsk />}>Bid × Ask</FitLabel>, title: "Sell volume (hit bid) × buy volume (lifted ask)" },
  { value: "delta", label: <FitLabel icon={<Icon.DeltaValue />}>Delta</FitLabel>, title: "Buy minus sell volume per level" },
  { value: "deltachange", label: <FitLabel icon={<Icon.DeltaChange />}>Δ Delta</FitLabel>, title: "Change in delta versus the previous candle, per level" },
  { value: "volume", label: <FitLabel icon={<Icon.Volume />}>Volume</FitLabel>, title: "Total volume per level" },
];

/** Cell numbers follow candle size so zoom in and zoom out stay readable. */
function cellFontSize(rowH: number, colW: number, mode: FootprintMode, ind: IndicatorSettings): number {
  if (!ind.scaleTextWithZoom) return 11;
  const scale = textScale(ind.textSize);
  const byRow = rowH * 0.58 * scale;
  const byCol = (mode === "bidask" ? colW * 0.1 : colW * 0.16) * scale;
  return clampText(Math.min(byRow, byCol), ind);
}

function cellTextVisible(rowH: number, colW: number, fontSize: number, mode: FootprintMode): boolean {
  if (rowH < fontSize + 2) return false;
  return colW >= (mode === "bidask" ? Math.max(36, fontSize * 5) : Math.max(24, fontSize * 3.2));
}

/** Candle footer fonts follow column zoom and honor textSize / min / max limits. */
function candleFooterFonts(colW: number, ind: IndicatorSettings): { labelFont: number; valueFont: number } {
  if (!ind.scaleTextWithZoom) return { labelFont: 8.5, valueFont: 10 };
  const scale = textScale(ind.textSize);
  const valueFont = clampText(colW * 0.095 * scale, ind);
  const labelFont = Math.min(clampText(colW * 0.078 * scale, ind), Math.max(ind.textMinSize, valueFont * 0.85));
  return { labelFont, valueFont };
}

/**
 * Traded-volume heat as a single-ink ramp: the theme's text colour at an
 * opacity that rises with volume. Thin levels all but vanish, heavy ones read
 * as frosted bands; an ease-in curve keeps the middle of the range quiet.
 */
function volumeHeat(ink: string, t: number): string {
  const x = Math.max(0, Math.min(1, t));
  return withAlpha(ink, 0.015 + 0.17 * x * x);
}

function containsLeaf(node: ChartLayoutNode, leafId: string): boolean {
  if (node.type === "leaf") return node.id === leafId;
  return containsLeaf(node.first, leafId) || containsLeaf(node.second, leafId);
}

interface PaneActions {
  resetView: () => void;
  resetChart: () => void;
  reloadChartData: () => void;
}

interface SplitTreeNodeProps {
  node: ChartLayoutNode;
  paneCount: number;
  expandedPaneId: string | null;
  activePaneId: string | null;
  onFocusPane: (leafId: string) => void;
  onToggleExpand: (leafId: string) => void;
  onSplit: (leafId: string, direction: SplitDirection) => void;
  onClose: (leafId: string) => void;
  onUpdate: (leafId: string, patch: Partial<Pick<ChartLeafNode, "view" | "timeframe">>) => void;
  onResize: (splitId: string, ratio: number) => void;
  onContextMenu: (e: React.MouseEvent<HTMLDivElement>) => void;
  primaryLeafId: string;
  onRegisterPrimaryActions: (actions: PaneActions) => void;
}

function SplitTreeNode({
  node,
  paneCount,
  expandedPaneId,
  activePaneId,
  onFocusPane,
  onToggleExpand,
  onSplit,
  onClose,
  onUpdate,
  onResize,
  onContextMenu,
  primaryLeafId,
  onRegisterPrimaryActions,
}: SplitTreeNodeProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef(false);

  if (node.type === "leaf") {
    const canSplit = paneCount < MAX_CHART_PANES;
    const canClose = paneCount > 1;
    const isExpanded = expandedPaneId === node.id;
    const isFocused = paneCount > 1 && activePaneId === node.id;
    if (node.view === "candle" && paneCount > 1) {
      return (
        <SplitCandlestickPane
          leaf={node}
          canSplit={canSplit}
          canClose={canClose}
          expanded={isExpanded}
          focused={isFocused}
          onFocus={() => onFocusPane(node.id)}
          onToggleExpand={() => onToggleExpand(node.id)}
          onSplit={(dir) => onSplit(node.id, dir)}
          onClose={() => onClose(node.id)}
          onUpdate={(patch) => onUpdate(node.id, patch)}
        />
      );
    }
    return (
      <FootprintLeafPane
        leaf={node}
        paneCount={paneCount}
        canSplit={canSplit}
        canClose={canClose}
        expanded={isExpanded}
        focused={isFocused}
        onFocus={() => onFocusPane(node.id)}
        onToggleExpand={() => onToggleExpand(node.id)}
        onSplit={(dir) => onSplit(node.id, dir)}
        onClose={() => onClose(node.id)}
        onUpdate={(patch) => onUpdate(node.id, patch)}
        onContextMenu={onContextMenu}
        isPrimary={node.id === primaryLeafId}
        onRegisterActions={node.id === primaryLeafId ? onRegisterPrimaryActions : undefined}
      />
    );
  }

  const firstHasExpanded = expandedPaneId ? containsLeaf(node.first, expandedPaneId) : false;
  const secondHasExpanded = expandedPaneId ? containsLeaf(node.second, expandedPaneId) : false;
  const firstStyle = expandedPaneId
    ? firstHasExpanded
      ? { flex: "1 1 0" }
      : { display: "none" }
    : { flex: `${node.ratio} 1 0` };
  const secondStyle = expandedPaneId
    ? secondHasExpanded
      ? { flex: "1 1 0" }
      : { display: "none" }
    : { flex: `${1 - node.ratio} 1 0` };

  return (
    <div ref={containerRef} className={`chart-split-container is-${node.direction}`}>
      <div className="split-pane-wrap" style={firstStyle}>
        <SplitTreeNode
          node={node.first}
          paneCount={paneCount}
          expandedPaneId={expandedPaneId}
          activePaneId={activePaneId}
          onFocusPane={onFocusPane}
          onToggleExpand={onToggleExpand}
          onSplit={onSplit}
          onClose={onClose}
          onUpdate={onUpdate}
          onResize={onResize}
          onContextMenu={onContextMenu}
          primaryLeafId={primaryLeafId}
          onRegisterPrimaryActions={onRegisterPrimaryActions}
        />
      </div>
      {!expandedPaneId && (
        <div
          role="separator"
          aria-orientation={node.direction === "side" ? "vertical" : "horizontal"}
          aria-label="Resize split chart panes"
          title="Drag to resize · Double-click to reset 50/50"
          className={`split-resizer is-${node.direction}`}
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            dragRef.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!dragRef.current || !containerRef.current) return;
            const rect = containerRef.current.getBoundingClientRect();
            const pos = node.direction === "side"
              ? (e.clientX - rect.left) / Math.max(1, rect.width)
              : (e.clientY - rect.top) / Math.max(1, rect.height);
            onResize(node.id, pos);
          }}
          onPointerUp={(e) => {
            dragRef.current = false;
            if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
          }}
          onPointerCancel={() => {
            dragRef.current = false;
          }}
          onDoubleClick={() => onResize(node.id, 0.5)}
        />
      )}
      <div className="split-pane-wrap" style={secondStyle}>
        <SplitTreeNode
          node={node.second}
          paneCount={paneCount}
          expandedPaneId={expandedPaneId}
          activePaneId={activePaneId}
          onFocusPane={onFocusPane}
          onToggleExpand={onToggleExpand}
          onSplit={onSplit}
          onClose={onClose}
          onUpdate={onUpdate}
          onResize={onResize}
          onContextMenu={onContextMenu}
          primaryLeafId={primaryLeafId}
          onRegisterPrimaryActions={onRegisterPrimaryActions}
        />
      </div>
    </div>
  );
}

export default function FootprintChart() {
  const symbol = useSessionStore((s) => s.symbol);
  const ticker = useSessionStore((s) => s.ticker);
  const candles = useSessionStore((s) => s.candles);
  const currentCandle = useSessionStore((s) => s.currentCandle);
  const timeframe = useSessionStore((s) => s.timeframe);
  const setTimeframe = useSessionStore((s) => s.setTimeframe);
  const replaying = useSessionStore((s) => s.replay !== null);
  const venue = useSessionStore((s) => s.venue);
  const marketType = useSessionStore((s) => s.marketType);
  const selectedVenues = useSessionStore((s) => s.selectedVenues);
  const tickSize = useSessionStore((s) => s.tickSize);
  const imbalanceThreshold = useSessionStore((s) => s.imbalanceThreshold);
  const historyStatus = useSessionStore((s) => s.historyStatus);
  const isRefreshing = useSessionStore((s) => s.isRefreshing);
  const marketSession = useMarketSession();
  const prior = usePriorSessions();
  const now = useMarketNow(250);
  const countdown = now > 0 ? formatCandleCountdown(candleRemainingMs(now, timeframe)) : "--:--";
  const showProfile = useUIStore((s) => s.panels.volumeProfile);
  const showHeatmap = useUIStore((s) => s.heatmap.tradedVolume);
  const showLiquidity = useUIStore((s) => s.heatmap.restingLiquidity);
  const setPanelVisible = useUIStore((s) => s.setPanelVisible);
  const setHeatmapVisible = useUIStore((s) => s.setHeatmapVisible);
  const maximized = useUIStore((s) => s.maximizedPanel === "Footprint");
  const activePaneId = useUIStore((s) => getActivePaneId(s));
  const setActivePaneId = useUIStore((s) => s.setActivePaneId);
  const ind = useUIStore((s) => selectPaneIndicators(s, activePaneId));
  const absorption = useUIStore((s) => selectPaneAbsorption(s, activePaneId));
  const imbOpt = useUIStore((s) => selectPaneImbalance(s, activePaneId));
  const srStyle = useUIStore((s) => selectPaneSrStyle(s, activePaneId));
  const candleVa = useUIStore((s) => selectPaneCandleVa(s, activePaneId));
  const candleStyle = useUIStore((s) => selectPaneCandleStyle(s, activePaneId));
  const smcSettings = useUIStore((s) => selectPaneSmc(s, activePaneId));
  const mode = useUIStore((s) => s.footprintMode);
  const setMode = useUIStore((s) => s.setFootprintMode);
  const cellView = useUIStore((s) => s.footprintView);
  const setCellView = useUIStore((s) => s.setFootprintView);
  const splitView = useUIStore((s) => s.splitView);
  const setSplitView = useUIStore((s) => s.setSplitView);
  const chartLayout = useUIStore((s) => s.chartLayout);
  const splitChartPane = useUIStore((s) => s.splitChartPane);
  const closeChartPane = useUIStore((s) => s.closeChartPane);
  const updateChartPane = useUIStore((s) => s.updateChartPane);
  const setChartSplitRatio = useUIStore((s) => s.setChartSplitRatio);
  const orderPanelOpen = useChartOrderStore((s) => s.panelOpen);
  const setOrderPanelOpen = useChartOrderStore((s) => s.setPanelOpen);
  const toggleOrderPanel = useChartOrderStore((s) => s.togglePanel);

  const paneCount = useMemo(() => countLeaves(chartLayout), [chartLayout]);
  const { available: showOrderToggle, inline: showInlineOrderPanel } = useOrderPanelPlacement();
  const primaryLeafId = useMemo(() => {
    const first = (n: ChartLayoutNode): string => (n.type === "leaf" ? n.id : first(n.first));
    return first(chartLayout);
  }, [chartLayout]);
  const [expandedPaneId, setExpandedPaneId] = React.useState<string | null>(null);
  const activeExpandedPaneId = paneCount > 1 && expandedPaneId && containsLeaf(chartLayout, expandedPaneId) ? expandedPaneId : null;
  useEffect(() => {
    if (!activeExpandedPaneId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpandedPaneId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeExpandedPaneId]);

  const [contextMenu, setContextMenu] = React.useState<{ x: number; y: number } | null>(null);
  const closeContextMenu = useCallback(() => setContextMenu(null), []);
  const primaryActionsRef = useRef<PaneActions | null>(null);
  const handleRegisterPrimaryActions = useCallback((actions: PaneActions) => {
    primaryActionsRef.current = actions;
  }, []);

  const allCandles = useMemo(
    () => (currentCandle ? [...candles, currentCandle] : candles),
    [candles, currentCandle]
  );

  // Legend SMC summary for single-pane Candles view.
  const smcBarSig = useMemo(() => {
    if (paneCount > 1 || cellView !== "candle" || !smcSettings.enabled || allCandles.length < 6) return "";
    const n = allCandles.length;
    const refIdx = smcSettings.closedBarsOnly && !smcSettings.showPredictionCandle ? n - 2 : n - 1;
    const first = allCandles[0];
    const ref = allCandles[refIdx];
    return `${n}|${first.openTime}|${ref.openTime}|${ref.high}|${ref.low}|${ref.close}|${ref.volume ?? 0}`;
  }, [allCandles, paneCount, cellView, smcSettings.enabled, smcSettings.closedBarsOnly, smcSettings.showPredictionCandle]);
  const smcResult = useMemo(
    () => (smcBarSig ? computeSmcStructure(allCandles, smcSettings) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [smcBarSig, smcSettings]
  );

  const reloadChartData = useCallback(() => {
    if (replaying) return;
    const manager = marketSession.manager;
    if (typeof manager.reloadChartData === "function") {
      manager.reloadChartData();
    } else {
      manager.disconnect();
      manager.subscribe(venue, symbol, marketType, timeframe, tickSize, imbalanceThreshold, selectedVenues);
      primaryActionsRef.current?.resetView();
    }
  }, [marketSession, replaying, venue, symbol, marketType, timeframe, tickSize, imbalanceThreshold, selectedVenues]);

  // Automatically refresh latest chart data silently in the background (and on tab focus).
  useEffect(() => {
    if (replaying) return;
    const refresh = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const manager = marketSession.manager;
      if (typeof manager.reloadChartData === "function") manager.reloadChartData();
    };
    const id = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [marketSession, replaying]);

  const handleContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest(".chart-controls, .canvas-overlay")) return;
    e.preventDefault();
    hideTooltip();
    setContextMenu({ x: e.clientX, y: e.clientY });
  }, []);

  const chartLoading = historyStatus === "loading" || isRefreshing;
  const refreshTitle = replaying ? "Exit the replay to reload chart data" : "Reload chart data";
  const tf = timeframe.toUpperCase();
  const venueLabel = marketType === "forex" ? "FX" : VENUE_LABEL[venue] ?? venue;
  const liveCandle = allCandles[allCandles.length - 1];
  const livePrice = ticker?.price ?? liveCandle?.close;
  const countdownTone = liveCandle && livePrice !== undefined
    ? (livePrice >= (liveCandle.open || livePrice) ? "is-up" : "is-down")
    : "";

  return (
    <Panel
      title="Footprint" icon={<Icon.Footprint />}
      subtitle={`${displaySymbol(symbol)} · ${tf} · ${venueLabel}${paneCount > 1 ? ` · ${paneCount} panes` : ""}`}
      className="footprint-panel"
      panelId="Footprint"
      singleRow
      actions={
        <>
          {maximized && (
            <>
              <Segmented
                size="xs"
                accent
                value={timeframe}
                onChange={setTimeframe}
                options={TIMEFRAME_OPTIONS.map((option) => ({
                  ...option,
                  disabled: replaying,
                  title: replaying ? "Exit the replay to change the interval" : `${option.label} candles`,
                }))}
                ariaLabel="Chart interval"
              />
              <span className="actions-divider" />
            </>
          )}
          <span className={`candle-countdown ${countdownTone}`} title="Time left in the current candle">{countdown}</span>
          {(paneCount > 1 || cellView !== "candle") && (
            <Segmented size="xs" value={mode} options={MODES} onChange={setMode} ariaLabel="Footprint cell mode" />
          )}
          {paneCount === 1 && (
            <Segmented size="xs" value={cellView} options={VIEWS} onChange={setCellView} ariaLabel="Chart view" />
          )}
          <Segmented size="xs" value={splitView} options={SPLIT_OPTIONS} onChange={setSplitView} ariaLabel="Chart split layout" />
          <span className="actions-divider" />
          {(paneCount > 1 || cellView !== "candle") && <IndicatorsMenu />}
          {(paneCount > 1 || cellView === "candle") && <SmcSettingsMenu />}
          {showOrderToggle && (
            <Button
              className={`chip ${orderPanelOpen ? "is-active" : ""}`}
              onClick={toggleOrderPanel}
              title="On-chart manual order planner (Candles view only · simulated)"
            >
              <FitLabel icon={<Icon.Order />}>Order</FitLabel>
            </Button>
          )}
          <ChartSettingsMenu />
          {(paneCount > 1 || cellView !== "candle") && (
            <>
              <Button
                className={`chip ${showProfile ? "is-active" : ""}`}
                onClick={() => setPanelVisible("volumeProfile", !showProfile)}
                title="Session volume profile attached to the price ladder"
              >
                <FitLabel icon={<Icon.SessionProfile />}>Session</FitLabel>
              </Button>
              <Button
                className={`chip ${showHeatmap ? "is-active" : ""}`}
                onClick={() => setHeatmapVisible("tradedVolume", !showHeatmap)}
                title="Traded-volume heatmap by price (executed volume, not resting liquidity)"
              >
                <FitLabel icon={<Icon.Heatmap />}>Heatmap</FitLabel>
              </Button>
              <Button
                className={`chip ${showLiquidity ? "is-active" : ""}`}
                onClick={() => setHeatmapVisible("restingLiquidity", !showLiquidity)}
                title="Resting-liquidity heatmap: order-book depth over time, summed across the selected venues"
              >
                <FitLabel icon={<Icon.Liquidity />}>Liquidity</FitLabel>
              </Button>
            </>
          )}
          <Button className="chip" onClick={() => primaryActionsRef.current?.resetView()} title="Follow the live candle and last price (double-click chart)">
            <FitLabel icon={<Icon.Live />}>Live</FitLabel>
          </Button>
          <Button
            className={`chip icon-only ${chartLoading ? "is-refreshing" : ""}`}
            onClick={reloadChartData}
            disabled={replaying}
            aria-label="Reload chart data"
            title={refreshTitle}
          >
            <Icon.Refresh />
          </Button>
        </>
      }
      footer={
        <div className="footprint-legend">
          {paneCount === 1 && cellView === "candle" ? (
            <>
              <span><i className="lg" style={{ background: candleStyle.upColor ?? "var(--buy)" }} /><i className="lg" style={{ background: candleStyle.downColor ?? "var(--sell)" }} />Candlestick chart</span>
              {smcSettings.enabled && smcResult && (
                <span>
                  SMC · EXT:{smcResult.externalTrend}
                  {smcSettings.showInternal ? ` · INT:${smcResult.internalTrend}` : ""}
                  {` · BOS:${smcResult.breaks.filter((b) => b.kind === "BOS").length} CHoCH:${smcResult.breaks.filter((b) => b.kind === "CHoCH").length}`}
                  {smcSettings.showInternal ? ` iBRK:${smcResult.internalBreaks.length}` : ""}
                  {smcSettings.showLiquidityPools ? ` LIQ:${smcResult.liquidityPools.length}` : ""}
                  {smcSettings.showFvg ? ` FVG:${smcResult.fvgs.length}` : ""}
                  {smcSettings.showOrderBlocks ? ` OB:${smcResult.orderBlocks.length}` : ""}
                  {smcSettings.internalOrderBlocks ? ` iOB:${smcResult.internalOrderBlocks.length}` : ""}
                  {smcResult.predictionCandle && (
                    <>
                      {` · PROJ:${smcResult.predictionCandle.direction === "BULL" ? "BUY" : smcResult.predictionCandle.direction === "BEAR" ? "SELL" : "FLAT"} ${smcResult.predictionCandle.confidence}% (${smcResult.predictionCandle.scenario})`}
                      {smcResult.predictionCandle.reasons.length > 0 ? ` · ${smcResult.predictionCandle.reasons.slice(0, 2).join(" · ")}` : ""}
                    </>
                  )}
                  {smcResult.predictionStats && smcResult.predictionStats.total > 0 && (
                    ` · ACC:${smcResult.predictionStats.accuracyPct}% (${smcResult.predictionStats.hits}/${smcResult.predictionStats.total})`
                  )}
                </span>
              )}
            </>
          ) : (
            <>
              {ind.vwap && <span><i className="lg" style={{ background: ind.vwapColor ?? "var(--vwap)" }} />VWAP{ind.vwapBands ? " ±1σ ±2σ" : ""}</span>}
              {(ind.sessionPoc || ind.valueArea) && <span><i className="lg" style={{ background: ind.pocColor ?? "var(--poc)" }} />POC / VA {Math.round(ind.valueAreaPct * 100)}%</span>}
              {candleVa.enabled && (
                candleVa.colorMode === "custom"
                  ? <span><i className="lg" style={{ background: candleVa.color ?? ind.pocColor ?? "var(--poc)", opacity: Math.max(0.25, Math.min(1, candleVa.opacity + 0.35)) }} />Candle VA {candleVa.pct}%</span>
                  : <span><i className="lg lg-stack-buy" /><i className="lg lg-stack-sell" />Candle VA {candleVa.pct}% ({candleVa.colorMode})</span>
              )}
              {ind.stackedImbalances && !ind.supportResistance && <span><i className="lg lg-stack-buy" style={imbOpt.buyColor ? { background: imbOpt.buyColor } : undefined} /><i className="lg lg-stack-sell" style={imbOpt.sellColor ? { background: imbOpt.sellColor } : undefined} />Stacked ≥{ind.stackedLevels} @ {ind.imbalanceRatio}×{imbOpt.mode === "diagonal" ? " diag" : ""}{imbOpt.minVolume > 0 ? ` min ${imbOpt.minVolume}` : ""}</span>}
              {ind.supportResistance && <span><i className="lg lg-stack-buy" style={(srStyle.supportColor ?? imbOpt.buyColor) ? { background: srStyle.supportColor ?? imbOpt.buyColor ?? undefined } : undefined} /><i className="lg lg-stack-sell" style={(srStyle.resistanceColor ?? imbOpt.sellColor) ? { background: srStyle.resistanceColor ?? imbOpt.sellColor ?? undefined } : undefined} />S/R ≥{ind.stackedLevels} @ {ind.imbalanceRatio}×{imbOpt.mode === "diagonal" ? " diag" : ""}{imbOpt.minVolume > 0 ? ` min ${imbOpt.minVolume}` : ""}</span>}
              {showLiquidity && <span><i className="lg lg-depth" />Resting liquidity</span>}
              {(ind.absorption || ind.icebergs) && (
                <span>
                  {ind.absorption && <><i className="lg lg-abs" />Absorption {Math.round(absorption.windowMs / 1000)}s ≥{absorption.minRatio}×{ind.absorptionMaxAgeSec > 0 ? ` · ${formatBubbleAge(ind.absorptionMaxAgeSec)}` : ""} </>}
                  {ind.icebergs && <><i className="lg lg-ice" />Iceberg{ind.icebergMaxAgeSec > 0 ? ` · ${formatBubbleAge(ind.icebergMaxAgeSec)}` : ""}</>}
                </span>
              )}
              {(ind.priorDay && prior.previous) || (ind.nakedPocs && prior.naked.length) ? <span><i className="lg lg-prior" />Prior day · naked POC</span> : null}
              {ind.bigTrades && (
                <span><i className="lg" style={{ background: "var(--buy)" }} /><i className="lg" style={{ background: "var(--sell)" }} />Big prints ≥{ind.bigTradeRatio}×{ind.bigTradeMaxAgeSec > 0 ? ` · ${formatBubbleAge(ind.bigTradeMaxAgeSec)}` : ""}</span>
              )}
              {ind.liquidations && marketType === "perpetual" && (
                <span>
                  <i className="lg lg-liq" style={{ background: "var(--sell)" }} />
                  <i className="lg lg-liq" style={{ background: "var(--buy)" }} />
                  Liquidations long / short
                  {(ind.longLiquidationMaxAgeSec > 0 || ind.shortLiquidationMaxAgeSec > 0) &&
                    (ind.longLiquidationMaxAgeSec === ind.shortLiquidationMaxAgeSec
                      ? ` · ${formatBubbleAge(ind.longLiquidationMaxAgeSec)}`
                      : ` · L:${formatBubbleAge(ind.longLiquidationMaxAgeSec)} S:${formatBubbleAge(ind.shortLiquidationMaxAgeSec)}`)}
                </span>
              )}
            </>
          )}
        </div>
      }
    >
      <div style={{ display: "flex", flex: 1, minWidth: 0, minHeight: 0, width: "100%", height: "100%" }}>
        <div style={{ display: "flex", flex: 1, minWidth: 0, minHeight: 0 }}>
          <SplitTreeNode
            node={chartLayout}
            paneCount={paneCount}
            expandedPaneId={activeExpandedPaneId}
            activePaneId={activePaneId}
            onFocusPane={setActivePaneId}
            onToggleExpand={(id) => setExpandedPaneId((prev) => (prev === id ? null : id))}
            onSplit={splitChartPane}
            onClose={closeChartPane}
            onUpdate={updateChartPane}
            onResize={setChartSplitRatio}
            onContextMenu={handleContextMenu}
            primaryLeafId={primaryLeafId}
            onRegisterPrimaryActions={handleRegisterPrimaryActions}
          />
        </div>
        {showInlineOrderPanel && (
          <OrderDock inline onClose={() => setOrderPanelOpen(false)} />
        )}
      </div>
      <ChartContextMenu
        position={contextMenu}
        replaying={replaying}
        onClose={closeContextMenu}
        onResetView={() => primaryActionsRef.current?.resetView()}
        onResetChart={() => primaryActionsRef.current?.resetChart()}
        onReloadData={reloadChartData}
      />
    </Panel>
  );
}

function FootprintLeafPane({
  leaf,
  paneCount,
  canSplit,
  canClose,
  expanded,
  focused,
  onFocus,
  onToggleExpand,
  onSplit,
  onClose,
  onUpdate,
  onContextMenu,
  isPrimary,
  onRegisterActions,
}: {
  leaf: ChartLeafNode;
  paneCount: number;
  canSplit: boolean;
  canClose: boolean;
  expanded: boolean;
  focused: boolean;
  onFocus: () => void;
  onToggleExpand: () => void;
  onSplit: (direction: SplitDirection) => void;
  onClose: () => void;
  onUpdate: (patch: Partial<Pick<ChartLeafNode, "view" | "timeframe">>) => void;
  onContextMenu: (e: React.MouseEvent<HTMLDivElement>) => void;
  isPrimary: boolean;
  onRegisterActions?: (actions: PaneActions) => void;
}) {
  const tickSize = useSessionStore((s) => s.tickSize);
  const volumeProfile = useSessionStore((s) => s.volumeProfile);
  const session = useSessionStore((s) => s.session);
  const ticker = useSessionStore((s) => s.ticker);
  const symbol = useSessionStore((s) => s.symbol);
  const mainTimeframe = useSessionStore((s) => s.timeframe);
  const replaying = useSessionStore((s) => s.replay !== null);
  const venue = useSessionStore((s) => s.venue);
  const marketType = useSessionStore((s) => s.marketType);
  const liquidations = useSessionStore((s) => s.liquidations);
  const bigTrades = useSessionStore((s) => s.bigTrades);
  const selectedVenues = useSessionStore((s) => s.selectedVenues);
  const imbalanceThreshold = useSessionStore((s) => s.imbalanceThreshold);
  const historyStatus = useSessionStore((s) => s.historyStatus);
  const isRefreshing = useSessionStore((s) => s.isRefreshing);
  const microEvents = useSessionStore((s) => s.microEvents);
  const depthVersion = useSessionStore((s) => s.depthVersion);
  const marketSession = useMarketSession();
  const prior = usePriorSessions();
  const { allCandles, effectiveTf: timeframe, ownLoading, isDetached, now } = usePaneCandles(leaf.timeframe);
  const countdown = now > 0 ? formatCandleCountdown(candleRemainingMs(now, timeframe)) : "--:--";
  const showLiquidity = useUIStore((s) => s.heatmap.restingLiquidity);
  const [liquidity] = React.useState(() => new LiquidityHeatmapRenderer(DEPTH_CAPACITY));
  const microRef = useRef<MicroHit[]>([]);
  const ind = useUIStore((s) => selectPaneIndicators(s, leaf.id));
  const bubbleNow =
    (ind.bigTrades && ind.bigTradeMaxAgeSec > 0) ||
    (ind.liquidations && (ind.longLiquidationMaxAgeSec > 0 || ind.shortLiquidationMaxAgeSec > 0)) ||
    (ind.absorption && ind.absorptionMaxAgeSec > 0) ||
    (ind.icebergs && ind.icebergMaxAgeSec > 0)
      ? now
      : 0;
  const imbOpt = useUIStore((s) => selectPaneImbalance(s, leaf.id));
  const srStyle = useUIStore((s) => selectPaneSrStyle(s, leaf.id));
  const candleVa = useUIStore((s) => selectPaneCandleVa(s, leaf.id));
  const candleStyle = useUIStore((s) => selectPaneCandleStyle(s, leaf.id));
  const smcSettings = useUIStore((s) => selectPaneSmc(s, leaf.id));
  const splitView = paneCount > 1 ? "side" : "off";
  const splitSyncCrosshair = useUIStore((s) => s.splitSyncCrosshair);
  const crosshairTime = useSessionStore((s) => s.crosshairTime);
  const crosshairPrice = useSessionStore((s) => s.crosshairPrice);
  const setCrosshair = useSessionStore((s) => s.setCrosshair);
  const mode = useUIStore((s) => s.footprintMode);
  const cellView = leaf.view;
  const showProfile = useUIStore((s) => s.panels.volumeProfile);
  const showHeatmap = useUIStore((s) => s.heatmap.tradedVolume);
  const chartWatermark = useUIStore((s) => s.chartWatermark);
  const historyCandles = useUIStore((s) => s.historyCandles);
  const orderBook = useSessionStore((s) => s.orderBook);
  const aggregatedBook = useSessionStore((s) => s.aggregatedBook);
  const chartOrders = useChartOrderStore((s) => s.orders);
  const orderDraft = useChartOrderStore((s) => s.drafts[symbol]);
  const draftPreview = useChartOrderStore((s) => s.hiddenDrafts[symbol] === false);
  const orderPanelOpen = useChartOrderStore((s) => s.panelOpen);
  const pillDisplay = useChartOrderStore((s) => s.pillDisplay);
  const showZoneFill = useChartOrderStore((s) => s.showZoneFill);
  const zoneBox = useChartOrderStore((s) => s.zoneBox);
  const selectedOrderId = useChartOrderStore((s) => s.selectedOrderId);
  const orderHitsRef = useRef<OrderHit[]>([]);
  const orderZoneRef = useRef<OrderZoneRect | null>(null);
  const orderDragRef = useRef<OrderLevelDrag | null>(null);
  const orderDragScrollRaf = useRef(0);
  const zoneResizeRef = useRef<OrderZoneResize | null>(null);
  const isCandleLeaf = splitView === "off" && cellView === "candle";
  const orderPipSize = getPipSize(symbol, marketType, tickSize);
  const orderContractSize = getContractSize(symbol, marketType);
  const orderPriceStep = getOrderPriceStep(symbol, marketType, tickSize);

  const orderTargets = useMemo<OrderOverlayTarget[]>(() => {
    if (!isCandleLeaf) return [];
    const bids = aggregatedBook?.bids.length ? aggregatedBook.bids : orderBook?.bids ?? [];
    const asks = aggregatedBook?.asks.length ? aggregatedBook.asks : orderBook?.asks ?? [];
    const bid = bids[0]?.price ?? 0;
    const ask = asks[0]?.price ?? 0;
    const last = ticker?.price ?? allCandles[allCandles.length - 1]?.close ?? 0;
    const out: OrderOverlayTarget[] = [];
    for (const ord of chartOrders) {
      if (ord.symbol !== symbol) continue;
      if (!isPendingStatus(ord.status) && !isOpenPositionStatus(ord.status)) continue;
      // Exit quote for live floating PnL: bid for a long position, ask for a short position.
      const exitPrice = ord.side === "buy" ? (bid > 0 ? bid : last) : (ask > 0 ? ask : last);
      out.push({
        orderId: ord.id,
        isDraft: false,
        side: ord.side,
        label: chartOrderLabel(ord),
        qty: ord.qty,
        entryPrice: ord.entryPrice,
        tpPrice: ord.tpPrice,
        slPrice: ord.slPrice,
        pipSize: orderPipSize,
        contractSize: orderContractSize,
        pillDisplay,
        livePrice: isOpenPositionStatus(ord.status) && exitPrice > 0 ? exitPrice : undefined,
        focused: !selectedOrderId || selectedOrderId === ord.id,
      });
    }
    if (orderPanelOpen && orderDraft && draftPreview) {
      const entry = effectiveEntryPrice(orderDraft, bid, ask, last);
      if (entry > 0) {
        out.push({
          orderId: "draft",
          isDraft: true,
          side: orderDraft.side,
          label: getOrderTypeLabel(orderDraft.kind, orderDraft.side, entry, last || entry),
          qty: orderDraft.qty,
          entryPrice: entry,
          tpPrice: orderDraft.tpslEnabled ? orderDraft.tpPrice : null,
          slPrice: orderDraft.tpslEnabled ? orderDraft.slPrice : null,
          pipSize: orderPipSize,
          contractSize: orderContractSize,
          pillDisplay,
          focused: selectedOrderId === "draft" || !selectedOrderId,
          tpslEnabled: orderDraft.tpslEnabled,
        });
      }
    }
    return out;
  }, [isCandleLeaf, chartOrders, symbol, selectedOrderId, orderPanelOpen, orderDraft, draftPreview, aggregatedBook, orderBook, ticker?.price, allCandles, orderPipSize, orderContractSize, pillDisplay]);

  // SMC runs only on the Candlestick ("candle") chart view.
  const smcBarSig = useMemo(() => {
    if (cellView !== "candle" || !smcSettings.enabled || allCandles.length < 6) return "";
    const n = allCandles.length;
    const refIdx = smcSettings.closedBarsOnly && !smcSettings.showPredictionCandle ? n - 2 : n - 1;
    const first = allCandles[0];
    const ref = allCandles[refIdx];
    return `${n}|${first.openTime}|${ref.openTime}|${ref.high}|${ref.low}|${ref.close}|${ref.volume ?? 0}`;
  }, [allCandles, cellView, smcSettings.enabled, smcSettings.closedBarsOnly, smcSettings.showPredictionCandle]);

  const smcResult = useMemo(
    () => (smcBarSig ? computeSmcStructure(allCandles, smcSettings) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [smcBarSig, smcSettings]
  );

  const viewRef = useRef<View>({ scrollX: 0, scrollY: 0, rowH: ROW_H.initial, colW: COL_W.initial, followX: true, followY: true, maxScrollX: 0, ladderMax: Number.NaN });
  const animatorRef = useRef<SmoothViewAnimator | null>(null);
  const getAnimator = useCallback(() => {
    if (!animatorRef.current) animatorRef.current = new SmoothViewAnimator();
    return animatorRef.current;
  }, []);
  const panVelRef = useRef<{ x: number; y: number; t: number; vx: number; vy: number } | null>(null);
  const mouseRef = useRef<{ x: number; y: number } | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const zoneRef = useRef<Zone>("pan");
  const layoutRef = useRef<Layout | null>(null);
  const autoFitKeyRef = useRef("");
  const userInteractedRef = useRef(false);
  const autoFitHadHistRef = useRef(false);
  const bubblesRef = useRef<Bubble[]>([]);

  const decimals = priceDecimals(tickSize, ticker?.price);

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, W: number, H: number, p: Palette) => {
      const view = viewRef.current;
      ctx.fillStyle = p.bgPanel;
      ctx.fillRect(0, 0, W, H);
      layoutRef.current = null;
      bubblesRef.current = [];
      microRef.current = [];
      if (allCandles.length === 0) {
        view.ladderMax = Number.NaN;
        return;
      }

      // ── Price ladder bounds ──
      const tick = tickSize;
      const bounds = computePriceBounds(allCandles);
      if (!bounds) return;
      const drawnOrderTargets = orderTargetsWithDragPreview(orderTargets, orderDragRef.current);
      const orderPrices = drawnOrderTargets.flatMap((target) => [target.entryPrice, target.tpPrice, target.slPrice]);
      const { maxPrice, minPrice } = includePricesInBounds(bounds.maxPrice, bounds.minPrice, orderPrices, tick);
      const rows = Math.round((maxPrice - minPrice) / tick) + 1;

      const isCandleChart = splitView === "off" && cellView === "candle";
      const profileW = !isCandleChart && showProfile ? Math.round(Math.min(150, Math.max(78, W * 0.12))) : 0;
      const plotL = profileW;
      const plotR = W - AXIS_W;
      const plotT = HEADER_H;
      const summaryH = isCandleChart ? 0 : summaryLabels(ind).length * SUMMARY_ROW_H;
      const plotB = H - summaryH;
      const vwapColor = ind.vwapColor ?? p.vwap;
      const pocColor = ind.pocColor ?? p.poc;
      const plotW = plotR - plotL;
      const plotH = plotB - plotT;

      // Auto-fit a clean visible view when a symbol, timeframe, or chart mode first loads.
      // Only re-fit once history arrives if the user has NOT scrolled, panned, or zoomed yet.
      const baseFitKey = `${symbol}|${timeframe}|${isCandleChart ? "candle" : "fp"}`;
      const hasHist = allCandles.length >= 20;
      const scopeChanged = autoFitKeyRef.current !== baseFitKey;
      const histArrived = !scopeChanged && !autoFitHadHistRef.current && hasHist && !userInteractedRef.current;
      if ((scopeChanged || histArrived) && plotH > 40 && plotW > 40) {
        autoFitKeyRef.current = baseFitKey;
        autoFitHadHistRef.current = hasHist;
        if (scopeChanged) userInteractedRef.current = false;
        view.colW = isCandleChart ? 14 : COL_W.initial;
        view.followX = true;
        view.followY = true;
        view.scrollX = 0;
        const pad = isCandleChart
          ? Math.min(Math.round(plotW * 0.45), Math.max(RIGHT_PAD, Math.round(view.colW * 5)))
          : RIGHT_PAD;
        const approxStart = Math.max(0, Math.floor(allCandles.length - (plotW - pad) / view.colW));
        const fit = fitVisiblePriceView(allCandles, approxStart, maxPrice, tick, plotH);
        if (fit) {
          view.rowH = fit.rowH;
          view.scrollY = fit.scrollY;
          view.ladderMax = maxPrice;
        }
        animatorRef.current?.sync(view);
      }

      const { rowH, colW } = view;
      const totalH = rows * rowH;

      // Give active levels right-side breathing room: 5 candles in Candles view (up to 45% of plot),
      // and up to 5 candles in Footprint view (capped at 18% so wide footprint columns stay visible).
      const rightPad = isCandleChart
        ? Math.min(Math.round(plotW * 0.45), Math.max(RIGHT_PAD, Math.round(colW * 5)))
        : Math.min(Math.round(plotW * 0.18), Math.max(RIGHT_PAD, Math.round(colW * 5)));

      // ── Scroll state ──
      const { minScrollX, maxScrollX: panMaxScrollX, historyMaxScrollX } = horizontalPanBounds(allCandles.length, colW, plotW, rightPad);
      view.maxScrollX = historyMaxScrollX;
      if (view.followX) view.scrollX = 0;
      view.scrollX = Math.min(Math.max(minScrollX, view.scrollX), panMaxScrollX);
      const lastCandle = allCandles[allCandles.length - 1];
      const lastPrice = ticker?.price ?? lastCandle.close;
      const prevScrollY = view.scrollY;
      view.scrollY = anchorScrollToMaxPrice(view.scrollY, view.ladderMax, maxPrice, tick, rowH);
      if (view.scrollY !== prevScrollY) animatorRef.current?.shiftY(view.scrollY - prevScrollY);
      view.ladderMax = maxPrice;
      if (view.followY && !orderDragRef.current) {
        view.scrollY = followPriceScroll({
          scrollY: view.scrollY,
          maxPrice,
          tick,
          rowH,
          plotH,
          totalH,
          lastPrice,
          liveHigh: lastCandle.high,
          liveLow: lastCandle.low,
        });
      } else {
        view.scrollY = clampPriceScroll(view.scrollY, totalH, plotH, verticalPanPad(totalH, plotH, rowH));
      }

      // Columns are laid out from the live edge, so prepending older candles
      // leaves every existing column on the same pixel. Do not add scrollX.
      const colX = (index: number) => plotR - rightPad - (allCandles.length - index) * colW + view.scrollX;
      const priceY = (price: number) => plotT + ((maxPrice - price) / tick) * rowH - view.scrollY;
      const yPrice = (y: number) => maxPrice - Math.floor((y - plotT + view.scrollY) / rowH) * tick;
      layoutRef.current = { W, H, profileW, plotL, plotR, plotT, plotB, maxPrice, minPrice, tick, rows, rightPad, colX, priceY, yPrice };

      const viewFirstRow = Math.floor(view.scrollY / rowH);
      const viewLastRow = Math.ceil((view.scrollY + plotH) / rowH);

      ctx.save();
      ctx.beginPath();
      ctx.rect(plotL, plotT, plotW, plotH);
      ctx.clip();

      // ── Resting-liquidity heatmap (order-book depth over time) ──
      // depthVersion changes when the history gains a snapshot; it is what redraws this layer.
      if (!isCandleChart && showLiquidity && depthVersion >= 0) {
        const history = marketSession.manager.depthHistory;
        liquidity.setLight(p.light);
        liquidity.update(history);
        const firstColumn = Math.max(0, Math.floor((plotL - colX(0)) / colW) - 1);
        liquidity.draw(ctx, history, { candles: allCandles, startIndex: firstColumn, colX, colW, plotR, priceY, rowH });
      }

      // ── Traded-volume heatmap (session volume by price) ──
      if (!isCandleChart && showHeatmap && volumeProfile && volumeProfile.levels.length) {
        const sorted = volumeProfile.levels.map((l) => l.totalVolume).sort((a, b) => a - b);
        const cap = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] || 1;
        for (const level of volumeProfile.levels) {
          const y = priceY(level.price);
          if (y + rowH < plotT || y > plotB) continue;
          const t = Math.min(1, level.totalVolume / cap);
          ctx.fillStyle = volumeHeat(p.text, t);
          ctx.fillRect(plotL, y, plotW, rowH);
          // The heaviest levels get a hairline top edge, like light catching glass.
          if (t > 0.6 && rowH >= 6) {
            ctx.fillStyle = withAlpha(p.text, 0.05 + 0.1 * (t - 0.6) / 0.4);
            ctx.fillRect(plotL, Math.round(y), plotW, 1);
          }
        }
      }

      // ── Value area band ──
      if (!isCandleChart && ind.valueArea && volumeProfile && volumeProfile.levels.length > 2) {
        const yTop = priceY(volumeProfile.vah);
        const yBot = priceY(volumeProfile.val) + rowH;
        ctx.fillStyle = withAlpha(pocColor, 0.05);
        ctx.fillRect(plotL, yTop, plotW, yBot - yTop);
      }

      // ── Grid: small boxes aligned to the price ladder ──
      if (ind.backgroundGrid) {
        drawChartGrid(ctx, {
          plotL,
          plotR,
          plotT,
          plotB,
          rowH,
          scrollY: view.scrollY,
          viewFirstRow,
          viewLastRow,
          originX: colX(allCandles.length),
          p,
        });
      }

      drawChartWatermark(ctx, {
        plotL,
        plotR,
        plotT,
        plotB,
        settings: chartWatermark,
        script: displaySymbol(symbol),
        interval: timeframe,
        timestamp: now,
        p,
      });

      // ── Candle columns ──
      const startIndex = Math.max(0, Math.floor((plotL - colX(0)) / colW) - 1);
      const fontSize = cellFontSize(rowH, colW, mode, ind);
      const showText = cellTextVisible(rowH, colW, fontSize, mode);
      ctx.font = monoFont(fontSize);
      ctx.textBaseline = "middle";

      if (!isCandleChart) {
      for (let ci = startIndex; ci < allCandles.length; ci++) {
        const candle = allCandles[ci];
        const x = colX(ci);
        if (x > plotR) break;
        if (x + colW < plotL) continue;
          if (candle.ohlcOnly || candle.tradeCount === 0) continue;

          // Per-candle Value Area shading behind the footprint ladder, with configurable border on top.
          const showVaFill = candleVa.enabled && candleVa.opacity > 0;
          const showVaBorder = candleVa.enabled && candleVa.borderStyle !== "none" && candleVa.borderOpacity > 0;
          const va = showVaFill || showVaBorder ? computeCandleValueArea(candle, candleVa.pct) : null;
          const vaColor = va ? resolveCandleVaColor(candle, candleVa, p, pocColor) : pocColor;
          const vaX = x + (colW >= 12 ? 2 : 0);
          const vaW = Math.max(1, colW - (colW >= 12 ? 4 : 0));
          if (va && showVaFill) {
            const yTop = priceY(va.vah);
            const yBot = priceY(va.val) + rowH;
            if (yBot >= plotT && yTop <= plotB) {
              ctx.fillStyle = withAlpha(vaColor, candleVa.opacity);
              ctx.fillRect(vaX, yTop, vaW, Math.max(1, yBot - yTop));
            }
          }

          drawCandleColumn(ctx, candle, allCandles[ci - 1], x, colW, rowH, priceY, plotT, plotB, mode, cellView === "candle" ? "cluster" : cellView, showText, fontSize, showHeatmap || showLiquidity, p, ind, imbOpt, tick, pocColor, false);

          if (va && showVaBorder) {
            const yTop = priceY(va.vah);
            const yBot = priceY(va.val) + rowH;
            if (yBot >= plotT && yTop <= plotB) {
              const borderColor = resolveCandleVaBorderColor(candle, candleVa, vaColor, p);
              const lw = candleVa.borderWidth;
              const half = lw / 2;
              ctx.strokeStyle = withAlpha(borderColor, candleVa.borderOpacity);
              ctx.lineWidth = lw;
              ctx.setLineDash(
                candleVa.borderStyle === "dashed"
                  ? [5, 3]
                  : candleVa.borderStyle === "dotted"
                    ? [1.5, 2.5]
                    : []
              );
              ctx.strokeRect(
                vaX + half,
                yTop + half,
                Math.max(0, vaW - lw),
                Math.max(0, yBot - yTop - lw)
              );
              ctx.setLineDash([]);
            }
          }

        // Stacked imbalances — vertical bars at the column edge when S/R zones are off.
        if (ind.stackedImbalances && !ind.supportResistance && colW >= 6) {
            for (const stack of stackedRuns(candle, ind.imbalanceRatio, ind.stackedLevels, imbOpt, tick)) {
            const yTop = priceY(stack.end);
            const yBot = priceY(stack.start) + rowH;
              ctx.fillStyle = stack.dir === "buy" ? (imbOpt.buyColor ?? p.buy) : (imbOpt.sellColor ?? p.sell);
            ctx.beginPath();
            ctx.roundRect(x + colW - 4.5, yTop + 1, 3, Math.max(1, yBot - yTop - 2), 1.5);
            ctx.fill();
            }
          }
        }
      }

      // Cap right-extending footprint levels at 5 candles past the last candle (or plot edge).
      const levelRightX = Math.min(plotR, colX(allCandles.length - 1) + colW * 6);

      // Support (buy) and resistance (sell) zones from stacked imbalances.
      // Each rectangle starts at the vertical middle of its origin candle,
      // on the right side, and runs forward until a later candle trades through it.
      if (!isCandleChart && ind.supportResistance) {
        const zones = stackedZones(allCandles, ind.imbalanceRatio, ind.stackedLevels, imbOpt, tick);
        // Draw completed/broken and overlapped zones first so fresh active zones stay crisp on top.
        const drawZone = (zone: (typeof zones)[number]) => {
          const x0 = colX(zone.fromIndex) + colW / 2;
          const x1 = zone.broken ? colX(zone.toIndex) + colW : levelRightX;
          if (x1 <= plotL || x0 >= plotR) return;
          const yTop = priceY(zone.end);
          const yBot = priceY(zone.start) + rowH;
          if (yBot < plotT || yTop > plotB) return;
          const left = Math.max(plotL, x0);
          const right = Math.min(plotR, x1);
          const height = Math.max(1, yBot - yTop);
          if (right - left < 1) return;
          const isMuted = zone.broken || zone.overlapped;
          const liveColor =
            zone.dir === "buy"
              ? (srStyle.supportColor ?? imbOpt.buyColor ?? p.buy)
              : (srStyle.resistanceColor ?? imbOpt.sellColor ?? p.sell);
          const color = isMuted
            ? (zone.dir === "buy"
                ? (srStyle.completedSupportColor ?? liveColor)
                : (srStyle.completedResistanceColor ?? liveColor))
            : liveColor;
          const fillAlpha = zone.broken
            ? srStyle.completedOpacity
            : zone.overlapped
              ? Math.min(1, srStyle.completedOpacity * 1.5)
              : srStyle.liveOpacity;
          const borderStyle = isMuted ? srStyle.completedBorderStyle : srStyle.liveBorderStyle;
          const strokeAlpha = zone.broken
            ? srStyle.completedBorderOpacity
            : zone.overlapped
              ? Math.min(1, srStyle.completedBorderOpacity * 1.4)
              : srStyle.liveBorderOpacity;
          if (fillAlpha > 0) {
            ctx.fillStyle = withAlpha(color, fillAlpha);
          ctx.fillRect(left, yTop, right - left, height);
          }
          if (borderStyle !== "none" && strokeAlpha > 0) {
            const lw = srStyle.borderWidth;
            const half = lw / 2;
            ctx.strokeStyle = withAlpha(color, strokeAlpha);
            ctx.lineWidth = lw;
            ctx.setLineDash(resolveZoneDash(borderStyle));
            ctx.strokeRect(
              left + half,
              yTop + half,
              Math.max(0, right - left - lw),
              Math.max(0, height - lw)
            );
            ctx.setLineDash([]);
          }
        };
        for (const zone of zones) if (zone.broken || zone.overlapped) drawZone(zone);
        for (const zone of zones) if (!zone.broken && !zone.overlapped) drawZone(zone);
      }

      // ── Session POC / VAH / VAL / high / low lines ──
      const sessionLines: [number, string, number][] = [];
      if (!isCandleChart && volumeProfile && volumeProfile.levels.length > 2) {
        if (ind.sessionPoc) sessionLines.push([volumeProfile.poc, pocColor, 0.85]);
        if (ind.valueArea) sessionLines.push([volumeProfile.vah, pocColor, 0.4], [volumeProfile.val, pocColor, 0.4]);
      }
      if (!isCandleChart && ind.sessionHighLow && session) {
        sessionLines.push([session.high, p.textSecondary, 0.45], [session.low, p.textSecondary, 0.45]);
      }
      // Prior sessions: long dashes for yesterday, fine dots for naked POCs.
      const priorLines: [number, string, number[]][] = [];
      if (!isCandleChart && ind.priorDay && prior.previous) {
        priorLines.push(
          [prior.previous.poc, withAlpha(pocColor, 0.6), [10, 5]],
          [prior.previous.vah, withAlpha(pocColor, 0.32), [10, 5]],
          [prior.previous.val, withAlpha(pocColor, 0.32), [10, 5]],
          [prior.previous.vwap, withAlpha(vwapColor, 0.5), [10, 5]]
        );
      }
      if (!isCandleChart && ind.nakedPocs) for (const day of prior.naked) priorLines.push([day.poc, withAlpha(pocColor, 0.5), [1.5, 3]]);
      for (const [price, color, dash] of priorLines) {
        const y = Math.round(priceY(price) + rowH / 2) + 0.5;
        if (y < plotT || y > plotB) continue;
        ctx.setLineDash(dash);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(plotL, y);
        ctx.lineTo(levelRightX, y);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      if (sessionLines.length) {
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1;
        for (const [price, color, alpha] of sessionLines) {
          const y = Math.round(priceY(price) + rowH / 2) + 0.5;
          ctx.strokeStyle = withAlpha(color, alpha);
          ctx.beginPath();
          ctx.moveTo(plotL, y);
          ctx.lineTo(levelRightX, y);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }

      // ── VWAP path and σ bands ──
      const vwapPath = (offset: number) => {
        ctx.beginPath();
        let started = false;
        for (let ci = startIndex; ci < allCandles.length; ci++) {
          const { vwap, vwapStd = 0 } = allCandles[ci];
          if (vwap === undefined) continue;
          const x = colX(ci) + colW / 2;
          if (x < plotL - colW) continue;
          const y = priceY(vwap + offset * vwapStd) + rowH / 2;
          if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
        }
        return started;
      };
      if (!isCandleChart && ind.vwap && ind.vwapBands) {
        ctx.lineWidth = 1;
        for (const k of [2, 1, -1, -2]) {
          ctx.strokeStyle = withAlpha(vwapColor, Math.abs(k) === 1 ? 0.55 : 0.32);
          ctx.setLineDash(Math.abs(k) === 1 ? [4, 3] : [2, 4]);
          if (vwapPath(k)) ctx.stroke();
        }
        ctx.setLineDash([]);
      }
      if (!isCandleChart && ind.vwap) {
        ctx.strokeStyle = vwapColor;
        ctx.lineWidth = 1.75;
        if (vwapPath(0)) ctx.stroke();
      }

      // ── Bubbles: big trades and liquidations ──
      // Placed at the print price and at its time within the candle, sized by
      // notional relative to the largest visible bubble of the same kind.
      // Big trades are plain discs; liquidations carry a warning-coloured ring.
      const bubbles: Bubble[] = [];
      const firstVisible = allCandles[startIndex]?.openTime ?? allCandles[0].openTime;
      const collect = <T extends { timestamp: number; quoteVolume: number }>(items: T[], keep: (item: T) => boolean) => {
        const visible: { item: T; ci: number }[] = [];
        let max = 0;
        for (let i = items.length - 1; i >= 0 && visible.length < MAX_BUBBLES; i--) {
          const item = items[i];
          if (item.timestamp < firstVisible - ARRIVAL_SLACK_MS) break;
          if (item.timestamp < firstVisible || !keep(item)) continue;
          const ci = candleIndexAt(allCandles, item.timestamp);
          if (ci < 0) continue;
          visible.push({ item, ci });
          if (item.quoteVolume > max) max = item.quoteVolume;
        }
        return { visible: visible.reverse(), max: max || 1 };
      };
      const place = (timestamp: number, price: number, ci: number) => {
        const candle = allCandles[ci];
        const frac = Math.min(1, Math.max(0, (timestamp - candle.openTime) / (candle.closeTime - candle.openTime + 1)));
        return { x: colX(ci) + 6 + frac * (colW - 12), y: priceY(price) + rowH / 2 };
      };
      const onScreen = (x: number, y: number) => x >= plotL - 16 && x <= plotR + 16 && y >= plotT - 16 && y <= plotB + 16;
      const label = (text: string, x: number, y: number, radius: number) => {
        ctx.font = monoFont(scaledFont(radius * 0.55, 8, 13, ind), 700);
        ctx.textAlign = "center";
        ctx.fillStyle = p.text;
        ctx.fillText(text, x, y + 0.5);
        ctx.font = monoFont(fontSize);
      };

      // Measure live auto-hide age with the browser arrival clock (`localTimestamp`)
      // so PC vs exchange clock skew cannot hide liquidations/big prints early or keep them stuck.
      const eventAgeTime = (item: { timestamp: number; localTimestamp?: number }) =>
        replaying ? item.timestamp : item.localTimestamp && item.localTimestamp > 0 ? item.localTimestamp : item.timestamp;
      const isBubbleAlive = (item: { timestamp: number; localTimestamp?: number }, maxAgeMs: number) =>
        !(maxAgeMs > 0) || (bubbleNow > 0 && bubbleNow - eventAgeTime(item) <= maxAgeMs);
      const bubbleFade = (timestamp: number, maxAgeMs: number) => {
        if (!(maxAgeMs > 0) || !(bubbleNow > 0)) return 1;
        const fadeWindow = Math.min(2000, maxAgeMs * 0.25);
        const age = Math.max(0, bubbleNow - timestamp);
        return age > maxAgeMs - fadeWindow ? Math.max(0, (maxAgeMs - age) / fadeWindow) : 1;
      };

      if (!isCandleChart && ind.bigTrades && bigTrades.length) {
        const maxAgeMs = ind.bigTradeMaxAgeSec > 0 ? ind.bigTradeMaxAgeSec * 1000 : 0;
        const { visible, max } = collect(
          bigTrades,
          (t) => t.ratio >= ind.bigTradeRatio && isBubbleAlive(t, maxAgeMs)
        );
        for (const { item: trade, ci } of visible) {
          const { x, y } = place(trade.timestamp, trade.price, ci);
          if (!onScreen(x, y)) continue;
          const r = 3 + 10 * Math.sqrt(trade.quoteVolume / max);
          const color = trade.side === "buy" ? p.buy : p.sell;
          ctx.save();
          ctx.globalAlpha = bubbleFade(eventAgeTime(trade), maxAgeMs);
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fillStyle = withAlpha(color, 0.5);
          ctx.fill();
          if (r >= 11) label(formatCompact(trade.quoteVolume, 1), x, y, r);
          ctx.restore();
          bubbles.push({ x, y, r, kind: "trade", trade });
        }
      }

      if (!isCandleChart && ind.liquidations && marketType === "perpetual" && liquidations.length) {
        const longMaxAgeMs = ind.longLiquidationMaxAgeSec > 0 ? ind.longLiquidationMaxAgeSec * 1000 : 0;
        const shortMaxAgeMs = ind.shortLiquidationMaxAgeSec > 0 ? ind.shortLiquidationMaxAgeSec * 1000 : 0;
        const maxAgeOf = (side: "long" | "short") => (side === "long" ? longMaxAgeMs : shortMaxAgeMs);
        const { visible, max } = collect(liquidations, (l) => isBubbleAlive(l, maxAgeOf(l.side)));
        for (const { item: liq, ci } of visible) {
          const { x, y } = place(liq.timestamp, liq.price, ci);
          if (!onScreen(x, y)) continue;
          const r = 3 + 11 * Math.sqrt(liq.quoteVolume / max);
          const color = liq.side === "long" ? p.sell : p.buy;
          ctx.save();
          ctx.globalAlpha = bubbleFade(eventAgeTime(liq), maxAgeOf(liq.side));
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fillStyle = withAlpha(color, r > 8 ? 0.42 : 0.3);
          ctx.fill();
          ctx.lineWidth = 1.75;
          ctx.strokeStyle = p.warn;
          ctx.stroke();
          if (r >= 11) label(formatCompact(liq.quoteVolume, 1), x, y, r);
          ctx.restore();
          bubbles.push({ x, y, r, kind: "liquidation", liq });
        }
      }
      // Venue badges go on top of the bubbles, so none is hidden by a later one.
      // Only useful when several venues are aggregated; crowded candles badge
      // liquidations and the largest prints without overlapping.
      if (!isCandleChart && ind.venueBadges && selectedVenues.length > 1) {
        for (const bubble of selectBadged(bubbles, (b) => (b.kind === "trade" ? b.trade.venue : b.liq.venue))) {
          const venue = bubble.kind === "trade" ? bubble.trade.venue : bubble.liq.venue;
          bubble.badge = drawVenueBadge(ctx, venue, bubble.x, bubble.y, bubble.r, p);
        }
      }
      bubblesRef.current = bubbles;

      // ── Absorption and iceberg markers ──
      // Absorption: an outlined band across the candle at the level that held.
      // Iceberg: an ice-blue diamond at the refilling level and time.
      if (!isCandleChart && (ind.absorption || ind.icebergs) && microEvents.length) {
        const hits: MicroHit[] = [];
        for (let i = microEvents.length - 1; i >= 0 && hits.length < MAX_BUBBLES; i--) {
          const ev = microEvents[i];
          if (ev.time < firstVisible - ARRIVAL_SLACK_MS) break;
          if (ev.kind === "absorption" ? !ind.absorption : !ind.icebergs) continue;
          const maxAgeSec = ev.kind === "absorption" ? ind.absorptionMaxAgeSec : ind.icebergMaxAgeSec;
          const maxAgeMs = maxAgeSec > 0 ? maxAgeSec * 1000 : 0;
          if (maxAgeMs > 0 && bubbleNow > 0 && bubbleNow - ev.time > maxAgeMs) continue;
          const ci = candleIndexAt(allCandles, ev.kind === "absorption" ? ev.start : ev.time);
          if (ci < 0) continue;
          const y = priceY(ev.price);
          if (y + rowH < plotT || y > plotB) continue;
          const color = ev.side === "bid" ? p.buy : p.sell;
          ctx.save();
          ctx.globalAlpha = bubbleFade(ev.time, maxAgeMs);
          if (ev.kind === "absorption") {
            const x0 = colX(ci) + 2;
            const w = colW - 4;
            ctx.fillStyle = withAlpha(color, 0.1);
            ctx.strokeStyle = withAlpha(color, 0.9);
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(x0, y + 0.5, w, rowH - 1, 3);
            ctx.fill();
            ctx.stroke();
            if (rowH >= 10) {
              const absFont = scaledFont(rowH * 0.42, 7, 12, ind);
              ctx.font = monoFont(absFont, 700);
              const label = "ABS";
              const lw = ctx.measureText(label).width + 6;
              const lh = absFont + 3;
              ctx.fillStyle = color;
              ctx.beginPath();
              ctx.roundRect(x0 - 1, y + rowH / 2 - lh / 2, lw, lh, 3);
              ctx.fill();
              ctx.fillStyle = p.light ? "#ffffff" : p.bgBase;
              ctx.textAlign = "left";
              ctx.fillText(label, x0 + 2, y + rowH / 2 + 0.5);
              ctx.font = monoFont(fontSize);
            }
            hits.push({ x: x0, y, w, h: rowH, event: ev });
          } else {
            const { x } = place(ev.time, ev.price, ci);
            const cy = y + rowH / 2;
            const r = Math.max(4, Math.min(7, rowH * 0.38));
            ctx.beginPath();
            ctx.moveTo(x, cy - r);
            ctx.lineTo(x + r, cy);
            ctx.lineTo(x, cy + r);
            ctx.lineTo(x - r, cy);
            ctx.closePath();
            ctx.fillStyle = withAlpha(ICE, 0.85);
            ctx.fill();
            ctx.lineWidth = 1.25;
            ctx.strokeStyle = color;
            ctx.stroke();
            hits.push({ x: x - r, y: cy - r, w: r * 2, h: r * 2, event: ev });
          }
          ctx.restore();
        }
        microRef.current = hits;
      }

      // Draw full candlesticks in Candles-only view, or the OHLC strip after cluster cells and S/R zones.
      if (isCandleChart || ind.ohlcStrip) {
        for (let ci = startIndex; ci < allCandles.length; ci++) {
          const candle = allCandles[ci];
          const x = colX(ci);
          if (x > plotR) break;
          if (x + colW < plotL) continue;
          if (!candle.ohlcOnly && candle.tradeCount === 0) continue;
          if (candle.ohlcOnly && !(candle.open > 0)) continue;
          if (isCandleChart) drawCandlestick(ctx, candle, x, colW, rowH, priceY, p, candleStyle);
          else drawOhlcStrip(ctx, candle, x, colW, rowH, priceY, mode, p, candleStyle);
        }
      }

      // ── SMC Market Structure overlay (Candles view only) ──
      if (isCandleChart && smcSettings.enabled && smcResult) {
        drawSmcStructure(ctx, smcResult, smcSettings, {
          candleCount: allCandles.length,
          colX,
          colW,
          rowH,
          priceY,
          plotL,
          plotR,
          plotT,
          plotB,
          p,
        });
      }

      // ── Last price line ──
      const lastY = priceY(lastPrice) + rowH / 2;
      const up = lastPrice >= (allCandles[allCandles.length - 1].open || lastPrice);
      if (ind.lastPrice) drawLastPriceLine(ctx, plotL, plotR, lastY, up, p);

      // ── On-chart manual order overlays (Candles view only) ──
      let orderAxisTags: PriceAxisTag[] = [];
      orderHitsRef.current = [];
      orderZoneRef.current = null;
      if (isCandleChart && drawnOrderTargets.length) {
        const boxStartX = Math.max(plotL + 12, colX(Math.max(0, allCandles.length - 12)));
        const boxEndX = Math.min(orderZoneMaxRight(plotR), colX(allCandles.length - 1) + colW * 12);
        const overlay = drawChartOrderOverlays(ctx, {
          targets: drawnOrderTargets,
          plotL,
          plotR,
          plotT,
          plotB,
          rowH,
          priceY,
          boxStartX,
          boxEndX,
          zoneBox,
          zonePreview: zoneResizeRef.current,
          showZoneFill,
          selectedOrderId,
          draggingOrderId: orderDragRef.current?.orderId ?? null,
          p,
        });
        orderHitsRef.current = overlay.hits;
        orderZoneRef.current = overlay.zone;
        orderAxisTags = overlay.axisTags;
      }

      // ── Per-candle Delta / Cum Δ above and Total Sell / Buy below (Cluster & Profile) ──
      if (!isCandleChart && ind.candleFooter) {
        const { labelFont, valueFont } = candleFooterFonts(colW, ind);
        const topReserve = ind.deltaChange ? scaledFont(colW * 0.14, 8, 16, ind) + 8 : 0;
        for (let ci = startIndex; ci < allCandles.length; ci++) {
          const candle = allCandles[ci];
          const x = colX(ci);
          if (x > plotR) break;
          if (x + colW < plotL) continue;
          if (candle.ohlcOnly || candle.tradeCount === 0) continue;
          drawCandleFooter(ctx, candle, x, colW, rowH, priceY, plotT, plotB, topReserve, labelFont, valueFont, p);
        }
      }

      // ── Crosshair lines (mirrors synced crosshair from Split Candlestick pane when hovering there) ──
      let chMouse = mouseRef.current;
      if (!chMouse && splitView !== "off" && splitSyncCrosshair && crosshairTime !== null) {
        const ci = candleIndexAt(allCandles, crosshairTime);
        const cx = ci >= 0 ? colX(ci) + colW / 2 : -1;
        const cy = crosshairPrice !== null ? priceY(crosshairPrice) + rowH / 2 : -1;
        if (cx >= plotL && cx <= plotR && cy >= plotT && cy <= plotB) chMouse = { x: cx, y: cy };
      }
      const mouse = chMouse;
      const inPlot = mouse && mouse.x >= plotL && mouse.x <= plotR && mouse.y >= plotT && mouse.y <= plotB && !dragRef.current;
      if (inPlot && mouse) drawCrosshair(ctx, mouse, plotL, plotR, plotT, plotB, p);

      // Change in delta sits at the top-middle of every candle (footprint views only).
      if (!isCandleChart && ind.deltaChange) {
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const deltaFont = scaledFont(colW * 0.14, 8, 16, ind);
        const deltaPillH = deltaFont + 4;
        const labelEvery = Math.max(1, Math.ceil((deltaFont * 3.4) / colW));
        for (let ci = startIndex; ci < allCandles.length; ci++) {
          if (ci % labelEvery && ci !== allCandles.length - 1) continue;
          const candle = allCandles[ci];
          const x = colX(ci);
          if (x > plotR) break;
          if (x + colW < plotL) continue;
          const change = candleDeltaChange(candle, allCandles[ci - 1]);
          const text = formatSigned(change);
          ctx.font = monoFont(deltaFont, 600);
          const tw = ctx.measureText(text).width;
          if (tw + 8 > colW + 4 && ci !== allCandles.length - 1) continue;
          const cx = x + colW / 2;
          const cy = plotT + deltaPillH / 2 + 2;
          ctx.fillStyle = withAlpha(p.bgPanel, 0.86);
          ctx.beginPath();
          ctx.roundRect(cx - tw / 2 - 4, cy - deltaPillH / 2, tw + 8, deltaPillH, 3);
          ctx.fill();
          ctx.fillStyle = change >= 0 ? p.buy : p.sell;
          ctx.fillText(text, cx, cy);
        }
      }
      ctx.restore();

      // ── Time header (shared) + optional footprint summary rows ──
      drawTimeAxisHeader(ctx, {
        candles: allCandles,
        startIndex,
        colX,
        colW,
        plotL,
        plotR,
        plotW,
        plotB,
        H,
        summaryH,
        timeframe,
        highlightTime: (dragRef.current?.kind ?? zoneRef.current) === "time",
        ind,
        p,
        mouse: inPlot && mouse ? mouse : null,
        onColumnSummary:
          !isCandleChart && (ind.summaryRows || ind.deltaChange)
            ? (candle, prev, x, summaryFont) => drawSummary(ctx, candle, prev, x, colW, plotB, p, ind, summaryFont)
            : undefined,
      });

      // ── Summary labels (axis column) ──
      if (summaryH) {
        ctx.fillStyle = p.bgPanel;
        ctx.fillRect(plotR, plotB, AXIS_W, summaryH);
        ctx.fillStyle = p.borderMuted;
        ctx.fillRect(plotL, plotB, plotW + AXIS_W, 1);
        ctx.font = monoFont(9, 600);
        ctx.textAlign = "left";
        summaryLabels(ind).forEach((label, i) => {
          ctx.fillStyle = p.textMuted;
          ctx.fillText(label.toUpperCase(), plotR + 8, plotB + i * SUMMARY_ROW_H + SUMMARY_ROW_H / 2 + 1);
        });
      }

      // ── Attached session profile ──
      if (!isCandleChart && showProfile) drawProfile(ctx, volumeProfile, profileW, plotT, plotB, summaryH, rowH, priceY, p, pocColor);

      // ── Price axis (shared; order-flow tags passed only in footprint views) ──
      const edgeTags: PriceAxisTag[] = [];
      const extraTags: PriceAxisTag[] = [...orderAxisTags];
      if (!isCandleChart) {
        if (ind.nakedPocs) for (const day of prior.naked) edgeTags.push([day.poc, withAlpha(pocColor, 0.45), `nPOC ${shortDay(day.day)}`]);
      if (ind.priorDay && prior.previous) {
          edgeTags.push(
          [prior.previous.vah, withAlpha(pocColor, 0.4), "pVAH"],
          [prior.previous.val, withAlpha(pocColor, 0.4), "pVAL"],
          [prior.previous.vwap, withAlpha(vwapColor, 0.55), "pVWAP"],
          [prior.previous.poc, withAlpha(pocColor, 0.65), "pPOC"]
        );
      }
        if (ind.sessionPoc && volumeProfile && volumeProfile.levels.length > 2) extraTags.push([volumeProfile.poc, withAlpha(pocColor, 0.9), "POC"]);
        if (ind.vwap && session) extraTags.push([session.vwap, withAlpha(vwapColor, 0.9), "VWAP"]);
      }
      drawPriceAxis(ctx, {
        W,
        plotR,
        plotT,
        plotB,
        maxPrice,
        tick,
        decimals,
        rowH,
        scrollY: view.scrollY,
        viewFirstRow,
        viewLastRow,
        priceY,
        yPrice,
        lastPrice,
        lastY,
        up,
        countdown,
        highlightPrice: (dragRef.current?.kind ?? zoneRef.current) === "price",
        mouse: inPlot && mouse ? mouse : null,
        ind,
        p,
        edgeTags,
        extraTags,
      });
    },
    [allCandles, symbol, tickSize, volumeProfile, session, ticker, mode, cellView, splitView, splitSyncCrosshair, crosshairTime, crosshairPrice, timeframe, showProfile, showHeatmap, chartWatermark, now, ind, imbOpt, srStyle, candleVa, candleStyle, smcSettings, smcResult, decimals, liquidations, bigTrades, marketType, microEvents, showLiquidity, depthVersion, liquidity, marketSession, prior, selectedVenues, countdown, bubbleNow, replaying, orderTargets, showZoneFill, zoneBox]
  );

  const { containerRef, canvasRef, redraw } = useCanvas(draw);

  const visibleCandleCount = useCallback(() => {
    const view = viewRef.current;
    const layout = layoutRef.current;
    const width = layout ? layout.plotR - layout.plotL : (containerRef.current?.clientWidth ?? 0);
    if (!(width > 0) || !(view.colW > 0)) return 12;
    return Math.max(1, Math.ceil(width / view.colW) + 1);
  }, [containerRef]);

  const requestOlderHistory = useCallback((fromPan = false) => {
    if (!isPrimary || isDetached) return;
    const view = viewRef.current;
    const visible = visibleCandleCount();
    const screen = Math.min(historyCandles, visible);
    marketSession.manager.setVisibleHistory?.(screen);
    if (allCandles.length === 0) return;
    if (allCandles.length < screen) {
      marketSession.manager.requestOlderHistory?.(screen);
      return;
    }
    if (!fromPan) return;
    const canvasFull = view.maxScrollX > view.colW;
    const nearLeft = canvasFull && view.scrollX >= view.maxScrollX - view.colW * 2;
    // Older candles load when the user pans toward the left edge.
    if (nearLeft) {
      const next = Math.min(historyCandles, allCandles.length + screen);
      if (allCandles.length < next) marketSession.manager.requestOlderHistory?.(next);
    }
  }, [isPrimary, isDetached, allCandles.length, historyCandles, marketSession, visibleCandleCount]);

  // Fill the visible chart first. Older screens wait until the user pans.
  useEffect(() => {
    requestOlderHistory();
  }, [allCandles.length, requestOlderHistory]);

  useEffect(() => {
    const onResize = () => requestOlderHistory();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [requestOlderHistory]);

  useEffect(() => {
    marketSession.manager.setHistoryCandleLimit?.(historyCandles);
  }, [historyCandles, marketSession]);

  // Repaint once venue logos finish loading so badges switch from blank to logo.
  useEffect(() => {
    preloadVenueLogos(selectedVenues);
    return onVenueLogosReady(redraw);
  }, [selectedVenues, redraw]);

  useEffect(() => {
    return () => {
      animatorRef.current?.stop();
    };
  }, []);

  // Wheel zooms both axes around the cursor on the plot (or one axis when
  // hovering its scale); Shift+wheel and horizontal scroll pan left/right.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      userInteractedRef.current = true;
      const view = viewRef.current;
      const layout = layoutRef.current;
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const dx = normalizeWheelDelta(e.deltaX, e.deltaMode, rect.width);
      const dy = normalizeWheelDelta(e.deltaY, e.deltaMode, rect.height);
      const anim = getAnimator();
      if (e.shiftKey || Math.abs(dx) > Math.abs(dy)) {
        const panX = e.shiftKey ? (dy !== 0 ? dy : -dx) : -dx;
        anim.pan(view, panX, 0, redraw, 20);
        requestOlderHistory(true);
        return;
      }
      if (dy === 0) return;
      const factor = wheelZoomFactor(dy);
      const zone = layout
        ? (x > layout.plotR && y <= layout.plotB ? "price" : x >= layout.plotL && x <= layout.plotR && (y < layout.plotT || y > layout.plotB) ? "time" : "pan")
        : "pan";
      if (zone === "price" || e.altKey) {
        view.followY = false;
        anim.zoom(view, layout, { priceFactor: factor, anchorY: y }, redraw);
      } else if (zone === "time") {
        anim.zoom(view, layout, { timeFactor: factor, anchorX: view.followX ? null : x }, redraw);
      } else {
        view.followY = false;
        anim.zoom(view, layout, { timeFactor: factor, priceFactor: factor, anchorX: view.followX ? null : x, anchorY: y }, redraw);
      }
      requestOlderHistory();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [containerRef, getAnimator, redraw, requestOlderHistory]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable=true]")) return;
      if (e.key !== "+" && e.key !== "=" && e.key !== "-" && e.key !== "_") return;
      e.preventDefault();
      userInteractedRef.current = true;
      const layout = layoutRef.current;
      const factor = e.key === "-" || e.key === "_" ? 1 / ZOOM_STEP : ZOOM_STEP;
      const anchorX = layout ? (layout.plotL + layout.plotR) / 2 : null;
      const view = viewRef.current;
      getAnimator().zoom(view, layout, { timeFactor: factor, anchorX: view.followX ? null : anchorX }, redraw);
      requestOlderHistory();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [containerRef, getAnimator, redraw, requestOlderHistory]);

  const resetView = useCallback(() => {
    const view = viewRef.current;
    const layout = layoutRef.current;
    if (!layout || allCandles.length === 0) {
      view.followX = true;
      view.followY = true;
      view.scrollX = 0;
      getAnimator().sync(view);
    redraw();
      return;
    }
    const pad = layout.rightPad ?? RIGHT_PAD;
    const approxStart = Math.max(0, Math.floor(allCandles.length - (layout.plotR - layout.plotL - pad) / view.colW));
    const fit = fitVisiblePriceView(allCandles, approxStart, layout.maxPrice, layout.tick, layout.plotB - layout.plotT);
    view.followX = false;
    view.followY = false;
    getAnimator().glideTo(
      view,
      fit ? { scrollX: 0, rowH: fit.rowH, scrollY: fit.scrollY } : { scrollX: 0 },
      redraw,
      () => {
        view.followX = true;
        view.followY = true;
      }
    );
  }, [allCandles, getAnimator, redraw]);

  const reloadChartData = useCallback(() => {
    if (replaying) return;
    const manager = marketSession.manager;
    // Fast Refresh can keep a MarketSession created before reloadChartData existed.
    if (typeof manager.reloadChartData === "function") {
      manager.reloadChartData();
    } else {
      manager.disconnect();
      manager.subscribe(venue, symbol, marketType, timeframe, tickSize, imbalanceThreshold, selectedVenues);
    resetView();
    }
  }, [marketSession, replaying, resetView, venue, symbol, marketType, timeframe, tickSize, imbalanceThreshold, selectedVenues]);

  const chartLoading = historyStatus === "loading" || isRefreshing || ownLoading;
  const refreshTitle = replaying ? "Exit the replay to reload chart data" : "Reload chart data";

  const zoomChart = useCallback((factor: number) => {
    userInteractedRef.current = true;
    const layout = layoutRef.current;
    const anchorX = layout ? (layout.plotL + layout.plotR) / 2 : null;
    const anchorY = layout ? (layout.plotT + layout.plotB) / 2 : null;
    const view = viewRef.current;
    view.followY = false;
    getAnimator().zoom(
      view,
      layout,
      { timeFactor: factor, priceFactor: factor, anchorX: view.followX ? null : anchorX, anchorY },
      redraw
    );
    requestOlderHistory(false);
  }, [getAnimator, redraw, requestOlderHistory]);

  const resetChart = useCallback(() => {
    const view = viewRef.current;
    const layout = layoutRef.current;
    const isCandleChart = splitView === "off" && cellView === "candle";
    const targetColW = isCandleChart ? 14 : COL_W.initial;
    if (!layout || allCandles.length === 0) {
      autoFitKeyRef.current = "";
      autoFitHadHistRef.current = false;
      userInteractedRef.current = false;
      view.rowH = ROW_H.initial;
      view.colW = targetColW;
      view.followX = true;
      view.followY = true;
      view.scrollX = 0;
      view.scrollY = 0;
      getAnimator().sync(view);
    redraw();
    requestOlderHistory();
      return;
    }
    const plotW = layout.plotR - layout.plotL;
    const plotH = layout.plotB - layout.plotT;
    const pad = isCandleChart
      ? Math.min(Math.round(plotW * 0.45), Math.max(RIGHT_PAD, Math.round(targetColW * 5)))
      : RIGHT_PAD;
    const approxStart = Math.max(0, Math.floor(allCandles.length - (plotW - pad) / targetColW));
    const fit = fitVisiblePriceView(allCandles, approxStart, layout.maxPrice, layout.tick, plotH);
    view.followX = false;
    view.followY = false;
    getAnimator().glideTo(
      view,
      {
        colW: targetColW,
        scrollX: 0,
        rowH: fit?.rowH ?? ROW_H.initial,
        scrollY: fit?.scrollY ?? 0,
      },
      redraw,
      () => {
        view.followX = true;
        view.followY = true;
      }
    );
    requestOlderHistory();
  }, [allCandles, cellView, getAnimator, redraw, requestOlderHistory, splitView]);

  useEffect(() => {
    if (!onRegisterActions) return;
    onRegisterActions({ resetView, resetChart, reloadChartData });
  }, [onRegisterActions, resetView, resetChart, reloadChartData]);

  const handleMouseMove = (e: React.MouseEvent) => {
    const rect = containerRef.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    mouseRef.current = { x, y };
    const zoneResize = zoneResizeRef.current;
    if (zoneResize) {
      const layout = layoutRef.current;
      if (layout) {
        const maxRight = orderZoneMaxRight(layout.plotR);
        if (zoneResize.edge === "right") {
          zoneResize.right = Math.min(maxRight, Math.max(zoneResize.left + 80, x));
        } else {
          zoneResize.left = Math.max(layout.plotL, Math.min(zoneResize.right - 80, x));
        }
      }
      containerRef.current!.style.cursor = "ew-resize";
      hideTooltip();
      redraw();
      return;
    }
    const orderDrag = orderDragRef.current;
    if (orderDrag) {
      const layout = layoutRef.current;
      const view = viewRef.current;
      if (layout) {
        // The line follows the pointer. The order and the database wait for the drop.
        // Near the top or bottom edge the chart scrolls so the drop can land off the current view.
        const keepScrolling = advanceOrderLevelDrag(orderDrag, y, layout, view, DRAG_THRESHOLD);
        if (keepScrolling && orderDrag.moved && orderDragScrollRaf.current === 0) {
          const tick = () => {
            orderDragScrollRaf.current = 0;
            const drag = orderDragRef.current;
            const nextLayout = layoutRef.current;
            if (!drag || !nextLayout || drag.lastY == null) return;
            const again = advanceOrderLevelDrag(drag, drag.lastY, nextLayout, viewRef.current, DRAG_THRESHOLD);
            redraw();
            if (again && drag.moved) orderDragScrollRaf.current = requestAnimationFrame(tick);
          };
          orderDragScrollRaf.current = requestAnimationFrame(tick);
        }
      }
      containerRef.current!.style.cursor = "ns-resize";
      hideTooltip();
      redraw();
      return;
    }
    const drag = dragRef.current;
    if (drag) {
      if (!drag.moved) {
        if (Math.hypot(x - drag.x, y - drag.y) < DRAG_THRESHOLD) return;
        drag.moved = true;
      }
      const view = viewRef.current;
      const layout = layoutRef.current;
      const ladderShiftRows =
        (drag.kind === "price" || drag.kind === "pan") &&
        Number.isFinite(drag.ladderMax) &&
        Number.isFinite(view.ladderMax) &&
        layout
          ? (view.ladderMax - drag.ladderMax) / layout.tick
          : 0;
      if (drag.kind === "price") {
        // Drag down to compress the ladder, up to stretch it; the centre price stays put.
        view.followY = false;
        view.rowH = clampTo(drag.rowH * Math.exp(-(y - drag.y) / AXIS_DRAG_SCALE), ROW_H);
        view.scrollY = (drag.centerRow + ladderShiftRows) * view.rowH - drag.plotH / 2;
      } else if (drag.kind === "time") {
        // Drag right to widen columns, left to fit more; the right edge stays anchored.
        view.colW = clampTo(drag.colW * Math.exp((x - drag.x) / AXIS_DRAG_SCALE), COL_W);
        view.scrollX = drag.scrollX * (view.colW / drag.colW);
      } else {
        view.scrollX = drag.scrollX + (x - drag.x);
        view.scrollY = drag.scrollY + ladderShiftRows * view.rowH - (y - drag.y);
        if (Math.abs(x - drag.x) >= DRAG_THRESHOLD) view.followX = false;
        if (Math.abs(y - drag.y) >= DRAG_THRESHOLD) view.followY = false;
        const now = e.nativeEvent.timeStamp;
        const prev = panVelRef.current;
        if (prev) {
          const dt = (now - prev.t) / 1000;
          if (dt > 0.001 && dt < 0.12) {
            const instVx = (x - prev.x) / dt;
            const instVy = (y - prev.y) / dt;
            panVelRef.current = { x, y, t: now, vx: prev.vx * 0.4 + instVx * 0.6, vy: prev.vy * 0.4 + instVy * 0.6 };
          } else if (dt >= 0.12) {
            panVelRef.current = { x, y, t: now, vx: 0, vy: 0 };
          }
        } else {
          panVelRef.current = { x, y, t: now, vx: 0, vy: 0 };
        }
      }
      hideTooltip();
      redraw();
      if (drag.kind === "pan" || drag.kind === "time") requestOlderHistory(true);
      return;
    }
    const zone = zoneAt(x, y);
    const layoutForOrder = layoutRef.current;
    const orderHover =
      isCandleLeaf && layoutForOrder && orderHitsRef.current.length
        ? hitTestOrderOverlay(orderHitsRef.current, x, y, layoutForOrder.plotL, layoutForOrder.plotR)
        : null;
    if (orderHover && (orderHover.action === "close" || orderHitIsHandle(orderHover, x, y))) {
      containerRef.current!.style.cursor = orderHover.action === "close" ? "pointer" : "ns-resize";
      hideTooltip();
      redraw();
      return;
    }
    if (isCandleLeaf && hitTestOrderZoneEdge(orderZoneRef.current, x, y)) {
      containerRef.current!.style.cursor = "ew-resize";
      hideTooltip();
      redraw();
      return;
    }
    if (orderHover) {
      containerRef.current!.style.cursor = "ns-resize";
      hideTooltip();
      redraw();
      return;
    }
    if (zone !== zoneRef.current) {
      zoneRef.current = zone;
      containerRef.current!.style.cursor = zone === "price" ? "ns-resize" : zone === "time" ? "ew-resize" : "";
    } else if (containerRef.current!.style.cursor === "pointer" || (containerRef.current!.style.cursor === "ns-resize" && zone !== "price")) {
      containerRef.current!.style.cursor = zone === "price" ? "ns-resize" : zone === "time" ? "ew-resize" : "";
    }
    redraw();
    const layout = layoutRef.current;
    if (!layout) return hideTooltip();
    const { plotL, plotR, plotT, plotB, colX } = layout;
    const colW = viewRef.current.colW;
    const first = colX(0);
    const index = Math.floor((x - first) / colW);
    const candle = allCandles[index];
    if (!candle || x < plotL || x > plotR) {
      hideTooltip();
      return;
    }
    if (y > plotB) {
      setCrosshair(candle.openTime, null);
      const venues = Object.entries(candle.venueVolumes)
        .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
        .map(([v, vol]) => `${VENUE_LABEL[v] ?? v}: ${formatCompact(vol ?? 0)} (${(((vol ?? 0) / candle.volume) * 100).toFixed(0)}%)`);
      showTooltip(
        `Candle ${formatCandleOpen(candle.openTime, timeframe)}`,
        [
          `Open: ${formatPriceValue(candle.open, decimals)}`,
          `High: ${formatPriceValue(candle.high, decimals)}`,
          `Low: ${formatPriceValue(candle.low, decimals)}`,
          `Close: ${formatPriceValue(candle.close, decimals)}`,
          `Volume: ${formatCompact(candle.volume, 2)}`,
          `Delta: ${formatSigned(candle.delta, 2)} (${candle.volume ? ((candle.delta / candle.volume) * 100).toFixed(1) : "0"}%)`,
          `Δ Delta: ${formatSigned(candleDeltaChange(candle, allCandles[index - 1]), 2)}`,
          `CVD: ${formatSigned(candle.cumulativeDelta, 2)}`,
          `Trades: ${candle.tradeCount.toLocaleString()}`,
          ...(candle.ohlcOnly ? ["OHLC only · no bid × ask ladder"] : []),
          ...(venues.length > 1 ? ["", ...venues] : []),
        ].join("\n"),
        e
      );
      return;
    }
    if (y < plotT) return hideTooltip();
    // Microstructure markers first: they mark the reason a level matters.
    const micro = microRef.current.find((m) => x >= m.x - 2 && x <= m.x + m.w + 2 && y >= m.y - 2 && y <= m.y + m.h + 2);
    if (micro) {
      const ev = micro.event;
      setCrosshair(candle.openTime, ev.price);
      const held = ev.side === "bid" ? "Bid held" : "Offer held";
      showTooltip(
        ev.kind === "absorption" ? `Absorption · ${held}` : `Iceberg · ${held}`,
        [
          `Price: ${formatPriceValue(ev.price, decimals)}`,
          ev.kind === "absorption"
            ? `Aggressive ${ev.side === "bid" ? "selling" : "buying"} at the level: ${formatCompact(ev.volume, 3)} ($${formatCompact(ev.notional, 1)}), ${ev.ratio.toFixed(1)}× an average ${Math.max(1, Math.round((ev.time - ev.start) / 1000))} s window`
            : `Traded into the level: ${formatCompact(ev.volume, 3)} ($${formatCompact(ev.notional, 1)}), ${ev.ratio.toFixed(1)}× its displayed size`,
          `Window: ${formatClock(ev.start)} – ${formatClock(ev.time)}`,
          ...(ev.venue ? [`Venue: ${VENUE_LABEL[ev.venue] ?? ev.venue}`] : []),
          "",
          ev.kind === "absorption"
            ? "Heavy aggressive volume met resting orders here and price did not trade through. Heuristic: a sign of passive interest, not a guarantee."
            : "More traded against this level than it displayed, and it kept refilling: likely hidden or replenishing size. Heuristic.",
        ].join("\n"),
        e
      );
      return;
    }
    // Bubbles take precedence over the cell underneath; the smallest hit wins.
    let hit: Bubble | null = null;
    for (const bubble of bubblesRef.current) {
      const d = Math.hypot(bubble.x - x, bubble.y - y);
      const onBadge = bubble.badge && Math.hypot(bubble.badge.x - x, bubble.badge.y - y) <= bubble.badge.r;
      if ((d <= bubble.r + 2 || onBadge) && (!hit || bubble.r < hit.r)) hit = bubble;
    }
    if (hit?.kind === "trade") {
      const { trade } = hit;
      setCrosshair(candle.openTime, trade.price);
      showTooltip(
        `${VENUE_LABEL[trade.venue] ?? trade.venue} · Big ${trade.side} · $${formatCompact(trade.quoteVolume, 2)}`,
        [
          `Price: ${formatPriceValue(trade.price, decimals)}`,
          `Size: ${formatCompact(trade.quantity, 3)} (${trade.ratio.toFixed(1)}× average print)`,
          `Time: ${formatClock(trade.timestamp, true)}`,
          `Venue: ${VENUE_LABEL[trade.venue] ?? trade.venue}`,
          "",
          trade.side === "buy" ? "An aggressive buyer lifted the offer." : "An aggressive seller hit the bid.",
        ].join("\n"),
        e
      );
      return;
    }
    if (hit) {
      const { liq } = hit;
      setCrosshair(candle.openTime, liq.price);
      showTooltip(
        `${VENUE_LABEL[liq.venue] ?? liq.venue} · ${liq.side === "long" ? "Long" : "Short"} liquidation · $${formatCompact(liq.quoteVolume, 2)}`,
        [
          `Price: ${formatPriceValue(liq.price, decimals)}`,
          `Size: ${formatCompact(liq.quantity, 3)}`,
          `Time: ${formatClock(liq.timestamp, true)}`,
          `Venue: ${VENUE_LABEL[liq.venue] ?? liq.venue}`,
          "",
          liq.side === "long"
            ? "A long position was force-closed with a market sell."
            : "A short position was force-closed with a market buy.",
        ].join("\n"),
        e
      );
      return;
    }
    const price = layout.yPrice(y);
    setCrosshair(candle.openTime, price);
    const level = findLevel(candle, price, layout.tick);
    if (!level) return hideTooltip();
    const share = candle.volume ? (level.totalVolume / candle.volume) * 100 : 0;
    showTooltip(
      `${formatPriceValue(price, decimals)} · ${formatCandleOpen(candle.openTime, timeframe)}`,
      [
        `Sell (bid): ${formatCompact(level.bidVolume, 3)}`,
        `Buy (ask): ${formatCompact(level.askVolume, 3)}`,
        `Total: ${formatCompact(level.totalVolume, 3)} (${share.toFixed(1)}% of candle)`,
        `Delta: ${formatSigned(level.delta, 3)}`,
        `Δ Delta: ${formatSigned(levelDeltaChange(level, allCandles[index - 1]), 3)}`,
        `Trades: ${level.buyTrades} buy / ${level.sellTrades} sell`,
        `Largest print: ${formatCompact(level.maxTradeSize, 3)}`,
        ...(showLiquidity
          ? (() => {
              const resting = LiquidityHeatmapRenderer.sizeAt(marketSession.manager.depthHistory, Math.min(candle.closeTime, Date.now()), price);
              return resting === null ? [] : [`Resting (book, latest in candle): ${formatCompact(resting, 3)}`];
            })()
          : []),
        `Imbalance: ${(() => { const dir = imbalanceForLevel(candle, level, ind.imbalanceRatio, imbOpt, layout.tick); return dir ? `${dir} ≥ ${ind.imbalanceRatio}×${imbOpt.mode === "diagonal" ? " (diagonal)" : ""}${imbOpt.minVolume > 0 ? `, min ${imbOpt.minVolume}` : ""}` : "none"; })()}`,
      ].join("\n"),
      e
    );
  };

  /** Which drag a press at (x, y) starts: price-axis scale, time scale or pan. */
  const zoneAt = (x: number, y: number): Zone => {
    const layout = layoutRef.current;
    if (!layout) return "pan";
    if (x > layout.plotR && y <= layout.plotB) return "price";
    if (x >= layout.plotL && x <= layout.plotR && (y < layout.plotT || y > layout.plotB)) return "time";
    return "pan";
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    onFocus();
    if (e.button !== 0 && e.button !== 1) return;
    if ((e.target as HTMLElement).closest(".chart-controls, .canvas-overlay")) return;
    if (e.button === 1) e.preventDefault();
    const rect = containerRef.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const view = viewRef.current;
    const layout = layoutRef.current;
    if (e.button === 0 && isCandleLeaf && layout && orderHitsRef.current.length) {
      const hit = hitTestOrderOverlay(orderHitsRef.current, x, y, layout.plotL, layout.plotR);
      if (hit && (hit.action === "close" || orderHitIsHandle(hit, x, y))) {
        e.stopPropagation();
        const store = useChartOrderStore.getState();
        if (hit.action === "close") {
          store.clearOrderLeg(symbol, hit.orderId, hit.isDraft, hit.kind);
        } else {
          store.selectOrder(hit.orderId);
          orderDragRef.current = { orderId: hit.orderId, isDraft: hit.isDraft, kind: hit.kind, startY: y, lastY: y, price: null, moved: false };
          view.followY = false;
          getAnimator().sync(view);
          e.currentTarget.setPointerCapture(e.pointerId);
          containerRef.current!.style.cursor = "ns-resize";
        }
        hideTooltip();
        redraw();
        return;
      }
      const zone = orderZoneRef.current;
      const edge = hitTestOrderZoneEdge(zone, x, y);
      if (zone && edge) {
        e.stopPropagation();
        zoneResizeRef.current = { edge, left: zone.left, right: zone.right };
        e.currentTarget.setPointerCapture(e.pointerId);
        containerRef.current!.style.cursor = "ew-resize";
        hideTooltip();
        redraw();
        return;
      }
      if (hit) {
        e.stopPropagation();
        const store = useChartOrderStore.getState();
        store.selectOrder(hit.orderId);
        orderDragRef.current = { orderId: hit.orderId, isDraft: hit.isDraft, kind: hit.kind, startY: y, lastY: y, price: null, moved: false };
        view.followY = false;
        getAnimator().sync(view);
        e.currentTarget.setPointerCapture(e.pointerId);
        containerRef.current!.style.cursor = "ns-resize";
        hideTooltip();
        redraw();
        return;
      }
    }
    if (e.button === 0 && isCandleLeaf) {
      useChartOrderStore.getState().selectOrder(null);
    }
    const zone = e.button === 1 ? "pan" : zoneAt(x, y);
    userInteractedRef.current = true;
    getAnimator().sync(view);
    // Keep receiving moves when the pointer leaves the chart mid-drag.
    e.currentTarget.setPointerCapture(e.pointerId);
    if (zone === "price" && layout) {
      panVelRef.current = null;
      const plotH = layout.plotB - layout.plotT;
      dragRef.current = { kind: "price", x, y, rowH: view.rowH, centerRow: (view.scrollY + plotH / 2) / view.rowH, plotH, ladderMax: view.ladderMax, moved: false };
    } else if (zone === "time") {
      panVelRef.current = null;
      dragRef.current = { kind: "time", x, y, colW: view.colW, scrollX: view.scrollX, moved: false };
    } else {
      panVelRef.current = { x, y, t: e.nativeEvent.timeStamp, vx: 0, vy: 0 };
      dragRef.current = { kind: "pan", x, y, scrollX: view.scrollX, scrollY: view.scrollY, ladderMax: view.ladderMax, moved: false };
      containerRef.current!.style.cursor = "grabbing";
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    const zoneResize = zoneResizeRef.current;
    if (zoneResize) {
      zoneResizeRef.current = null;
      const layout = layoutRef.current;
      if (layout) {
        useChartOrderStore.getState().setZoneBox(orderZoneBoxFromPixels(layout.plotL, layout.plotR, zoneResize.left, zoneResize.right));
      }
      containerRef.current!.style.cursor = "";
      redraw();
      return;
    }
    const orderDrag = orderDragRef.current;
    if (orderDrag) {
      if (orderDragScrollRaf.current) {
        cancelAnimationFrame(orderDragScrollRaf.current);
        orderDragScrollRaf.current = 0;
      }
      orderDragRef.current = null;
      viewRef.current.followY = false;
      if (orderDrag.moved && orderDrag.price != null) {
        const refPrice = ticker?.price ?? allCandles[allCandles.length - 1]?.close ?? orderDrag.price;
        if (orderDrag.isDraft) {
          useChartOrderStore
            .getState()
            .updateOrderHandle(symbol, orderDrag.orderId, orderDrag.isDraft, orderDrag.kind, orderDrag.price, refPrice, orderPriceStep);
        } else {
          void commitPlacedHandle({
            symbol,
            orderId: orderDrag.orderId,
            kind: orderDrag.kind,
            price: orderDrag.price,
            refPrice,
            tickSize: orderPriceStep,
            pipSize: orderPipSize,
          }).catch(() => undefined);
        }
      }
      containerRef.current!.style.cursor = "";
      redraw();
      return;
    }
    const drag = dragRef.current;
    const vel = panVelRef.current;
    panVelRef.current = null;
    const pan = Boolean(drag?.moved && (drag.kind === "pan" || drag.kind === "time"));
    if (drag?.kind === "pan") {
      const view = viewRef.current;
      containerRef.current!.style.cursor = "";
      let flung = false;
      if (drag.moved && vel && e.nativeEvent.timeStamp - vel.t < 80) {
        const speed = Math.hypot(vel.vx, vel.vy);
        if (speed > 120) {
          const dx = Math.max(-480, Math.min(480, vel.vx * 0.16));
          const dy = Math.max(-380, Math.min(380, -vel.vy * 0.16));
          getAnimator().pan(view, dx, dy, redraw, 10);
          flung = true;
        }
      }
      if (!flung && drag.moved && nearLiveEdge(view.scrollX)) view.followX = true;
    }
    dragRef.current = null;
    redraw();
    requestOlderHistory(pan);
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    const rect = containerRef.current!.getBoundingClientRect();
    const zone = zoneAt(e.clientX - rect.left, e.clientY - rect.top);
    const view = viewRef.current;
    const layout = layoutRef.current;
    // Double-click an axis to smoothly restore its default scale; the plot to follow live.
    if (zone === "price") {
      view.followY = false;
      const next: Partial<typeof view> = { rowH: ROW_H.initial };
      if (layout && allCandles.length > 0) {
        const pad = layout.rightPad ?? RIGHT_PAD;
        const approxStart = Math.max(0, Math.floor(allCandles.length - (layout.plotR - layout.plotL - pad) / view.colW));
        const fit = fitVisiblePriceView(allCandles, approxStart, layout.maxPrice, layout.tick, layout.plotB - layout.plotT);
        if (fit) {
          next.rowH = fit.rowH;
          next.scrollY = fit.scrollY;
        }
      }
      getAnimator().glideTo(view, next, redraw, () => {
      view.followY = true;
      });
    } else if (zone === "time") {
      const targetColW = splitView === "off" && cellView === "candle" ? 14 : COL_W.initial;
      getAnimator().glideTo(view, { colW: targetColW }, redraw);
    } else resetView();
  };

  const handleMouseLeave = () => {
    if (dragRef.current) return; // captured: the drag continues outside
    mouseRef.current = null;
    zoneRef.current = "pan";
    hideTooltip();
    setCrosshair(null, null);
    redraw();
  };

  return (
      <div
        ref={containerRef}
        className={`canvas-host ${focused ? "is-focused" : ""}`}
        onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
          if (zoneResizeRef.current) {
            zoneResizeRef.current = null;
            containerRef.current!.style.cursor = "";
            redraw();
            return;
          }
          if (orderDragRef.current) {
            if (orderDragScrollRaf.current) {
              cancelAnimationFrame(orderDragScrollRaf.current);
              orderDragScrollRaf.current = 0;
            }
            orderDragRef.current = null;
            containerRef.current!.style.cursor = "";
            redraw();
            return;
          }
          handlePointerUp(e);
        }}
        onPointerMove={handleMouseMove}
        onPointerLeave={handleMouseLeave}
        onDoubleClick={handleDoubleClick}
        onContextMenu={onContextMenu}
      >
        <canvas ref={canvasRef} />
        {paneCount > 1 && (
          <ChartPaneBadge
            symbol={symbol}
            view={leaf.view}
            effectiveTf={timeframe}
            mainTimeframe={mainTimeframe}
            isSyncedTf={!isDetached}
            barCount={allCandles.length}
            disabledTf={replaying}
            canSplit={canSplit}
            canClose={canClose}
            focused={focused}
            onFocus={onFocus}
            ohlcNote={isDetached}
            onChangeView={(view: ChartPaneView) => onUpdate({ view })}
            onChangeTimeframe={(tf) => onUpdate({ timeframe: tf })}
            onSplit={onSplit}
            onClose={onClose}
          />
        )}
        {allCandles.length === 0 && (
          <div className="canvas-overlay">
            <div className="spinner" />
            <strong>
              {historyStatus === "loading" || ownLoading
                ? `Loading ${displaySymbol(symbol)}`
                : historyStatus === "error"
                  ? `Couldn't load ${displaySymbol(symbol)}`
                  : `Waiting for ${displaySymbol(symbol)}`}
            </strong>
            <span>
              {historyStatus === "loading" || ownLoading
                ? `Loading ${displaySymbol(symbol)} candlesticks, then footprint…`
                : historyStatus === "error"
                  ? "Reload to fetch recent prints again."
                  : `Building ${displaySymbol(symbol)} footprint from the live stream…`}
            </span>
            <Button
              className={`chip overlay-reload ${chartLoading ? "is-refreshing" : ""}`}
              onClick={reloadChartData}
              disabled={replaying}
              aria-label="Reload chart data"
              title={refreshTitle}
            >
              <Icon.Refresh /> Reload
            </Button>
          </div>
        )}
        {allCandles.length > 0 && (historyStatus === "loading" || isRefreshing || ownLoading) && (
          <div className="history-chip">
            {historyStatus === "loading" || ownLoading ? "Loading history…" : "Refreshing latest…"}
          </div>
        )}
        {allCandles.length > 0 && (
          <div
            className="chart-controls"
            style={{ bottom: summaryLabels(ind).length ? summaryLabels(ind).length * SUMMARY_ROW_H + 10 : 10 }}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerMove={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" className="chart-control" title="Zoom in" aria-label="Zoom in" onClick={() => zoomChart(ZOOM_STEP)}>
              <Icon.ZoomIn />
            </button>
            <button type="button" className="chart-control" title="Zoom out" aria-label="Zoom out" onClick={() => zoomChart(1 / ZOOM_STEP)}>
              <Icon.ZoomOut />
            </button>
            <button type="button" className="chart-control" title="Reset zoom and follow live" aria-label="Reset chart" onClick={resetChart}>
              <Icon.Restart />
            </button>
            {paneCount > 1 && (
              <button
                type="button"
                className={`chart-control ${expanded ? "is-active" : ""}`}
                title={expanded ? "Restore split view (Esc)" : "Expand pane"}
                aria-label={expanded ? "Restore split view" : "Expand pane"}
                onClick={onToggleExpand}
              >
                {expanded ? <Icon.Minimize /> : <Icon.Maximize />}
              </button>
            )}
          </div>
        )}
      </div>
  );
}

/** Rounded cell used for footprint, profile and summary blocks. */
function cell(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  if (w <= 0 || h <= 0) return;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(3, h / 2, w / 2));
  ctx.fill();
}

function findLevel(candle: FootprintCandle, price: number, tick: number) {
  for (const [p, level] of candle.levels) {
    if (Math.abs(p - price) < tick / 2) return level;
  }
  return undefined;
}

function drawCandleColumn(
  ctx: CanvasRenderingContext2D,
  candle: FootprintCandle,
  prev: FootprintCandle | undefined,
  x: number,
  colW: number,
  rowH: number,
  priceY: (price: number) => number,
  plotT: number,
  plotB: number,
  mode: FootprintMode,
  view: FootprintView,
  showText: boolean,
  fontSize: number,
  heatmapOn: boolean,
  p: Palette,
  ind: IndicatorSettings,
  imbOpt: ImbalanceOptions,
  tickSize: number,
  pocColor: string,
  drawStrip = true
) {
  // Bid × Ask keeps the candlestick between the two sides. Delta, Δ Delta and Volume
  // put it on the left so the single number stays readable.
  const centered = mode === "bidask";
  const clustered = view === "cluster";
  const gutter = centered ? 0 : Math.min(STRIP_W, Math.max(0, colW - 2));
  const inset = colW >= 16 ? (centered ? 4 : 3) : 0;
  const cellX = x + gutter + inset;
  const cellW = Math.max(1, colW - gutter - inset * 2);
  let maxAbsDelta = 0;
  for (const level of candle.levels.values()) {
    const signed = mode === "deltachange" ? levelDeltaChange(level, prev) : level.delta;
    maxAbsDelta = Math.max(maxAbsDelta, Math.abs(signed));
  }
  const maxVol = candle.maxVolumeAtLevel || 1;
  const bgScale = heatmapOn ? 0.55 : 1;

  for (const level of candle.levels.values()) {
    const y = priceY(level.price);
    if (y + rowH < plotT || y > plotB) continue;
    const h = Math.max(1, rowH - (rowH >= 8 ? 2 : 1));
    const intensity = level.totalVolume / maxVol;
    const signedDelta = mode === "deltachange" ? levelDeltaChange(level, prev) : level.delta;

    if (clustered) {
      if (mode === "bidask" && cellW >= 8) {
        // Split cell: sell side (left) and buy side (right), each shaded by its own share.
        const half = cellW / 2;
        ctx.fillStyle = withAlpha(p.sell, (0.07 + 0.55 * (level.bidVolume / maxVol)) * bgScale);
        cell(ctx, cellX, y, half - 1, h);
        ctx.fillStyle = withAlpha(p.buy, (0.07 + 0.55 * (level.askVolume / maxVol)) * bgScale);
        cell(ctx, cellX + half + 1, y, half - 1, h);
      } else if (mode === "bidask") {
        const buyHeavy = level.askVolume >= level.bidVolume;
        ctx.fillStyle = withAlpha(buyHeavy ? p.buy : p.sell, (0.12 + 0.55 * intensity) * bgScale);
        cell(ctx, cellX, y, cellW, h);
      } else if (mode === "delta" || mode === "deltachange") {
        const t = maxAbsDelta ? Math.abs(signedDelta) / maxAbsDelta : 0;
        ctx.fillStyle = withAlpha(signedDelta >= 0 ? p.buy : p.sell, (0.07 + 0.6 * t) * bgScale);
        cell(ctx, cellX, y, cellW, h);
      } else {
        ctx.fillStyle = withAlpha(p.accent, (0.05 + 0.55 * intensity) * bgScale);
        cell(ctx, cellX, y, cellW, h);
      }
    } else if (mode === "bidask" && cellW >= 8) {
      // Profile: sell bars grow left from the candle, buy bars grow right.
      const half = cellW / 2;
      const bidW = level.bidVolume > 0 ? Math.max(1, (half - 1) * (level.bidVolume / maxVol)) : 0;
      const askW = level.askVolume > 0 ? Math.max(1, (half - 1) * (level.askVolume / maxVol)) : 0;
      if (bidW > 0) {
        ctx.fillStyle = withAlpha(p.sell, (0.12 + 0.55 * (level.bidVolume / maxVol)) * bgScale);
        cell(ctx, cellX + half - 1 - bidW, y, bidW, h);
      }
      if (askW > 0) {
        ctx.fillStyle = withAlpha(p.buy, (0.12 + 0.55 * (level.askVolume / maxVol)) * bgScale);
        cell(ctx, cellX + half + 1, y, askW, h);
      }
    } else {
      const signedMode = mode === "delta" || mode === "deltachange";
      const t = signedMode ? (maxAbsDelta ? Math.abs(signedDelta) / maxAbsDelta : 0) : intensity;
      const w = t > 0 ? Math.max(1, cellW * t) : 0;
      if (w > 0) {
        if (signedMode) ctx.fillStyle = withAlpha(signedDelta >= 0 ? p.buy : p.sell, (0.12 + 0.6 * t) * bgScale);
        else if (mode === "bidask") ctx.fillStyle = withAlpha(level.askVolume >= level.bidVolume ? p.buy : p.sell, (0.12 + 0.55 * intensity) * bgScale);
        else ctx.fillStyle = withAlpha(p.accent, (0.08 + 0.55 * intensity) * bgScale);
        cell(ctx, cellX, y, w, h);
      }
    }

    const imb = ind.imbalances ? imbalanceForLevel(candle, level, ind.imbalanceRatio, imbOpt, tickSize) : null;
    if (showText) {
      const ty = Math.round(y + rowH / 2);
      if (mode === "bidask") {
        const mid = Math.round(cellX + cellW / 2);
        const bidText = formatCompact(level.bidVolume);
        const askText = formatCompact(level.askVolume);
        ctx.font = monoFont(fontSize, 400);
        const half = cellW / 2 - 6;
        if (ctx.measureText(bidText).width <= half && ctx.measureText(askText).width <= half) {
          ctx.textAlign = "right";
          ctx.fillStyle = imb === "sell" ? (imbOpt.sellColor ?? p.sell) : p.textSecondary;
          ctx.font = monoFont(fontSize, imb === "sell" ? 700 : 400);
          ctx.fillText(bidText, mid - 4, ty);
          ctx.textAlign = "left";
          ctx.fillStyle = imb === "buy" ? (imbOpt.buyColor ?? p.buy) : p.textSecondary;
          ctx.font = monoFont(fontSize, imb === "buy" ? 700 : 400);
          ctx.fillText(askText, mid + 4, ty);
        }
      } else {
        const signedMode = mode === "delta" || mode === "deltachange";
        const value = signedMode ? signedDelta : level.totalVolume;
        const text = signedMode ? formatSigned(value) : formatCompact(value);
        ctx.font = monoFont(fontSize, intensity > 0.7 ? 600 : 400);
        if (ctx.measureText(text).width <= cellW - 4) {
          ctx.textAlign = "center";
          ctx.fillStyle = signedMode ? (signedDelta >= 0 ? p.buy : p.sell) : intensity > 0.7 ? p.text : p.textSecondary;
          ctx.fillText(text, Math.round(cellX + cellW / 2), ty);
        }
      }
    }

    if (ind.candlePoc && level.totalVolume === candle.maxVolumeAtLevel && level.totalVolume > 0) {
      ctx.strokeStyle = ind.candlePocColor ?? DEFAULT_CANDLE_POC_COLOR;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.roundRect(cellX + 0.5, y + 0.5, Math.max(1, cellW - 1), h - 1, Math.min(3, h / 2));
      ctx.stroke();
    }
  }

  if (drawStrip && ind.ohlcStrip) drawOhlcStrip(ctx, candle, x, colW, rowH, priceY, mode, p);
}

function candleBuySell(candle: FootprintCandle): { buy: number; sell: number } {
  let buy = 0;
  let sell = 0;
  for (const level of candle.levels.values()) {
    buy += level.askVolume;
    sell += level.bidVolume;
  }
  return { buy, sell };
}

/**
 * Draw Delta / Cum Δ above each candle and Total Sell / Total Buy below it,
 * shared by both Cluster and Profile views.
 */
function drawCandleFooter(
  ctx: CanvasRenderingContext2D,
  candle: FootprintCandle,
  x: number,
  colW: number,
  rowH: number,
  priceY: (price: number) => number,
  plotT: number,
  plotB: number,
  topReserve: number,
  labelFont: number,
  valueFont: number,
  p: Palette
) {
  if (colW < 40 || !Number.isFinite(candle.high) || !Number.isFinite(candle.low)) return;
  const maxHalfW = colW / 2 - 3;
  const { buy, sell } = candleBuySell(candle);

  const pickValue = (text2: string, text1: string): string | null => {
    ctx.font = monoFont(valueFont, 700);
    if (ctx.measureText(text2).width <= maxHalfW) return text2;
    if (ctx.measureText(text1).width <= maxHalfW) return text1;
    return null;
  };
  const pickLabel = (full: string, short: string): string => {
    ctx.font = monoFont(labelFont, 500);
    return ctx.measureText(full).width <= maxHalfW ? full : short;
  };

  const deltaVal = pickValue(formatSigned(candle.delta, 2), formatSigned(candle.delta, 1));
  const cvdVal = pickValue(formatSigned(candle.cumulativeDelta, 2), formatSigned(candle.cumulativeDelta, 1));
  const sellVal = pickValue(formatCompact(sell, 2), formatCompact(sell, 1));
  const buyVal = pickValue(formatCompact(buy, 2), formatCompact(buy, 1));
  const showTop = deltaVal !== null && cvdVal !== null;
  const showBot = sellVal !== null && buyVal !== null;
  if (!showTop && !showBot) return;

  const highPrice = candle.sortedPrices.length
    ? Math.max(candle.high, candle.sortedPrices[candle.sortedPrices.length - 1])
    : candle.high;
  const lowPrice = candle.sortedPrices.length
    ? Math.min(candle.low, candle.sortedPrices[0])
    : candle.low;
  const candleTopY = priceY(highPrice);
  const candleBotY = priceY(lowPrice) + rowH;
  const padY = Math.max(2, Math.round(valueFont * 0.2));
  const lineGap = Math.max(1, Math.round(valueFont * 0.1));
  const blockH = labelFont + lineGap + valueFont + padY * 2;
  const edgeGap = Math.max(4, Math.round(valueFont * 0.3));
  const leftCx = x + colW * 0.25;
  const rightCx = x + colW * 0.75;

  const drawPair = (
    topY: number,
    leftLabel: string,
    leftValue: string,
    leftColor: string,
    rightLabel: string,
    rightValue: string,
    rightColor: string
  ) => {
    ctx.fillStyle = withAlpha(p.bgPanel, 0.78);
  ctx.beginPath();
    ctx.roundRect(x + 2, topY, colW - 4, blockH, 3);
  ctx.fill();

    const labelY = topY + padY + labelFont / 2;
    const valueY = topY + padY + labelFont + lineGap + valueFont / 2;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.font = monoFont(labelFont, 500);
    ctx.fillStyle = p.textSecondary;
    ctx.fillText(leftLabel, leftCx, labelY);
    ctx.fillText(rightLabel, rightCx, labelY);

    ctx.font = monoFont(valueFont, 700);
    ctx.fillStyle = leftColor;
    ctx.fillText(leftValue, leftCx, valueY);
    ctx.fillStyle = rightColor;
    ctx.fillText(rightValue, rightCx, valueY);
  };

  if (showTop) {
    const topBlockY = candleTopY - edgeGap - blockH;
    if (topBlockY >= plotT + topReserve && topBlockY + blockH <= plotB) {
      drawPair(
        topBlockY,
        pickLabel("Delta", "Δ"),
        deltaVal,
        candle.delta >= 0 ? p.buy : p.sell,
        pickLabel("Cum Δ", "CVD"),
        cvdVal,
        candle.cumulativeDelta >= 0 ? p.buy : p.sell
      );
    }
  }

  if (showBot) {
    const botBlockY = candleBotY + edgeGap;
    if (botBlockY >= plotT && botBlockY + blockH <= plotB) {
      drawPair(
        botBlockY,
        pickLabel("Total Sell", "Sell"),
        sellVal,
        p.sell,
        pickLabel("Total Buy", "Buy"),
        buyVal,
        p.buy
      );
    }
  }
}

function drawSummary(
  ctx: CanvasRenderingContext2D,
  candle: FootprintCandle,
  prev: FootprintCandle | undefined,
  x: number,
  colW: number,
  top: number,
  p: Palette,
  ind: IndicatorSettings,
  fontSize = 10
) {
  const pad = 6;
  const deltaPct = candle.volume ? candle.delta / candle.volume : 0;
  const change = candleDeltaChange(candle, prev);
  const rows: { text: string; color: string; bg?: string }[] = [];
  if (ind.summaryRows) {
    rows.push(
      { text: formatCompact(candle.volume), color: p.textSecondary },
      {
        text: formatSigned(candle.delta),
        color: candle.delta >= 0 ? p.buy : p.sell,
        bg: withAlpha(candle.delta >= 0 ? p.buy : p.sell, 0.08 + Math.min(0.35, Math.abs(deltaPct))),
      },
      { text: formatSigned(candle.cumulativeDelta), color: candle.cumulativeDelta >= 0 ? p.buy : p.sell },
      { text: candle.tradeCount.toLocaleString(), color: p.textMuted }
    );
  }
  if (ind.deltaChange) {
    rows.push({
      text: formatSigned(change),
      color: change >= 0 ? p.buy : p.sell,
      bg: withAlpha(change >= 0 ? p.buy : p.sell, 0.08 + Math.min(0.35, Math.abs(change) / Math.max(1, Math.abs(candle.delta) + Math.abs(prev?.delta ?? 0)))),
    });
  }
  ctx.font = monoFont(fontSize, 500);
  ctx.textAlign = "right";
  rows.forEach((row, i) => {
    const y = top + 1 + i * SUMMARY_ROW_H;
    if (row.bg && colW > 6) {
      ctx.fillStyle = row.bg;
      cell(ctx, x + 3, y + 1, colW - 6, SUMMARY_ROW_H - 2);
    }
    if (ctx.measureText(row.text).width > colW - pad * 2) return;
    ctx.fillStyle = row.color;
    ctx.fillText(row.text, x + colW - pad, y + SUMMARY_ROW_H / 2);
  });
}

function drawProfile(
  ctx: CanvasRenderingContext2D,
  profile: VolumeProfile | null,
  width: number,
  plotT: number,
  plotB: number,
  summaryH: number,
  rowH: number,
  priceY: (price: number) => number,
  p: Palette,
  pocColor: string
) {
  ctx.fillStyle = p.bgPanel;
  ctx.fillRect(0, 0, width, plotB + summaryH);
  ctx.fillStyle = p.borderMuted;
  ctx.fillRect(width - 1, HEADER_H, 1, plotB - HEADER_H);
  ctx.font = monoFont(9, 600);
  ctx.textAlign = "left";
  ctx.fillStyle = p.textMuted;
  ctx.fillText("SESSION VP", 8, HEADER_H / 2 + 1);
  if (!profile || !profile.levels.length) return;

  const max = Math.max(...profile.levels.map((l) => l.totalVolume)) || 1;
  const barMax = width - 10;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, plotT, width, plotB - plotT);
  ctx.clip();
  for (const level of profile.levels) {
    const y = priceY(level.price);
    if (y + rowH < plotT || y > plotB) continue;
    const inValue = level.price <= profile.vah && level.price >= profile.val;
    const alpha = inValue ? 0.75 : 0.35;
    const h = Math.max(1, rowH - (rowH > 6 ? 1 : 0));
    const sellW = (level.bidVolume / max) * barMax;
    const buyW = (level.askVolume / max) * barMax;
    if (level.isPOC) {
      ctx.fillStyle = pocColor;
      cell(ctx, 6, y, sellW + buyW, h);
    } else {
      ctx.fillStyle = withAlpha(p.sell, alpha);
      cell(ctx, 6, y, sellW, h);
      ctx.fillStyle = withAlpha(p.buy, alpha);
      cell(ctx, 6 + sellW + 1, y, buyW, h);
    }
  }
  ctx.restore();

  // Summary under the profile
  if (summaryH < 40) return;
  const total = profile.totalVolume || 1;
  const buyShare = profile.buyVolume / total;
  const y = plotB + 4;
  ctx.font = monoFont(9, 600);
  ctx.fillStyle = p.textMuted;
  ctx.fillText("BUY / SELL", 8, y + 6);
  ctx.fillStyle = withAlpha(p.buy, 0.9);
  cell(ctx, 8, y + 14, Math.max(0, (width - 16) * buyShare - 1), 5);
  ctx.fillStyle = withAlpha(p.sell, 0.9);
  cell(ctx, 8 + (width - 16) * buyShare + 1, y + 14, Math.max(0, (width - 16) * (1 - buyShare) - 1), 5);
  ctx.font = monoFont(10, 600);
  ctx.fillStyle = p.buy;
  ctx.fillText(`${(buyShare * 100).toFixed(0)}%`, 8, y + 32);
  ctx.textAlign = "right";
  ctx.fillStyle = p.sell;
  ctx.fillText(`${((1 - buyShare) * 100).toFixed(0)}%`, width - 8, y + 32);
  ctx.textAlign = "left";
  ctx.fillStyle = p.textSecondary;
  ctx.fillText(formatCompact(profile.totalVolume), 8, y + 48);
}
