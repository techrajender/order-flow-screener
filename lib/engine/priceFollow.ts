// ============================================================
// FOOTPRINT PRICE FOLLOW
// Keep the live candle on screen without recentering every tick
// or leaving empty space above/below a ladder that fills the plot.
// ============================================================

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
    scrollY = rowTop(lastPrice) + rowH / 2 - plotH / 2;
  } else {
    if (highY < scrollY + margin) scrollY = highY - margin;
    if (lowY > scrollY + plotH - margin) scrollY = lowY - (plotH - margin);
  }
  return clampPriceScroll(scrollY, totalH, plotH);
}
