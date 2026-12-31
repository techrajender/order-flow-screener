// ============================================================
// GENERIC PRICE CHART CANVAS HELPERS
// Shared layout, scaling, axis, grid, crosshair, and candlestick
// primitives used by both the Footprint chart and Candles view.
// ============================================================

import { monoFont, withAlpha, type Palette } from "@/hooks/useCanvas";
import { DEFAULT_CANDLE_STYLE, type CandlestickStyle } from "@/lib/engine/candleStyle";
import { TIMEFRAME_MS, createEmptyCandle } from "@/lib/engine/orderFlowEngine";
import { formatCandleOpen, formatPriceValue, priceDecimals } from "@/lib/format";
import type { ChartTextSize, FootprintMode, IndicatorSettings } from "@/lib/store/uiStore";
import type { FootprintCandle, Timeframe } from "@/lib/types/market";

export const AXIS_W = 76;
export const HEADER_H = 20;
export const RIGHT_PAD = 28;
export const STRIP_W = 7; // OHLC strip width at the left edge of a footprint column

export const ROW_H = { min: 0.5, max: 120, initial: 18 };
export const COL_W = { min: 2, max: 480, initial: 112 };
export const AXIS_DRAG_SCALE = 160; // px of drag for an e-fold change in scale
export const DRAG_THRESHOLD = 4;
export const ZOOM_STEP = 1.2;

export interface ChartView {
  scrollX: number; // px scrolled back in time from the live edge
  scrollY: number; // px from top of ladder to top of plot
  rowH: number;
  colW: number;
  followX: boolean;
  followY: boolean;
  maxScrollX: number;
  ladderMax: number;
}

// Dragging the price axis scales rows, the time header / summary scales
// columns, and anywhere else on the plot pans — as on TradingView.
export type ChartDragState =
  | { kind: "pan"; x: number; y: number; scrollX: number; scrollY: number; ladderMax: number; moved: boolean }
  | { kind: "price"; x: number; y: number; rowH: number; centerRow: number; plotH: number; ladderMax: number; moved: boolean }
  | { kind: "time"; x: number; y: number; colW: number; scrollX: number; moved: boolean };

export type ChartZone = "pan" | "price" | "time";

export interface ChartLayout {
  W: number;
  H: number;
  profileW: number;
  plotL: number;
  plotR: number;
  plotT: number;
  plotB: number;
  maxPrice: number;
  minPrice: number;
  tick: number;
  rows: number;
  rightPad?: number;
  colX: (index: number) => number;
  priceY: (price: number) => number;
  yPrice: (y: number) => number;
}

export type PriceAxisTag = [price: number, color: string, label?: string];

export const nearLiveEdge = (scrollX: number) => scrollX >= -0.5 && scrollX <= 0.5;
export const clampTo = (value: number, range: { min: number; max: number }) =>
  Math.min(range.max, Math.max(range.min, value));
export const clampNum = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** TradingView-style wheel zoom: scroll up zooms in, scroll down zooms out. */
export const wheelZoomFactor = (deltaY: number) => Math.exp(-clampNum(deltaY, -120, 120) * 0.0022);

export function textScale(size: ChartTextSize): number {
  return size === "small" ? 0.85 : size === "large" ? 1.2 : 1;
}

export function clampText(value: number, ind: Pick<IndicatorSettings, "textMinSize" | "textMaxSize">): number {
  return clampNum(value, ind.textMinSize, ind.textMaxSize);
}

export function scaledFont(
  value: number,
  min: number,
  max: number,
  ind: Pick<IndicatorSettings, "scaleTextWithZoom" | "textSize" | "textMinSize" | "textMaxSize">
): number {
  if (!ind.scaleTextWithZoom) return (min + max) / 2;
  const scale = textScale(ind.textSize);
  return clampText(clampNum(value * scale, min * scale, max * scale), ind);
}

/** Index of the candle whose [openTime, closeTime] contains `time`, or -1. */
export function candleIndexAt(candles: FootprintCandle[], time: number): number {
  let lo = 0;
  let hi = candles.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = candles[mid];
    if (time < c.openTime) hi = mid - 1;
    else if (time > c.closeTime) lo = mid + 1;
    else return mid;
  }
  return -1;
}

