"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { displaySymbol } from "@/lib/config/stocks";
import { useSessionStore } from "@/lib/session/SessionContext";
import { useUIStore } from "@/lib/store/uiStore";
import { useCanvas } from "@/hooks/useCanvas";
import { useMarketNow } from "@/hooks/useMarketNow";
import { Icon } from "@/components/ui/Icons";
import { formatCandleCountdown, priceDecimals } from "@/lib/format";
import { TIMEFRAME_MS, candleRemainingMs, createEmptyCandle } from "@/lib/engine/orderFlowEngine";
import { fetchOhlcKlines } from "@/lib/engine/history";
import { candleFromOhlc } from "@/lib/engine/ohlcHistory";
import { anchorScrollToMaxPrice, clampPriceScroll, followPriceScroll, horizontalPanBounds, normalizeWheelDelta, verticalPanPad } from "@/lib/engine/priceFollow";
import { computeSmcStructure } from "@/lib/engine/smc";
import { drawSmcStructure } from "@/lib/render/smcRenderer";
import {
  AXIS_DRAG_SCALE,
  AXIS_W,
  COL_W,
  DRAG_THRESHOLD,
  HEADER_H,
  RIGHT_PAD,
  ROW_H,
  ZOOM_STEP,
  candleIndexAt,
  clampTo,
  computePriceBounds,
  fitVisiblePriceView,
  drawCandlestick,
  drawChartGrid,
  drawCrosshair,
  drawLastPriceLine,
  drawPriceAxis,
  drawTimeAxisHeader,
  nearLiveEdge,
  resampleCandles,
  wheelZoomFactor,
  type ChartDragState,
  type ChartLayout,
  type ChartView,
  type ChartZone,
} from "@/lib/render/priceChart";
import { TIMEFRAME_OPTIONS, type Timeframe } from "@/lib/types/market";

/**
 * Plain Candlestick + optional SMC pane shown alongside Footprint in Split View.
 * Shares the exact same MarketSession (symbol, live stream, crosshair sync) with
 * zero duplicate WebSocket connections.
 */
