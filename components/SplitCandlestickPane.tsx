"use client";

import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { displaySymbol } from "@/lib/config/stocks";
import { useSessionStore } from "@/lib/session/SessionContext";
import { selectPaneCandleStyle, selectPaneIndicators, selectPaneSmc, useUIStore } from "@/lib/store/uiStore";
import { useCanvas } from "@/hooks/useCanvas";
import { usePaneCandles } from "@/hooks/usePaneCandles";
import { Icon } from "@/components/ui/Icons";
import ChartPaneBadge from "@/components/ChartPaneBadge";
import { formatCandleCountdown, priceDecimals } from "@/lib/format";
import { candleRemainingMs } from "@/lib/engine/orderFlowEngine";
import type { ChartLeafNode, ChartPaneView, SplitDirection } from "@/lib/engine/chartLayout";
import { anchorScrollToMaxPrice, clampPriceScroll, followPriceScroll, horizontalPanBounds, includePricesInBounds, normalizeWheelDelta, verticalPanPad } from "@/lib/engine/priceFollow";
import { computeSmcStructure } from "@/lib/engine/smc";
import { drawSmcStructure } from "@/lib/render/smcRenderer";
import { drawChartWatermark } from "@/lib/render/chartWatermark";
import { chartOrderLabel, effectiveEntryPrice, getContractSize, getOrderPriceStep, getOrderTypeLabel, getPipSize, isOpenPositionStatus, isPendingStatus } from "@/lib/engine/chartOrders";
import { drawChartOrderOverlays, hitTestOrderOverlay, hitTestOrderZoneEdge, orderHitIsHandle, orderZoneBoxFromPixels, orderZoneMaxRight, type OrderHit, type OrderOverlayTarget, type OrderZoneRect, type OrderZoneResize } from "@/lib/render/chartOrderOverlay";
import { advanceOrderLevelDrag, orderTargetsWithDragPreview, type OrderLevelDrag } from "@/lib/render/orderLevelDrag";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";
import { commitPlacedHandle } from "@/lib/exchange/liveOrders";
import {
  AXIS_DRAG_SCALE,
  AXIS_W,
  COL_W,
  DRAG_THRESHOLD,
  HEADER_H,
  RIGHT_PAD,
  ROW_H,
  SmoothViewAnimator,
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
  wheelZoomFactor,
  type ChartDragState,
  type ChartLayout,
  type ChartView,
  type ChartZone,
  type PriceAxisTag,
} from "@/lib/render/priceChart";
import type { Timeframe } from "@/lib/types/market";

/**
 * Plain Candlestick + optional SMC pane used inside any split/stack layout node.
 * Shares the exact same MarketSession (symbol, live stream, crosshair sync) with
 * zero duplicate WebSocket connections.
 */
