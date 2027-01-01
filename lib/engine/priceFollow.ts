// ============================================================
// FOOTPRINT PRICE FOLLOW
// Keep the live candle on screen without recentering every tick
// or leaving empty space above/below a ladder that fills the plot.
// ============================================================

/** Grow the price ladder so buy, pending, TP, and SL prices can be plotted on their levels. */
export function includePricesInBounds(
  maxPrice: number,
  minPrice: number,
  prices: readonly (number | null | undefined)[],
  tick: number
): { maxPrice: number; minPrice: number } {
  let hi = maxPrice;
  let lo = minPrice;
  for (const price of prices) {
    if (!(typeof price === "number" && price > 0 && Number.isFinite(price))) continue;
    if (price > hi) hi = price;
    if (price < lo) lo = price;
  }
  if (tick > 0) {
    hi = Math.ceil(hi / tick) * tick;
    lo = Math.floor(lo / tick) * tick;
  }
  return { maxPrice: hi, minPrice: lo };
}

/** Shift scroll so the same prices stay put when the ladder gains a new high. */
export function anchorScrollToMaxPrice(
  scrollY: number,
  prevMaxPrice: number,
  maxPrice: number,
  tick: number,
  rowH: number
): number {
  if (!Number.isFinite(prevMaxPrice) || !Number.isFinite(maxPrice) || !(tick > 0) || !(rowH > 0)) return scrollY;
  return scrollY + ((maxPrice - prevMaxPrice) / tick) * rowH;
}

/** Keep the ladder filling the plot. A short ladder stays centred.
 *  `emptyPad` lets a manual pan move into blank levels above the high or below the low. */
export function clampPriceScroll(scrollY: number, totalH: number, plotH: number, emptyPad = 0): number {
  if (!(plotH > 0) || !Number.isFinite(scrollY)) return 0;
  const pad = Math.max(0, emptyPad);
  if (!(totalH > 0) || totalH <= plotH) {
    const centred = (Math.max(totalH, 0) - plotH) / 2;
    if (!(pad > 0)) return centred;
    return Math.min(Math.max(scrollY, centred - pad), centred + pad);
  }
  return Math.min(Math.max(scrollY, pad > 0 ? -pad : 0), totalH - plotH + pad);
}

/**
 * Extra vertical pan room so a manual drag can move top-to-bottom and
 * bottom-to-top freely while keeping a small strip of the ladder reachable.
 */
export function verticalPanPad(totalH: number, plotH: number, rowH: number): number {
  if (!(totalH > 0) || !(plotH > 0) || !(rowH > 0)) return 0;
  const minVisibleY = Math.min(totalH, Math.max(rowH, 16), plotH * 0.25);
  const span = totalH <= plotH ? (plotH + totalH) / 2 : plotH;
  return Math.max(0, span - minVisibleY);
}

export interface HorizontalPanBounds {
  minScrollX: number;
  maxScrollX: number;
  historyMaxScrollX: number;
}

/**
 * Horizontal pan bounds allowing free left-to-right and right-to-left drags
 * across the plot regardless of candle count or zoom, while keeping at least
 * one candle (or 25% of the plot width) reachable inside either edge.
 */
export function horizontalPanBounds(
  candleCount: number,
  colW: number,
  plotW: number,
  rightPad: number
): HorizontalPanBounds {
  if (!(candleCount > 0) || !(colW > 0) || !(plotW > 0)) {
    return { minScrollX: 0, maxScrollX: 0, historyMaxScrollX: 0 };
  }
  const contentW = candleCount * colW + rightPad;
  const historyMaxScrollX = Math.max(0, contentW - plotW + 40);
  const minVisibleX = Math.min(colW, plotW * 0.25);
  const minScrollX = Math.min(0, -(plotW - rightPad - minVisibleX));
  const maxScrollX = Math.max(0, contentW - minVisibleX);
  return { minScrollX, maxScrollX, historyMaxScrollX };
}

/** Normalize WheelEvent deltas across pixel (0), line (1), and page (2) modes. */
export function normalizeWheelDelta(delta: number, deltaMode: number, pageSize: number): number {
  if (deltaMode === 1) return delta * 32;
  if (deltaMode === 2) return delta * Math.max(pageSize, 1);
  return delta;
}

export interface FollowPriceScroll {
  scrollY: number;
  maxPrice: number;
  tick: number;
  rowH: number;
  plotH: number;
  totalH: number;
  lastPrice: number;
  liveHigh: number;
  liveLow: number;
}

/**
 * Follow the live candle only when it nears the plot edge.
 * Last price stays visible, and a tall ladder never leaves a blank band.
 */
export function followPriceScroll(args: FollowPriceScroll): number {
  const { maxPrice, tick, rowH, plotH, totalH, lastPrice } = args;
  if (!(tick > 0) || !(rowH > 0) || !(plotH > 0)) return clampPriceScroll(args.scrollY, totalH, plotH);
  if (totalH <= plotH) return (totalH - plotH) / 2;

  const liveHigh = Number.isFinite(args.liveHigh) ? Math.max(args.liveHigh, lastPrice) : lastPrice;
  const liveLow = Number.isFinite(args.liveLow) ? Math.min(args.liveLow, lastPrice) : lastPrice;
  const margin = Math.max(rowH * 2, plotH * 0.12);
  const rowTop = (price: number) => ((maxPrice - price) / tick) * rowH;
  const highY = rowTop(liveHigh);
  const lowY = rowTop(liveLow) + rowH;
  let scrollY = args.scrollY;

  if (lowY - highY > plotH - margin * 2) {
    const lastTop = rowTop(lastPrice);
    const lastBot = lastTop + rowH;
    if (lastTop < scrollY + margin) scrollY = lastTop - margin;
    if (lastBot > scrollY + plotH - margin) scrollY = lastBot - (plotH - margin);
  } else {
    if (highY < scrollY + margin) scrollY = highY - margin;
    if (lowY > scrollY + plotH - margin) scrollY = lowY - (plotH - margin);
  }
  return clampPriceScroll(scrollY, totalH, plotH);
}