/** Compute the highest and lowest price covered by a series of candles. */
export function computePriceBounds(candles: FootprintCandle[]): { maxPrice: number; minPrice: number } | null {
  let maxPrice = -Infinity;
  let minPrice = Infinity;
  for (const candle of candles) {
    const prices = candle.sortedPrices;
    if (prices.length) {
      if (prices[prices.length - 1] > maxPrice) maxPrice = prices[prices.length - 1];
      if (prices[0] < minPrice) minPrice = prices[0];
    } else if (Number.isFinite(candle.high) && Number.isFinite(candle.low)) {
      if (candle.high > maxPrice) maxPrice = candle.high;
      if (candle.low < minPrice) minPrice = candle.low;
    }
  }
  return Number.isFinite(maxPrice) && Number.isFinite(minPrice) ? { maxPrice, minPrice } : null;
}

/**
 * Compute a clean visible row height and vertical scroll so the active candles
 * fill ~78% of `plotH` centered vertically (works across all tick sizes and volatility).
 */
export function fitVisiblePriceView(
  candles: FootprintCandle[],
  startIndex: number,
  maxPrice: number,
  tick: number,
  plotH: number,
  maxRowH = 24
): { rowH: number; scrollY: number } | null {
  if (!candles.length || !(tick > 0) || !(plotH > 0)) return null;
  let hi = -Infinity;
  let lo = Infinity;
  const from = Math.max(0, Math.min(candles.length - 1, startIndex));
  for (let i = from; i < candles.length; i++) {
    const c = candles[i];
    if (Number.isFinite(c.high) && c.high > hi) hi = c.high;
    if (Number.isFinite(c.low) && c.low < lo) lo = c.low;
  }
  if (!Number.isFinite(hi) || !Number.isFinite(lo)) return null;
  const spanRows = Math.max(6, (hi - lo) / tick);
  const rowH = clampTo((plotH * 0.78) / spanRows, { min: ROW_H.min, max: Math.min(ROW_H.max, maxRowH) });
  const midPrice = (hi + lo) / 2;
  const midRow = (maxPrice - midPrice) / tick;
  const scrollY = midRow * rowH - plotH / 2 + rowH / 2;
  return { rowH, scrollY };
}

export interface SmoothViewState {
  scrollX: number;
  scrollY: number;
  rowH: number;
  colW: number;
}

/**
 * Lightweight frame-rate-independent rAF animator for smooth TradingView-style
 * zoom in/out, wheel/swipe panning, and drag-release glide across both charts.
 * Stops automatically when settled (0% idle CPU).
 */
export class SmoothViewAnimator {
  private target: SmoothViewState | null = null;
  private rafId: number | null = null;
  private lastTs = 0;
  private onSettled: (() => void) | null = null;
  private speed = 18;

  sync(view: ChartView): void {
    this.stop();
    this.target = { scrollX: view.scrollX, scrollY: view.scrollY, rowH: view.rowH, colW: view.colW };
  }

  /** Shift both current animation target X when older candles are prepended. */
  shiftX(dx: number): void {
    if (this.target && dx !== 0) this.target.scrollX += dx;
  }

  /** Shift animation target Y when the price ladder gains a new high. */
  shiftY(dy: number): void {
    if (this.target && dy !== 0) this.target.scrollY += dy;
  }

  stop(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
    this.lastTs = 0;
    this.onSettled = null;
  }

  private ensureTarget(view: ChartView): SmoothViewState {
    if (!this.target || this.rafId === null) {
      this.target = { scrollX: view.scrollX, scrollY: view.scrollY, rowH: view.rowH, colW: view.colW };
    }
    return this.target;
  }

  private start(view: ChartView, redraw: () => void, speed = 18, onSettled?: () => void): void {
    this.speed = speed;
    this.onSettled = onSettled ?? null;
    if (typeof requestAnimationFrame !== "function") {
      if (this.target) Object.assign(view, this.target);
      const done = this.onSettled;
      this.onSettled = null;
      done?.();
      redraw();
      return;
    }
    if (this.rafId !== null) return;
    this.lastTs = typeof performance !== "undefined" ? performance.now() : 0;
    const step = (ts: number) => {
      const target = this.target;
      if (!target) {
        this.rafId = null;
        return;
      }
      const dt = this.lastTs > 0 ? Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000)) : 1 / 60;
      this.lastTs = ts;
      const k = 1 - Math.exp(-dt * this.speed);

