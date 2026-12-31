"use client";

import React from "react";
import { displaySymbol } from "@/lib/config/stocks";
import { Icon } from "@/components/ui/Icons";
import type { ChartPaneView, SplitDirection } from "@/lib/engine/chartLayout";
import { TIMEFRAME_OPTIONS, type Timeframe } from "@/lib/types/market";

export interface ChartPaneBadgeProps {
  symbol: string;
  view: ChartPaneView;
  effectiveTf: Timeframe;
  mainTimeframe: Timeframe;
  isSyncedTf: boolean;
  barCount: number;
  disabledTf?: boolean;
  canSplit: boolean;
  canClose: boolean;
  ohlcNote?: boolean;
  smcTrend?: string | null;
  focused?: boolean;
  onFocus?: () => void;
  onChangeView: (view: ChartPaneView) => void;
  onChangeTimeframe: (tf: Timeframe | null) => void;
  onSplit: (direction: SplitDirection) => void;
  onClose: () => void;
}

const VIEW_LABELS: Record<ChartPaneView, string> = {
  cluster: "Cluster",
  profile: "Profile",
  candle: "Candles",
};

/**
 * Shared floating badge for every pane in a split/stack layout:
 * - Switch any pane between Cluster, Profile, and Candles
 * - Choose an independent interval or sync with the main session timeframe
 * - Split side-by-side, Stack top/bottom, or Close any pane
 */
export default function ChartPaneBadge({
  symbol,
  view,
  effectiveTf,
  mainTimeframe,
  isSyncedTf,
  barCount,
  disabledTf = false,
  canSplit,
  canClose,
  ohlcNote = false,
  smcTrend = null,
  focused = false,
  onFocus,
  onChangeView,
  onChangeTimeframe,
  onSplit,
  onClose,
}: ChartPaneBadgeProps) {
  return (
    <div
      className="split-pane-header"
      onPointerDown={(e) => {
        onFocus?.();
        e.stopPropagation();
      }}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div className={`split-pane-badge ${focused ? "is-focused" : ""}`}>
        {focused && <span className="split-pane-dot" title="Active pane (toolbar menus edit this pane)" />}
        <span>{displaySymbol(symbol)}</span>
        <select
          aria-label="Chart pane type"
          title="Switch this pane between Cluster, Profile, or Candles"
          value={view}
          onChange={(e) => onChangeView(e.target.value as ChartPaneView)}
        >
          {(["cluster", "profile", "candle"] as const).map((v) => (
            <option key={v} value={v}>{VIEW_LABELS[v]}</option>
          ))}
        </select>
        <select
          aria-label="Chart pane interval"
          value={effectiveTf}
          disabled={disabledTf}
          onChange={(e) => {
            const next = e.target.value as Timeframe;
            onChangeTimeframe(next === mainTimeframe ? null : next);
          }}
        >
          {TIMEFRAME_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        {!isSyncedTf && !disabledTf && (
          <button
            type="button"
            className="split-pane-btn"
            title={`Follow main ${mainTimeframe} interval`}
            onClick={() => onChangeTimeframe(null)}
          >
            Sync
          </button>
        )}
        <span className="split-pane-tf">
          {barCount} bars{ohlcNote ? " · OHLC" : ""}
        </span>
        {smcTrend && <span className="split-pane-smc">SMC {smcTrend}</span>}
        <span className="split-pane-sep" />
        <button
          type="button"
          className="split-pane-btn is-icon"
          disabled={!canSplit}
          title={canSplit ? "Split this pane side by side" : "Maximum panes reached"}
          aria-label="Split pane side by side"
          onClick={() => onSplit("side")}
        >
          <Icon.SplitSide />
        </button>
        <button
          type="button"
          className="split-pane-btn is-icon"
          disabled={!canSplit}
          title={canSplit ? "Stack this pane top and bottom" : "Maximum panes reached"}
          aria-label="Stack pane top and bottom"
          onClick={() => onSplit("stack")}
        >
          <Icon.SplitStack />
        </button>
        {canClose && (
          <button
            type="button"
            className="split-pane-btn is-icon is-close"
            title="Close this pane"
            aria-label="Close pane"
            onClick={onClose}
          >
            <Icon.Close />
          </button>
        )}
      </div>
    </div>
  );
}