export default function SplitCandlestickPane({
  leaf,
  canSplit = false,
  canClose = false,
  expanded = false,
  focused = false,
  onFocus,
  onToggleExpand,
  onSplit,
  onClose,
  onUpdate,
}: {
  leaf: ChartLeafNode;
  canSplit?: boolean;
  canClose?: boolean;
  expanded?: boolean;
  focused?: boolean;
  onFocus?: () => void;
  onToggleExpand?: () => void;
  onSplit?: (direction: SplitDirection) => void;
  onClose?: () => void;
  onUpdate?: (patch: Partial<Pick<ChartLeafNode, "view" | "timeframe">>) => void;
}) {
  const symbol = useSessionStore((s) => s.symbol);
  const marketType = useSessionStore((s) => s.marketType);
  const ticker = useSessionStore((s) => s.ticker);
  const tickSize = useSessionStore((s) => s.tickSize);
  const mainTimeframe = useSessionStore((s) => s.timeframe);
  const historyStatus = useSessionStore((s) => s.historyStatus);
  const replaying = useSessionStore((s) => s.replay !== null);
  const crosshairTime = useSessionStore((s) => s.crosshairTime);
  const crosshairPrice = useSessionStore((s) => s.crosshairPrice);
  const setCrosshair = useSessionStore((s) => s.setCrosshair);

  const ind = useUIStore((s) => selectPaneIndicators(s, leaf.id));
  const candleStyle = useUIStore((s) => selectPaneCandleStyle(s, leaf.id));
  const smcSettings = useUIStore((s) => selectPaneSmc(s, leaf.id));
  const chartWatermark = useUIStore((s) => s.chartWatermark);
  const syncCrosshair = useUIStore((s) => s.splitSyncCrosshair);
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

  const { allCandles, effectiveTf, ownLoading, ownOhlcCount, now } = usePaneCandles(leaf.timeframe);
  const countdown = now > 0 ? formatCandleCountdown(candleRemainingMs(now, effectiveTf)) : "--:--";

  const orderPipSize = getPipSize(symbol, marketType, tickSize);
  const orderContractSize = getContractSize(symbol, marketType);
  const orderPriceStep = getOrderPriceStep(symbol, marketType, tickSize);

  const orderTargets = useMemo<OrderOverlayTarget[]>(() => {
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
  }, [chartOrders, symbol, selectedOrderId, orderPanelOpen, orderDraft, draftPreview, aggregatedBook, orderBook, ticker?.price, allCandles, orderPipSize, orderContractSize, pillDisplay]);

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
  const animatorRef = useRef<SmoothViewAnimator | null>(null);
  const getAnimator = useCallback(() => {
    if (!animatorRef.current) animatorRef.current = new SmoothViewAnimator();
    return animatorRef.current;
  }, []);
  const panVelRef = useRef<{ x: number; y: number; t: number; vx: number; vy: number } | null>(null);
  const mouseRef = useRef<{ x: number; y: number } | null>(null);
  const dragRef = useRef<ChartDragState | null>(null);
  const zoneRef = useRef<ChartZone>("pan");
  const layoutRef = useRef<ChartLayout | null>(null);
  const autoFitKeyRef = useRef("");
  const userInteractedRef = useRef(false);
  const autoFitHadHistRef = useRef(false);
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
      const drawnOrderTargets = orderTargetsWithDragPreview(orderTargets, orderDragRef.current);
      const orderPrices = drawnOrderTargets.flatMap((target) => [target.entryPrice, target.tpPrice, target.slPrice]);
      const { maxPrice, minPrice } = includePricesInBounds(bounds.maxPrice, bounds.minPrice, orderPrices, tick);
      const rows = Math.round((maxPrice - minPrice) / tick) + 1;
      const plotL = 0;
      const plotR = W - AXIS_W;
      const plotT = HEADER_H;
      const plotB = H;
      const plotW = plotR - plotL;
      const plotH = plotB - plotT;

      // Auto-fit a clean visible view whenever the pane's symbol or interval first loads (or after Reset).
      // Only re-fit once history arrives if the user has NOT scrolled, panned, or zoomed yet.
      const baseFitKey = `${symbol}|${effectiveTf}`;
      const hasHist = allCandles.length >= 20;
      const scopeChanged = autoFitKeyRef.current !== baseFitKey;
      const histArrived = !scopeChanged && !autoFitHadHistRef.current && hasHist && !userInteractedRef.current;
      if ((scopeChanged || histArrived) && plotH > 40 && plotW > 40) {
        autoFitKeyRef.current = baseFitKey;
        autoFitHadHistRef.current = hasHist;
        if (scopeChanged) userInteractedRef.current = false;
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
        animatorRef.current?.sync(view);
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

      drawChartWatermark(ctx, {
        plotL,
        plotR,
        plotT,
        plotB,
        settings: chartWatermark,
        script: displaySymbol(symbol),
        interval: effectiveTf,
        timestamp: now,
        p,
      });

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

      let orderAxisTags: PriceAxisTag[] = [];
      orderHitsRef.current = [];
      orderZoneRef.current = null;
      if (drawnOrderTargets.length) {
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
        mouse: inPlot && chMouse ? chMouse : null,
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
        extraTags: orderAxisTags,
      });
    },
    [allCandles, symbol, tickSize, ticker, ind, candleStyle, smcSettings, smcResult, effectiveTf, decimals, countdown, chartWatermark, now, syncCrosshair, crosshairTime, crosshairPrice, orderTargets, showZoneFill, zoneBox]
  );

  const { containerRef, canvasRef, redraw } = useCanvas(draw);

  useEffect(() => {
    return () => {
      animatorRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      userInteractedRef.current = true;
      const layout = layoutRef.current;
      const view = viewRef.current;
      const rect = host.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const zone: ChartZone = layout ? (x >= layout.plotR ? "price" : y < layout.plotT ? "time" : "pan") : "pan";
      const dy = normalizeWheelDelta(e.deltaY, e.deltaMode, rect.height);
      const dx = normalizeWheelDelta(e.deltaX, e.deltaMode, rect.width);
      const anim = getAnimator();
      // Shift+wheel or horizontal trackpad swipe pans; plain wheel zooms in/out like FootprintChart.
      if (e.shiftKey || Math.abs(dx) > Math.abs(dy)) {
        const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
        anim.pan(view, -delta, 0, redraw, 20);
        return;
      }
      if (dy === 0) return;
      const factor = wheelZoomFactor(dy);
      if (zone === "price" || e.altKey) {
        view.followY = false;
        anim.zoom(view, layout, { priceFactor: factor, anchorY: y }, redraw);
      } else if (zone === "time") {
        anim.zoom(view, layout, { timeFactor: factor, anchorX: view.followX ? null : x }, redraw);
      } else {
        view.followY = false;
        anim.zoom(view, layout, { timeFactor: factor, priceFactor: factor, anchorX: view.followX ? null : x, anchorY: y }, redraw);
      }
    };
    host.addEventListener("wheel", onWheel, { passive: false });
    return () => host.removeEventListener("wheel", onWheel);
  }, [containerRef, getAnimator, redraw]);

  const zoneAt = (x: number, y: number): ChartZone => {
    const layout = layoutRef.current;
    if (!layout) return "pan";
    if (x >= layout.plotR) return "price";
    if (y < layout.plotT) return "time";
    return "pan";
  };

  const resetView = () => {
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
  };

  const zoomChart = (factor: number) => {
    userInteractedRef.current = true;
    const layout = layoutRef.current;
    const view = viewRef.current;
    const cx = layout ? (layout.plotL + layout.plotR) / 2 : null;
    const cy = layout ? (layout.plotT + layout.plotB) / 2 : null;
    view.followY = false;
    getAnimator().zoom(view, layout, { timeFactor: factor, priceFactor: factor, anchorX: view.followX ? null : cx, anchorY: cy }, redraw);
  };

  const resetChart = () => {
    const view = viewRef.current;
    const layout = layoutRef.current;
    if (!layout || allCandles.length === 0) {
      autoFitKeyRef.current = "";
      autoFitHadHistRef.current = false;
      userInteractedRef.current = false;
      view.colW = 14;
      view.rowH = ROW_H.initial;
      view.followX = true;
      view.followY = true;
      view.scrollX = 0;
      getAnimator().sync(view);
      redraw();
      return;
    }
    const plotW = layout.plotR - layout.plotL;
    const plotH = layout.plotB - layout.plotT;
    const pad = Math.min(Math.round(plotW * 0.45), Math.max(RIGHT_PAD, Math.round(14 * 5)));
    const approxStart = Math.max(0, Math.floor(allCandles.length - (plotW - pad) / 14));
    const fit = fitVisiblePriceView(allCandles, approxStart, layout.maxPrice, layout.tick, plotH);
    view.followX = false;
    view.followY = false;
    getAnimator().glideTo(
      view,
      { colW: 14, scrollX: 0, rowH: fit?.rowH ?? ROW_H.initial, scrollY: fit?.scrollY ?? 0 },
      redraw,
      () => {
        view.followX = true;
        view.followY = true;
      }
    );
  };

  return (
    <div
      ref={containerRef}
      className={`canvas-host split-pane ${focused ? "is-focused" : ""}`}
      onMouseDown={(e) => {
        if (e.button === 1) e.preventDefault();
      }}
      onPointerDown={(e) => {
        onFocus?.();
        if (e.button !== 0 && e.button !== 1) return;
        const rect = containerRef.current!.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const view = viewRef.current;
        const layout = layoutRef.current;
        if (e.button === 0 && layout && orderHitsRef.current.length) {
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
            redraw();
            return;
          }
          if (hit) {
            e.stopPropagation();
            useChartOrderStore.getState().selectOrder(hit.orderId);
            orderDragRef.current = { orderId: hit.orderId, isDraft: hit.isDraft, kind: hit.kind, startY: y, lastY: y, price: null, moved: false };
            view.followY = false;
            getAnimator().sync(view);
            e.currentTarget.setPointerCapture(e.pointerId);
            containerRef.current!.style.cursor = "ns-resize";
            redraw();
            return;
          }
        }
        if (e.button === 0) {
          useChartOrderStore.getState().selectOrder(null);
        }
        const zone = e.button === 1 ? "pan" : zoneAt(x, y);
        userInteractedRef.current = true;
        getAnimator().sync(view);
        e.currentTarget.setPointerCapture(e.pointerId);
        if (zone === "price" && layout) {
          panVelRef.current = null;
          const plotH = layout.plotB - layout.plotT;
          dragRef.current = { kind: "price", x, y, rowH: view.rowH, centerRow: (view.scrollY + plotH / 2) / view.rowH, plotH, ladderMax: view.ladderMax, moved: false };
        } else if (zone === "time") {
          panVelRef.current = null;
          dragRef.current = { kind: "time", x, y, colW: view.colW, scrollX: view.scrollX, moved: false };
        } else {
          panVelRef.current = { x, y, t: performance.now(), vx: 0, vy: 0 };
          dragRef.current = { kind: "pan", x, y, scrollX: view.scrollX, scrollY: view.scrollY, ladderMax: view.ladderMax, moved: false };
          containerRef.current!.style.cursor = "grabbing";
        }
      }}
      onPointerUp={(e) => {
        const zoneResize = zoneResizeRef.current;
        if (zoneResize) {
          zoneResizeRef.current = null;
          const layout = layoutRef.current;
          if (layout) {
            useChartOrderStore.getState().setZoneBox(orderZoneBoxFromPixels(layout.plotL, layout.plotR, zoneResize.left, zoneResize.right));
          }
          if (containerRef.current) containerRef.current.style.cursor = "";
          if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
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
          if (containerRef.current) containerRef.current.style.cursor = "";
          if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
          redraw();
          return;
        }
        const drag = dragRef.current;
        const vel = panVelRef.current;
        panVelRef.current = null;
        if (drag?.kind === "pan") {
          const view = viewRef.current;
          containerRef.current!.style.cursor = "";
          let flung = false;
          if (drag.moved && vel && performance.now() - vel.t < 80) {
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
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onPointerCancel={() => {
        zoneResizeRef.current = null;
        if (orderDragScrollRaf.current) {
          cancelAnimationFrame(orderDragScrollRaf.current);
          orderDragScrollRaf.current = 0;
        }
        orderDragRef.current = null;
        panVelRef.current = null;
        dragRef.current = null;
        if (containerRef.current) containerRef.current.style.cursor = "";
      }}
      onPointerMove={(e) => {
        const rect = containerRef.current!.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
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
          redraw();
          return;
        }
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
            const now = performance.now();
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
        const layout = layoutRef.current;
        const orderHover =
          layout && orderHitsRef.current.length
            ? hitTestOrderOverlay(orderHitsRef.current, x, y, layout.plotL, layout.plotR)
            : null;
        if (orderHover && (orderHover.action === "close" || orderHitIsHandle(orderHover, x, y))) {
          containerRef.current!.style.cursor = orderHover.action === "close" ? "pointer" : "ns-resize";
          redraw();
          return;
        }
        if (hitTestOrderZoneEdge(orderZoneRef.current, x, y)) {
          containerRef.current!.style.cursor = "ew-resize";
          redraw();
          return;
        }
        if (orderHover) {
          containerRef.current!.style.cursor = "ns-resize";
          redraw();
          return;
        }
        zoneRef.current = z;
        containerRef.current!.style.cursor = z === "price" ? "ns-resize" : z === "time" ? "ew-resize" : "crosshair";
        mouseRef.current = { x, y };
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
        const view = viewRef.current;
        const layout = layoutRef.current;
        if (z === "price") {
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
        } else if (z === "time") {
          getAnimator().glideTo(view, { colW: 14 }, redraw);
        } else resetView();
      }}
    >
      <canvas ref={canvasRef} />
      <ChartPaneBadge
        symbol={symbol}
        view={leaf.view}
        effectiveTf={effectiveTf}
        mainTimeframe={mainTimeframe}
        isSyncedTf={leaf.timeframe === null || leaf.timeframe === mainTimeframe}
        barCount={allCandles.length}
        disabledTf={replaying}
        canSplit={canSplit}
        canClose={canClose}
        focused={focused}
        onFocus={onFocus}
        smcTrend={smcSettings.enabled && smcResult ? smcResult.externalTrend : null}
        onChangeView={(view: ChartPaneView) => onUpdate?.({ view })}
        onChangeTimeframe={(tf: Timeframe | null) => onUpdate?.({ timeframe: tf })}
        onSplit={(dir) => onSplit?.(dir)}
        onClose={() => onClose?.()}
      />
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
              ? `Loading ${displaySymbol(symbol)} candlesticks (${effectiveTf})…`
              : historyStatus === "error"
                ? "Reload to fetch recent candles again."
                : `Building ${displaySymbol(symbol)} candlesticks (${effectiveTf})…`}
          </span>
        </div>
      )}
      {allCandles.length > 0 && ownLoading && (
        <div className="history-chip">
          {ownOhlcCount === 0 ? "Loading history…" : "Refreshing latest…"}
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
          {onToggleExpand && (
            <button
              type="button"
              className={`chart-control ${expanded ? "is-active" : ""}`}
              title={expanded ? "Restore split view (Esc)" : "Expand Candles pane"}
              aria-label={expanded ? "Restore split view" : "Expand Candles pane"}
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