      const dx = target.scrollX - view.scrollX;
      const dy = target.scrollY - view.scrollY;
      const dw = target.colW - view.colW;
      const dh = target.rowH - view.rowH;

      const settled =
        Math.abs(dx) < 0.25 &&
        Math.abs(dy) < 0.25 &&
        Math.abs(dw) < 0.04 &&
        Math.abs(dh) < 0.02;

      if (settled) {
        view.scrollX = target.scrollX;
        view.scrollY = target.scrollY;
        view.colW = target.colW;
        view.rowH = target.rowH;
        const done = this.onSettled;
        this.rafId = null;
        this.lastTs = 0;
        this.onSettled = null;
        done?.();
        redraw();
        return;
      }

      const nextX = view.scrollX + dx * k;
      const nextY = view.scrollY + dy * k;
      const nextW = view.colW + dw * k;
      const nextH = view.rowH + dh * k;
      view.scrollX = nextX;
      view.scrollY = nextY;
      view.colW = nextW;
      view.rowH = nextH;
      redraw();
      // If draw() clamped an axis against a pan/zoom bound (or auto-followed), snap target so rAF settles cleanly.
      if (Math.abs(view.scrollX - nextX) > 0.5) target.scrollX = view.scrollX;
      if (Math.abs(view.scrollY - nextY) > 0.5) target.scrollY = view.scrollY;
      if (Math.abs(view.colW - nextW) > 0.1) target.colW = view.colW;
      if (Math.abs(view.rowH - nextH) > 0.05) target.rowH = view.rowH;
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  /** Smoothly zoom time and/or price anchored around the given cursor point. */
  zoom(
    view: ChartView,
    layout: ChartLayout | null,
    opts: { timeFactor?: number; priceFactor?: number; anchorX?: number | null; anchorY?: number | null },
    redraw: () => void
  ): void {
    const t = this.ensureTarget(view);
    if (opts.timeFactor && opts.timeFactor !== 1) {
      const prev = t.colW;
      const next = clampTo(prev * opts.timeFactor, COL_W);
      if (next !== prev) {
        if (!layout || view.followX || opts.anchorX == null) {
          t.scrollX *= next / prev;
        } else {
          const right = layout.plotR - (layout.rightPad ?? RIGHT_PAD);
          const anchor = right + t.scrollX - opts.anchorX;
          t.scrollX = opts.anchorX - right + anchor * (next / prev);
        }
        t.colW = next;
      }
    }
    if (opts.priceFactor && opts.priceFactor !== 1) {
      const prev = t.rowH;
      const next = clampTo(prev * opts.priceFactor, ROW_H);
      if (next !== prev) {
        if (layout && opts.anchorY != null) {
          const row = (opts.anchorY - layout.plotT + t.scrollY) / prev;
          t.scrollY = row * next - (opts.anchorY - layout.plotT);
        }
        t.rowH = next;
      }
    }
    this.start(view, redraw, 20);
  }

  /** Smoothly pan left/right and/or up/down by pixel deltas. */
  pan(view: ChartView, dx: number, dy: number, redraw: () => void, speed = 18): void {
    const t = this.ensureTarget(view);
    t.scrollX += dx;
    t.scrollY += dy;
    const snapLive = nearLiveEdge(t.scrollX);
    if (dx !== 0) view.followX = false;
    if (dy !== 0) view.followY = false;
    this.start(
      view,
      redraw,
      speed,
      snapLive && dx !== 0
        ? () => {
            view.followX = nearLiveEdge(view.scrollX);
          }
        : undefined
    );
  }

  /** Smoothly glide to an explicit target view state (e.g. Reset / Live). */
  glideTo(view: ChartView, next: Partial<SmoothViewState>, redraw: () => void, onSettled?: () => void): void {
    const t = this.ensureTarget(view);
    if (next.scrollX !== undefined) t.scrollX = next.scrollX;
    if (next.scrollY !== undefined) t.scrollY = next.scrollY;
    if (next.colW !== undefined) t.colW = next.colW;
    if (next.rowH !== undefined) t.rowH = next.rowH;
    this.start(view, redraw, 15, onSettled);
  }
}