export default function SplitCandlestickPane() {
  const symbol = useSessionStore((s) => s.symbol);
  const venue = useSessionStore((s) => s.venue);
  const marketType = useSessionStore((s) => s.marketType);
  const candles = useSessionStore((s) => s.candles);
  const currentCandle = useSessionStore((s) => s.currentCandle);
  const ticker = useSessionStore((s) => s.ticker);
  const tickSize = useSessionStore((s) => s.tickSize);
  const mainTimeframe = useSessionStore((s) => s.timeframe);
  const replaying = useSessionStore((s) => s.replay !== null);
  const crosshairTime = useSessionStore((s) => s.crosshairTime);
  const crosshairPrice = useSessionStore((s) => s.crosshairPrice);
  const setCrosshair = useSessionStore((s) => s.setCrosshair);

  const ind = useUIStore((s) => s.indicators);
  const candleStyle = useUIStore((s) => s.candleStyle);
  const smcSettings = useUIStore((s) => s.smc);
  const syncCrosshair = useUIStore((s) => s.splitSyncCrosshair);
  const syncInterval = useUIStore((s) => s.splitSyncInterval);
  const setSyncInterval = useUIStore((s) => s.setSplitSyncInterval);
  const customTf = useUIStore((s) => s.splitCandleTimeframe);
  const setCustomTf = useUIStore((s) => s.setSplitCandleTimeframe);
  const historyCandles = useUIStore((s) => s.historyCandles);

  const effectiveTf: Timeframe = syncInterval ? mainTimeframe : (customTf ?? mainTimeframe);
  const useOwnData = !syncInterval && effectiveTf !== mainTimeframe && marketType !== "forex" && !replaying;
  const [ownCandles, setOwnCandles] = useState<typeof candles>([]);
  const [ownLoadedKey, setOwnLoadedKey] = useState("");
  const [ownLoadedScope, setOwnLoadedScope] = useState("");
  const ownScopeKey = `${symbol}|${marketType}|${effectiveTf}|${venue}`;
  const ownRequestKey = `${ownScopeKey}|${historyCandles}`;
  const ownLoading = useOwnData && ownLoadedKey !== ownRequestKey;
  const now = useMarketNow(250);
  const countdown = now > 0 ? formatCandleCountdown(candleRemainingMs(now, effectiveTf)) : "--:--";

  // Load independent OHLC history in the background for the split Candlestick pane when it uses a different interval,
  // and keep it automatically updated every 30s / on tab focus.
  useEffect(() => {
    if (!useOwnData || !symbol) return;
    const controller = new AbortController();
    let cancelled = false;
    const sourceVenue = venue === "all-perps" || venue === "all-spot" ? undefined : venue;
    const run = () => {
      fetchOhlcKlines(symbol, marketType, effectiveTf, Date.now(), Math.min(1000, historyCandles), controller.signal, sourceVenue)
        .then((bars) => {
          if (cancelled) return;
          if (bars.length > 0) {
            const converted = bars
              .sort((a, b) => a.openTime - b.openTime)
              .map((bar, idx) => ({
                ...candleFromOhlc(bar, effectiveTf),
                complete: idx < bars.length - 1,
              }));
            setOwnCandles(converted);
            setOwnLoadedScope(ownScopeKey);
          }
          setOwnLoadedKey(ownRequestKey);
        })
        .catch(() => {
          // Keep existing candles visible if a background refresh fails.
          if (!cancelled) setOwnLoadedKey(ownRequestKey);
        });
    };
    run();
    const onTick = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      run();
    };
    const id = window.setInterval(onTick, 30_000);
    document.addEventListener("visibilitychange", onTick);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onTick);
      controller.abort();
    };
  }, [useOwnData, symbol, marketType, effectiveTf, historyCandles, venue, ownRequestKey, ownScopeKey]);

  const rawCandles = useMemo(
    () => (currentCandle ? [...candles, currentCandle] : candles),
    [candles, currentCandle]
  );

  // Merge live ticker price into the pane's independent forming candle when loaded.
  const allCandles = useMemo(() => {
    if (!useOwnData) {
      return syncInterval || effectiveTf === mainTimeframe ? rawCandles : resampleCandles(rawCandles, effectiveTf);
    }
    if (ownCandles.length === 0 || ownLoadedScope !== ownScopeKey) return resampleCandles(rawCandles, effectiveTf);
    const livePx = ticker?.price ?? rawCandles[rawCandles.length - 1]?.close;
    if (!(livePx && livePx > 0) || !(now > 0)) return ownCandles;
    const bucketMs = TIMEFRAME_MS[effectiveTf];
    const bucketOpen = Math.floor(now / bucketMs) * bucketMs;
    const last = ownCandles[ownCandles.length - 1];
    if (last.openTime === bucketOpen) {
      return [
        ...ownCandles.slice(0, -1),
        {
          ...last,
          high: Math.max(last.high, livePx),
          low: Math.min(last.low, livePx),
          close: livePx,
          complete: false,
        },
      ];
    }
    if (bucketOpen > last.openTime) {
      return [
        ...ownCandles.slice(0, -1),
        { ...last, complete: true },
        {
          ...createEmptyCandle(bucketOpen, effectiveTf),
          open: last.close,
          high: Math.max(last.close, livePx),
          low: Math.min(last.close, livePx),
          close: livePx,
          complete: false,
          ohlcOnly: true,
        },
      ];
    }
    return ownCandles;
  }, [useOwnData, syncInterval, effectiveTf, mainTimeframe, rawCandles, ownCandles, ownLoadedScope, ownScopeKey, ticker?.price, now]);

  const smcBarSig = useMemo(() => {
    if (!smcSettings.enabled || allCandles.length < 6) return "";
    const n = allCandles.length;
    const refIdx = smcSettings.closedBarsOnly && !smcSettings.showPredictionCandle ? n - 2 : n - 1;
    const first = allCandles[0];
    const ref = allCandles[refIdx];
    return `${n}|${first.openTime}|${ref.openTime}|${ref.high}|${ref.low}|${ref.close}|${ref.volume ?? 0}`;
  }, [allCandles, smcSettings.enabled, smcSettings.closedBarsOnly, smcSettings.showPredictionCandle]);

  const smcResult = useMemo(
    () => (smcBarSig ? computeSmcStructure(allCandles, smcSettings) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [smcBarSig, smcSettings]
  );

  const viewRef = useRef<ChartView>({
    scrollX: 0,
    scrollY: 0,
    rowH: ROW_H.initial,
    colW: 14,
    followX: true,
    followY: true,
    maxScrollX: 0,
    ladderMax: Number.NaN,
  });
  const mouseRef = useRef<{ x: number; y: number } | null>(null);
  const dragRef = useRef<ChartDragState | null>(null);
  const zoneRef = useRef<ChartZone>("pan");
  const layoutRef = useRef<ChartLayout | null>(null);
  const autoFitKeyRef = useRef("");
  const decimals = priceDecimals(tickSize, ticker?.price);

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, W: number, H: number, p: Parameters<typeof drawCandlestick>[6]) => {
      const view = viewRef.current;
      ctx.fillStyle = p.bgPanel;
      ctx.fillRect(0, 0, W, H);
      layoutRef.current = null;
      if (allCandles.length === 0) {
        view.ladderMax = Number.NaN;
        return;
      }

      const tick = tickSize;
      const bounds = computePriceBounds(allCandles);
      if (!bounds) return;
      const { maxPrice, minPrice } = bounds;
      const rows = Math.round((maxPrice - minPrice) / tick) + 1;
      const plotL = 0;
      const plotR = W - AXIS_W;
      const plotT = HEADER_H;
      const plotB = H;
      const plotW = plotR - plotL;
      const plotH = plotB - plotT;

      // Auto-fit a clean visible view whenever the pane's symbol or interval first loads (or after Reset).
      const fitKey = `${symbol}|${effectiveTf}|${allCandles.length >= 20 ? "hist" : "init"}`;
      if (autoFitKeyRef.current !== fitKey && plotH > 40 && plotW > 40) {
        autoFitKeyRef.current = fitKey;
        view.colW = 14;
        view.followX = true;
        view.followY = true;
        view.scrollX = 0;
        const pad = Math.min(Math.round(plotW * 0.45), Math.max(RIGHT_PAD, Math.round(view.colW * 5)));
        const approxStart = Math.max(0, Math.floor(allCandles.length - (plotW - pad) / view.colW));
        const fit = fitVisiblePriceView(allCandles, approxStart, maxPrice, tick, plotH);
        if (fit) {
          view.rowH = fit.rowH;
          view.scrollY = fit.scrollY;
          view.ladderMax = maxPrice;
        }
      }

      const { rowH, colW } = view;
      const totalH = rows * rowH;

      const rightPad = Math.min(Math.round(plotW * 0.45), Math.max(RIGHT_PAD, Math.round(colW * 5)));
      const { minScrollX, maxScrollX: panMaxScrollX, historyMaxScrollX } = horizontalPanBounds(allCandles.length, colW, plotW, rightPad);
      view.maxScrollX = historyMaxScrollX;
      if (view.followX) view.scrollX = 0;
      view.scrollX = Math.min(Math.max(minScrollX, view.scrollX), panMaxScrollX);

      const lastCandle = allCandles[allCandles.length - 1];
      const lastPrice = ticker?.price ?? lastCandle.close;
      view.scrollY = anchorScrollToMaxPrice(view.scrollY, view.ladderMax, maxPrice, tick, rowH);
      view.ladderMax = maxPrice;
      if (view.followY) {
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

      const colX = (index: number) => plotR - rightPad - (allCandles.length - index) * colW + view.scrollX;
      const priceY = (price: number) => plotT + ((maxPrice - price) / tick) * rowH - view.scrollY;
      const yPrice = (y: number) => maxPrice - Math.floor((y - plotT + view.scrollY) / rowH) * tick;
      layoutRef.current = { W, H, profileW: 0, plotL, plotR, plotT, plotB, maxPrice, minPrice, tick, rows, rightPad, colX, priceY, yPrice };

      const viewFirstRow = Math.floor(view.scrollY / rowH);
      const viewLastRow = Math.ceil((view.scrollY + plotH) / rowH);
      const startIndex = Math.max(0, Math.floor((plotL - colX(0)) / colW) - 1);

      ctx.save();
      ctx.beginPath();
      ctx.rect(plotL, plotT, plotW, plotH);
      ctx.clip();

      if (ind.backgroundGrid) {
        drawChartGrid(ctx, { plotL, plotR, plotT, plotB, rowH, scrollY: view.scrollY, viewFirstRow, viewLastRow, originX: colX(allCandles.length), p });
      }

      for (let ci = startIndex; ci < allCandles.length; ci++) {
        const candle = allCandles[ci];
        const x = colX(ci);
        if (x > plotR) break;
        if (x + colW < plotL) continue;
        if (!candle.ohlcOnly && candle.tradeCount === 0) continue;
        if (candle.ohlcOnly && !(candle.open > 0)) continue;
        drawCandlestick(ctx, candle, x, colW, rowH, priceY, p, candleStyle);
      }

      if (smcSettings.enabled && smcResult) {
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

      const lastY = priceY(lastPrice) + rowH / 2;
      const up = lastPrice >= (lastCandle.open || lastPrice);
      if (ind.lastPrice) drawLastPriceLine(ctx, plotL, plotR, lastY, up, p);

      // Prefer local pointer crosshair; otherwise mirror the synced crosshair from Footprint.
      let chMouse = mouseRef.current;
      if (!chMouse && syncCrosshair && crosshairTime !== null) {
        const ci = candleIndexAt(allCandles, crosshairTime);
        const cx = ci >= 0 ? colX(ci) + colW / 2 : -1;
        const cy = crosshairPrice !== null ? priceY(crosshairPrice) + rowH / 2 : -1;
        if (cx >= plotL && cx <= plotR && cy >= plotT && cy <= plotB) chMouse = { x: cx, y: cy };
      }
      const inPlot = Boolean(chMouse && chMouse.x >= plotL && chMouse.x <= plotR && chMouse.y >= plotT && chMouse.y <= plotB && !dragRef.current);
      if (inPlot && chMouse) drawCrosshair(ctx, chMouse, plotL, plotR, plotT, plotB, p);
      ctx.restore();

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
        summaryH: 0,
        timeframe: effectiveTf,
        highlightTime: (dragRef.current?.kind ?? zoneRef.current) === "time",
        ind,
        p,
      });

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
        mouse: inPlot && chMouse ? chMouse : null,
        ind,
        p,
      });
    },
    [allCandles, symbol, tickSize, ticker, ind, candleStyle, smcSettings, smcResult, effectiveTf, decimals, countdown, syncCrosshair, crosshairTime, crosshairPrice]
  );

  const { containerRef, canvasRef, redraw } = useCanvas(draw);

  const zoomTimeAt = useCallback((factor: number, anchorX: number | null) => {
    const view = viewRef.current;
    const layout = layoutRef.current;
    const prev = view.colW;
    const next = clampTo(prev * factor, COL_W);
    if (next === prev) return;
    if (!layout || view.followX || anchorX == null) {
      view.scrollX *= next / prev;
      view.colW = next;
      return;
    }
    const right = layout.plotR - (layout.rightPad ?? RIGHT_PAD);
    const anchor = right + view.scrollX - anchorX;
    view.colW = next;
    view.scrollX = anchorX - right + anchor * (next / prev);
  }, []);

  const zoomPriceAt = useCallback((factor: number, anchorY: number | null) => {
    const view = viewRef.current;
    const layout = layoutRef.current;
    const prev = view.rowH;
    const next = clampTo(prev * factor, ROW_H);
    if (next === prev) return;
    if (!layout || anchorY == null) {
      view.rowH = next;
      return;
    }
    const row = (anchorY - layout.plotT + view.scrollY) / prev;
    view.rowH = next;
    view.scrollY = row * next - (anchorY - layout.plotT);
    view.followY = false;
  }, []);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const layout = layoutRef.current;
      const rect = host.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const zone: ChartZone = layout ? (x >= layout.plotR ? "price" : y < layout.plotT ? "time" : "pan") : "pan";
      const dy = normalizeWheelDelta(e.deltaY, e.deltaMode, rect.height);
      const dx = normalizeWheelDelta(e.deltaX, e.deltaMode, rect.width);
      // Shift+wheel or horizontal trackpad swipe pans; plain wheel zooms in/out like FootprintChart.
      if (e.shiftKey || Math.abs(dx) > Math.abs(dy)) {
        const view = viewRef.current;
        const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
        view.scrollX -= delta;
        view.followX = nearLiveEdge(view.scrollX);
        redraw();
        return;
      }
      if (dy === 0) return;
      const factor = wheelZoomFactor(dy);
      if (zone === "price" || e.altKey) {
        zoomPriceAt(factor, y);
      } else if (zone === "time") {
        zoomTimeAt(factor, viewRef.current.followX ? null : x);
      } else {
        zoomTimeAt(factor, viewRef.current.followX ? null : x);
        zoomPriceAt(factor, y);
      }
      redraw();
    };
    host.addEventListener("wheel", onWheel, { passive: false });
    return () => host.removeEventListener("wheel", onWheel);
  }, [containerRef, redraw, zoomPriceAt, zoomTimeAt]);

  const zoneAt = (x: number, y: number): ChartZone => {
    const layout = layoutRef.current;
    if (!layout) return "pan";
    if (x >= layout.plotR) return "price";
    if (y < layout.plotT) return "time";
    return "pan";
  };

  const resetView = () => {
    const view = viewRef.current;
    view.followX = true;
    view.followY = true;
    view.scrollX = 0;
    redraw();
  };

  const zoomChart = (factor: number) => {
    const layout = layoutRef.current;
    const cx = layout ? (layout.plotL + layout.plotR) / 2 : null;
    const cy = layout ? (layout.plotT + layout.plotB) / 2 : null;
    zoomTimeAt(factor, cx);
    zoomPriceAt(factor, cy);
    redraw();
  };

  const resetChart = () => {
    autoFitKeyRef.current = "";
    const view = viewRef.current;
    view.colW = 14;
    view.rowH = ROW_H.initial;
    view.followX = true;
    view.followY = true;
    view.scrollX = 0;
    redraw();
  };

  return (
    <div
      ref={containerRef}
      className="canvas-host split-pane"
      onMouseDown={(e) => {
        if (e.button === 1) e.preventDefault();
      }}
      onPointerDown={(e) => {
        if (e.button !== 0 && e.button !== 1) return;
        const rect = containerRef.current!.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const view = viewRef.current;
        const layout = layoutRef.current;
        const zone = e.button === 1 ? "pan" : zoneAt(x, y);
        e.currentTarget.setPointerCapture(e.pointerId);
        if (zone === "price" && layout) {
          const plotH = layout.plotB - layout.plotT;
          dragRef.current = { kind: "price", x, y, rowH: view.rowH, centerRow: (view.scrollY + plotH / 2) / view.rowH, plotH, ladderMax: view.ladderMax, moved: false };
        } else if (zone === "time") {
          dragRef.current = { kind: "time", x, y, colW: view.colW, scrollX: view.scrollX, moved: false };
        } else {
          dragRef.current = { kind: "pan", x, y, scrollX: view.scrollX, scrollY: view.scrollY, ladderMax: view.ladderMax, moved: false };
        }
      }}
      onPointerUp={(e) => {
        dragRef.current = null;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onPointerCancel={() => {
        dragRef.current = null;
      }}
      onPointerMove={(e) => {
        const rect = containerRef.current!.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const drag = dragRef.current;
        const view = viewRef.current;
        if (drag) {
          if (Math.hypot(x - drag.x, y - drag.y) > DRAG_THRESHOLD) drag.moved = true;
          if (drag.kind === "pan") {
            const dy = Number.isFinite(drag.ladderMax) && Number.isFinite(view.ladderMax) ? ((view.ladderMax - drag.ladderMax) / (layoutRef.current?.tick || 1)) * view.rowH : 0;
            view.scrollX = drag.scrollX + (x - drag.x);
            view.scrollY = drag.scrollY - (y - drag.y) + dy;
            view.followX = nearLiveEdge(view.scrollX);
            view.followY = false;
          } else if (drag.kind === "price") {
            view.rowH = clampTo(drag.rowH * Math.exp(-(y - drag.y) / AXIS_DRAG_SCALE), ROW_H);
            const dy = Number.isFinite(drag.ladderMax) && Number.isFinite(view.ladderMax) ? (view.ladderMax - drag.ladderMax) / (layoutRef.current?.tick || 1) : 0;
            view.scrollY = (drag.centerRow + dy) * view.rowH - drag.plotH / 2;
            view.followY = false;
          } else {
            view.colW = clampTo(drag.colW * Math.exp((x - drag.x) / AXIS_DRAG_SCALE), COL_W);
          }
          redraw();
          return;
        }
        const z = zoneAt(x, y);
        zoneRef.current = z;
        containerRef.current!.style.cursor = z === "price" ? "ns-resize" : z === "time" ? "ew-resize" : "crosshair";
        mouseRef.current = { x, y };
        const layout = layoutRef.current;
        if (syncCrosshair && layout && x < layout.plotR && y >= layout.plotT && y <= layout.plotB && allCandles.length) {
          const ci = Math.min(allCandles.length - 1, Math.max(0, Math.floor((x - layout.colX(0)) / view.colW)));
          const price = layout.yPrice(y);
          const c = allCandles[ci];
          if (c) setCrosshair(c.openTime, price);
        }
        redraw();
      }}
      onPointerLeave={() => {
        if (dragRef.current) return;
        mouseRef.current = null;
        if (syncCrosshair) setCrosshair(null, null);
        redraw();
      }}
      onDoubleClick={(e) => {
        const rect = containerRef.current!.getBoundingClientRect();
        const z = zoneAt(e.clientX - rect.left, e.clientY - rect.top);
        if (z === "price") {
          viewRef.current.rowH = ROW_H.initial;
          viewRef.current.followY = true;
        } else if (z === "time") {
          viewRef.current.colW = Math.max(8, Math.round(COL_W.initial / (ZOOM_STEP * 6)));
        } else resetView();
        redraw();
      }}
    >
      <canvas ref={canvasRef} />
      <div
        className="split-pane-header"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerMove={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <div className="split-pane-badge">
          <span>Candles · {displaySymbol(symbol)}</span>
          <select
            aria-label="Split candlestick interval"
            value={effectiveTf}
            onChange={(e) => {
              const nextTf = e.target.value as Timeframe;
              setCustomTf(nextTf);
              if (nextTf !== mainTimeframe && syncInterval) setSyncInterval(false);
            }}
          >
            {TIMEFRAME_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <button
            type="button"
            className={`split-pane-btn ${syncInterval ? "is-active" : ""}`}
            title={syncInterval ? "Synced with Footprint interval (click to detach)" : "Independent interval (click to sync with Footprint)"}
            onClick={() => {
              const next = !syncInterval;
              setSyncInterval(next);
              if (next) setCustomTf(mainTimeframe);
            }}
          >
            {syncInterval ? "Sync" : "Indep"}
          </button>
          <span className="split-pane-tf">{allCandles.length} bars</span>
          {smcSettings.enabled && smcResult && (
            <span className="split-pane-smc">SMC {smcResult.externalTrend}</span>
          )}
        </div>
      </div>
      {allCandles.length > 0 && ownLoading && (
        <div className="history-chip">
          {ownCandles.length === 0 ? "Loading history…" : "Refreshing latest…"}
        </div>
      )}
      {allCandles.length > 0 && (
        <div
          className="chart-controls"
          style={{ bottom: 10 }}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="chart-control"
            title="Zoom in candles"
            aria-label="Zoom in candles"
            onClick={() => zoomChart(ZOOM_STEP)}
          >
            <Icon.ZoomIn />
          </button>
          <button
            type="button"
            className="chart-control"
            title="Zoom out candles"
            aria-label="Zoom out candles"
            onClick={() => zoomChart(1 / ZOOM_STEP)}
          >
            <Icon.ZoomOut />
          </button>
          <button
            type="button"
            className="chart-control"
            title="Reset candles zoom and follow live"
            aria-label="Reset candles chart"
            onClick={resetChart}
          >
            <Icon.Restart />
          </button>
        </div>
      )}
    </div>
  );
}