/**
 * Aggregate OHLCV candles into a larger timeframe bucket (shared live feed, no extra WS).
 * If the target timeframe is smaller than or equal to the source spacing, returns input as-is.
 */
export function resampleCandles(candles: FootprintCandle[], targetTf: Timeframe): FootprintCandle[] {
  if (candles.length < 2) return candles;
  const bucketMs = TIMEFRAME_MS[targetTf];
  if (!(bucketMs > 0)) return candles;
  const sampleDelta = candles[candles.length - 1].openTime - candles[candles.length - 2].openTime;
  if (sampleDelta > 0 && bucketMs <= sampleDelta) return candles;

  const out: FootprintCandle[] = [];
  for (const c of candles) {
    const bucketOpen = Math.floor(c.openTime / bucketMs) * bucketMs;
    const prev = out[out.length - 1];
    if (!prev || prev.openTime !== bucketOpen) {
      out.push({
        ...createEmptyCandle(bucketOpen, targetTf),
        open: c.open || c.close,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
        delta: c.delta,
        tradeCount: c.tradeCount,
        complete: c.complete,
        ohlcOnly: true,
      });
    } else {
      if (c.high > prev.high) prev.high = c.high;
      if (c.low < prev.low) prev.low = c.low;
      prev.close = c.close;
      prev.volume += c.volume;
      prev.delta += c.delta;
      prev.tradeCount += c.tradeCount;
      prev.complete = c.complete;
    }
  }
  return out;
}

/** Background grid aligned to the price ladder. */
export function drawChartGrid(
  ctx: CanvasRenderingContext2D,
  opts: {
    plotL: number;
    plotR: number;
    plotT: number;
    plotB: number;
    rowH: number;
    scrollY: number;
    viewFirstRow: number;
    viewLastRow: number;
    originX: number;
    p: Palette;
  }
): void {
  const { plotL, plotR, plotT, plotB, rowH, scrollY, viewFirstRow, viewLastRow, originX, p } = opts;
  const box = rowH >= 8 ? rowH : Math.max(8, rowH * Math.ceil(8 / Math.max(rowH, 0.5)));
  ctx.strokeStyle = p.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (rowH >= 8) {
    for (let r = viewFirstRow; r <= viewLastRow + 1; r++) {
      const y = Math.round(plotT + r * rowH - scrollY) + 0.5;
      if (y < plotT - 1 || y > plotB + 1) continue;
      ctx.moveTo(plotL, y);
      ctx.lineTo(plotR, y);
    }
  } else {
    const yOff = ((scrollY % box) + box) % box;
    for (let y = plotT - yOff; y <= plotB + 1; y += box) {
      const yy = Math.round(y) + 0.5;
      if (yy < plotT - 1 || yy > plotB + 1) continue;
      ctx.moveTo(plotL, yy);
      ctx.lineTo(plotR, yy);
    }
  }
  const firstX = originX - Math.ceil((originX - plotL) / box) * box;
  for (let x = firstX; x <= plotR + 1; x += box) {
    if (x < plotL - 1) continue;
    const xx = Math.round(x) + 0.5;
    ctx.moveTo(xx, plotT);
    ctx.lineTo(xx, plotB);
  }
  ctx.stroke();
}

/** Full classic centered candlestick (used in Candles-only view). */
export function drawCandlestick(
  ctx: CanvasRenderingContext2D,
  candle: FootprintCandle,
  x: number,
  colW: number,
  rowH: number,
  priceY: (price: number) => number,
  p: Palette,
  style?: CandlestickStyle
): void {
  if (!Number.isFinite(candle.high) || !Number.isFinite(candle.low)) return;
  const s = style ?? DEFAULT_CANDLE_STYLE;
  const open = candle.open || candle.close;
  const bullish = candle.close >= open;
  const bodyColor = bullish ? (s.upColor ?? p.buy) : (s.downColor ?? p.sell);
  const wickColor = bullish ? (s.wickUpColor ?? bodyColor) : (s.wickDownColor ?? bodyColor);
  const cx = Math.round(x + colW / 2);
  const bodyW = colW >= 4 ? Math.max(2, Math.min(Math.round((colW * s.widthPct) / 100), Math.round(colW - 2))) : 1;
  const bodyLeft = Math.round(cx + 0.5 - bodyW / 2);
  const yOpen = priceY(open) + rowH / 2;
  const yClose = priceY(candle.close) + rowH / 2;
  const top = Math.round(Math.min(yOpen, yClose));
  const height = Math.max(1, Math.round(Math.abs(yClose - yOpen)));
  const hollow = bullish && s.hollowBull && bodyW >= 3 && height >= 3;

  if (s.showWicks) {
    const yHigh = Math.round(priceY(candle.high));
    const yLow = Math.round(priceY(candle.low) + rowH);
    ctx.fillStyle = wickColor;
    if (hollow) {
      if (top > yHigh) ctx.fillRect(cx, yHigh, 1, top - yHigh);
      const bot = top + height;
      if (yLow > bot) ctx.fillRect(cx, bot, 1, yLow - bot);
    } else {
      ctx.fillRect(cx, yHigh, 1, Math.max(1, yLow - yHigh));
    }
  }

  if (hollow) {
    ctx.strokeStyle = wickColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(bodyLeft + 0.5, top + 0.5, Math.max(0, bodyW - 1), Math.max(0, height - 1));
  } else {
    ctx.fillStyle = bodyColor;
    ctx.fillRect(bodyLeft, top, bodyW, height);
  }
}

/** Compact candlestick OHLC strip shared by Cluster (centered in Bid×Ask) and Profile (left). */
export function drawOhlcStrip(
  ctx: CanvasRenderingContext2D,
  candle: FootprintCandle,
  x: number,
  colW: number,
  rowH: number,
  priceY: (price: number) => number,
  mode: FootprintMode,
  p: Palette,
  style?: CandlestickStyle
): void {
  if (colW < 6 || !Number.isFinite(candle.high) || !Number.isFinite(candle.low)) return;
  const s = style ?? DEFAULT_CANDLE_STYLE;
  const centered = mode === "bidask";
  const bullish = candle.close >= candle.open;
  const color = bullish ? (s.upColor ?? p.buy) : (s.downColor ?? p.sell);
  const wickColor = bullish ? (s.wickUpColor ?? color) : (s.wickDownColor ?? color);
  const bodyW = Math.min(centered ? 3 : STRIP_W, Math.max(1, colW - 1));
  const cx = centered ? x + colW / 2 : x + 1 + bodyW / 2;
  if (s.showWicks) {
    const yHigh = priceY(candle.high);
    const yLow = priceY(candle.low) + rowH;
    ctx.fillStyle = withAlpha(wickColor, centered ? 0.9 : 0.55);
    ctx.fillRect(cx - 0.5, yHigh, 1, Math.max(1, yLow - yHigh));
  }
  const yOpen = priceY(candle.open) + rowH / 2;
  const yClose = priceY(candle.close) + rowH / 2;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(cx - bodyW / 2, Math.min(yOpen, yClose) - 1, bodyW, Math.max(3, Math.abs(yClose - yOpen) + 2), 1);
  ctx.fill();
}

/** Dashed horizontal last-price guide across the chart plot. */
export function drawLastPriceLine(
  ctx: CanvasRenderingContext2D,
  plotL: number,
  plotR: number,
  lastY: number,
  up: boolean,
  p: Palette
): void {
  ctx.strokeStyle = withAlpha(up ? p.buy : p.sell, 0.8);
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  ctx.moveTo(plotL, Math.round(lastY) + 0.5);
  ctx.lineTo(plotR, Math.round(lastY) + 0.5);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** Dashed horizontal and vertical crosshair guides inside the chart plot. */
export function drawCrosshair(
  ctx: CanvasRenderingContext2D,
  mouse: { x: number; y: number },
  plotL: number,
  plotR: number,
  plotT: number,
  plotB: number,
  p: Palette
): void {
  ctx.strokeStyle = withAlpha(p.textSecondary, 0.45);
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(plotL, Math.round(mouse.y) + 0.5);
  ctx.lineTo(plotR, Math.round(mouse.y) + 0.5);
  ctx.moveTo(Math.round(mouse.x) + 0.5, plotT);
  ctx.lineTo(Math.round(mouse.x) + 0.5, plotB);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** Top time-axis bar and live candle pill; optionally renders per-column summaries below the plot. */
export function drawTimeAxisHeader(
  ctx: CanvasRenderingContext2D,
  opts: {
    candles: FootprintCandle[];
    startIndex: number;
    colX: (index: number) => number;
    colW: number;
    plotL: number;
    plotR: number;
    plotW: number;
    plotB: number;
    H: number;
    summaryH: number;
    timeframe: Timeframe;
    highlightTime: boolean;
    ind: Pick<IndicatorSettings, "scaleTextWithZoom" | "textSize" | "textMinSize" | "textMaxSize">;
    p: Palette;
    /** Active crosshair pointer (local or synced) to render top & bottom candle-time pills. */
    mouse?: { x: number; y: number } | null;
    onColumnSummary?: (candle: FootprintCandle, prev: FootprintCandle | undefined, x: number, summaryFont: number) => void;
  }
): void {
  const { candles, startIndex, colX, colW, plotL, plotR, plotW, plotB, H, summaryH, timeframe, highlightTime, ind, p, mouse, onColumnSummary } = opts;
  ctx.fillStyle = p.bgPanel;
  ctx.fillRect(plotL, 0, plotW, HEADER_H);
  if (highlightTime) {
    ctx.fillStyle = withAlpha(p.text, 0.035);
    ctx.fillRect(plotL, 0, plotW, HEADER_H);
    if (summaryH) ctx.fillRect(plotL, plotB, plotW, summaryH);
  }
  ctx.fillStyle = p.borderMuted;
  ctx.fillRect(plotL, HEADER_H - 1, plotW, 1);
  ctx.save();
  ctx.beginPath();
  ctx.rect(plotL, 0, plotW, H);
  ctx.clip();
  const timeFont = scaledFont(colW * 0.09, 8, 13, ind);
  const summaryFont = scaledFont(colW * 0.095, 8, 12, ind);
  ctx.font = monoFont(timeFont, 500);
  ctx.textAlign = "center";
  const timeLabelEvery = Math.max(1, Math.ceil((timeFont * 4.8) / colW));
  for (let ci = startIndex; ci < candles.length; ci++) {
    const candle = candles[ci];
    const x = colX(ci);
    if (x > plotR) break;
    if (x + colW < plotL) continue;
    const live = !candle.complete && ci === candles.length - 1;
    if (onColumnSummary) onColumnSummary(candle, candles[ci - 1], x, summaryFont);
    // Narrow columns label every nth candle so times never collide; the live candle is always labelled.
    if (!live && ci % timeLabelEvery) continue;
    const label = formatCandleOpen(candle.openTime, timeframe);
    if (live) {
      ctx.font = monoFont(timeFont, 700);
      const pillW = ctx.measureText(label).width + 14;
      ctx.fillStyle = p.accent;
      ctx.beginPath();
      ctx.roundRect(x + colW / 2 - pillW / 2, 3, pillW, HEADER_H - 6, 4);
      ctx.fill();
    } else if (timeLabelEvery > 1 && candles.length - 1 - ci < timeLabelEvery) continue;
    ctx.fillStyle = live ? p.onAccent : p.textMuted;
    ctx.font = monoFont(timeFont, live ? 700 : 500);
    ctx.textAlign = "center";
    ctx.fillText(label, Math.round(x + colW / 2), HEADER_H / 2 + 1);
  }
  // Crosshair candle-time pills at both the top header and the bottom edge of the plot.
  if (mouse && candles.length > 0 && mouse.x >= plotL && mouse.x <= plotR) {
    const ci = Math.floor((mouse.x - colX(0)) / colW);
    let openTime: number | null = null;
    if (ci >= 0 && ci < candles.length) {
      openTime = candles[ci].openTime;
    } else if (ci >= candles.length) {
      const stepMs = TIMEFRAME_MS[timeframe];
      if (stepMs > 0) openTime = candles[candles.length - 1].openTime + (ci - (candles.length - 1)) * stepMs;
    }
    if (openTime !== null) {
      const label = formatCandleOpen(openTime, timeframe);
      const pillFont = Math.max(9, Math.min(11, timeFont));
      ctx.font = monoFont(pillFont, 700);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const pillW = Math.ceil(ctx.measureText(label).width + 14);
      const cx = Math.max(plotL + pillW / 2 + 2, Math.min(plotR - pillW / 2 - 2, Math.round(mouse.x)));

      // Top pill (in the time-axis header)
      ctx.fillStyle = p.text;
      ctx.beginPath();
      ctx.roundRect(cx - pillW / 2, 3, pillW, HEADER_H - 6, 4);
      ctx.fill();
      ctx.fillStyle = p.bgBase;
      ctx.fillText(label, cx, HEADER_H / 2 + 1);

      // Bottom pill (along the bottom edge of the plot, above any summary rows)
      const botH = 18;
      const botY = Math.max(HEADER_H + 2, plotB - botH - 2);
      ctx.fillStyle = p.text;
      ctx.beginPath();
      ctx.roundRect(cx - pillW / 2, botY, pillW, botH, 4);
      ctx.fill();
      ctx.fillStyle = p.bgBase;
      ctx.fillText(label, cx, botY + botH / 2 + 1);
    }
  }
  ctx.restore();
}

/** Right price axis with hover lift, last price tag, countdown pill, crosshair tag, and TICK corner header. */
export function drawPriceAxis(
  ctx: CanvasRenderingContext2D,
  opts: {
    W: number;
    plotR: number;
    plotT: number;
    plotB: number;
    maxPrice: number;
    tick: number;
    decimals: number;
    rowH: number;
    scrollY: number;
    viewFirstRow: number;
    viewLastRow: number;
    priceY: (price: number) => number;
    yPrice: (y: number) => number;
    lastPrice: number;
    lastY: number;
    up: boolean;
    countdown: string;
    highlightPrice: boolean;
    mouse: { x: number; y: number } | null;
    ind: Pick<IndicatorSettings, "scaleTextWithZoom" | "textSize" | "textMinSize" | "textMaxSize">;
    p: Palette;
    /** Optional overlay tags pinned at top/bottom when scrolled out of view. */
    edgeTags?: PriceAxisTag[];
    /** Optional in-view overlay tags (e.g. POC, VWAP). */
    extraTags?: PriceAxisTag[];
  }
): void {
  const {
    W,
    plotR,
    plotT,
    plotB,
    maxPrice,
    tick,
    decimals,
    rowH,
    scrollY,
    viewFirstRow,
    viewLastRow,
    priceY,
    yPrice,
    lastPrice,
    lastY,
    up,
    countdown,
    highlightPrice,
    mouse,
    ind,
    p,
    edgeTags = [],
    extraTags = [],
  } = opts;

  ctx.fillStyle = p.bgPanel;
  ctx.fillRect(plotR, 0, AXIS_W, plotB);
  if (highlightPrice) {
    ctx.fillStyle = withAlpha(p.text, 0.035);
    ctx.fillRect(plotR, plotT, AXIS_W, plotB - plotT);
  }
  ctx.fillStyle = p.borderMuted;
  ctx.fillRect(plotR, plotT, 1, plotB - plotT);
  const axisFont = scaledFont(rowH * 0.55, 9, 14, ind);
  const labelEvery = Math.max(1, Math.ceil((axisFont + 6) / rowH));
  ctx.font = monoFont(axisFont);
  ctx.textAlign = "right";
  ctx.fillStyle = p.textMuted;
  for (let r = viewFirstRow; r <= viewLastRow; r++) {
    const price = maxPrice - r * tick;
    if (price < 0) continue;
    const index = Math.round(price / tick);
    if (index % labelEvery) continue;
    const y = plotT + r * rowH - scrollY + rowH / 2;
    if (y < plotT + 6 || y > plotB - 6) continue;
    ctx.fillText(formatPriceValue(price, decimals), W - 8, Math.round(y) + 1);
  }

  const tag = (price: number, color: string, label?: string, textColor = p.light ? "#ffffff" : p.bgBase) => {
    const y = Math.round(priceY(price) + rowH / 2);
    if (y < plotT || y > plotB) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(plotR + 4, y - 9, AXIS_W - 8, 18, 4);
    ctx.fill();
    ctx.fillStyle = textColor;
    ctx.font = monoFont(axisFont, 700);
    ctx.textAlign = "center";
    ctx.fillText(formatPriceValue(price, decimals), Math.round(plotR + AXIS_W / 2), y + 1);
    if (label) {
      ctx.font = monoFont(8, 700);
      const w = ctx.measureText(label).width + 10;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(plotR - w - 2, y - 7, w, 14, 3);
      ctx.fill();
      ctx.fillStyle = textColor;
      ctx.fillText(label, Math.round(plotR - w / 2 - 2), y + 1);
    }
  };

  if (edgeTags.length) {
    const above: PriceAxisTag[] = [];
    const below: PriceAxisTag[] = [];
    for (const item of edgeTags) {
      const y = Math.round(priceY(item[0]) + rowH / 2);
      if (y < plotT) above.push(item);
      else if (y > plotB) below.push(item);
      else tag(item[0], item[1], item[2]);
    }
    const drawEdge = (items: PriceAxisTag[], top: boolean) => {
      items.sort((a, b) => (top ? a[0] - b[0] : b[0] - a[0]));
      ctx.font = monoFont(9, 700);
      ctx.textAlign = "center";
      items.slice(0, 5).forEach(([price, color, label], i) => {
        const text = `${top ? "▲" : "▼"} ${label ?? ""} ${formatPriceValue(price, decimals)}`.trim();
        const w = ctx.measureText(text).width + 12;
        const y = top ? plotT + 6 + i * 17 : plotB - 20 - i * 17;
        ctx.fillStyle = withAlpha(p.bgPanel, 0.85);
        ctx.beginPath();
        ctx.roundRect(plotR - w - 4, y, w, 15, 4);
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = p.textSecondary;
        ctx.fillText(text, Math.round(plotR - w / 2 - 4), y + 8);
      });
    };
    drawEdge(above, true);
    drawEdge(below, false);
  }

  for (const [price, color, label] of extraTags) tag(price, color, label);

  const lastColor = up ? p.buy : p.sell;
  const lastTextColor = p.light ? "#ffffff" : p.bgBase;
  tag(lastPrice, lastColor);

  const countdownY = Math.min(Math.max(Math.round(lastY) + 18, plotT + 8), plotB - 8);
  ctx.fillStyle = p.bgPanel;
  ctx.fillRect(plotR, countdownY - 9, AXIS_W, 18);
  ctx.fillStyle = lastColor;
  ctx.beginPath();
  ctx.roundRect(plotR + 4, countdownY - 8, AXIS_W - 8, 16, 4);
  ctx.fill();
  ctx.fillStyle = lastTextColor;
  ctx.font = monoFont(countdown.length > 8 ? 8 : 9, 700);
  ctx.textAlign = "center";
  ctx.fillText(countdown, Math.round(plotR + AXIS_W / 2), countdownY + 1);

  if (mouse) {
    const price = yPrice(mouse.y);
    ctx.fillStyle = p.text;
    ctx.beginPath();
    ctx.roundRect(plotR + 4, mouse.y - 9, AXIS_W - 8, 18, 4);
    ctx.fill();
    ctx.fillStyle = p.bgBase;
    ctx.font = monoFont(axisFont, 700);
    ctx.textAlign = "center";
    ctx.fillText(formatPriceValue(price, decimals), Math.round(plotR + AXIS_W / 2), Math.round(mouse.y) + 1);
  }

  // ── Corner (axis header) ──
  ctx.fillStyle = p.bgPanel;
  ctx.fillRect(plotR, 0, AXIS_W, HEADER_H);
  ctx.fillStyle = p.textMuted;
  ctx.font = monoFont(9, 600);
  ctx.textAlign = "center";
  ctx.fillText(`TICK ${formatPriceValue(tick, priceDecimals(tick))}`, Math.round(plotR + AXIS_W / 2), HEADER_H / 2 + 1);
}
