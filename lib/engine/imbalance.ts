// Footprint imbalance rules, evaluated at render / alert time so the ratio,
// comparison mode, minimum volume, zero-side handling, and minimum stack size
// can change without recomputing candles.

import type { FootprintCandle, FootprintLevel } from "@/lib/types/market";

export type ImbalanceMode = "horizontal" | "diagonal";

export interface ImbalanceOptions {
  /** Horizontal compares bid × ask at the same price; diagonal compares against the adjacent opposite tick. */
  mode: ImbalanceMode;
  /** Minimum volume on the winning side (0 = no filter). */
  minVolume: number;
  /** Treat a non-zero side vs 0 opposite volume as an imbalance. */
  zeroAsImbalance: boolean;
  buyColor: string | null; // null = theme buy colour
  sellColor: string | null; // null = theme sell colour
}

export const DEFAULT_IMBALANCE: ImbalanceOptions = {
  mode: "horizontal",
  minVolume: 0,
  zeroAsImbalance: false,
  buyColor: null,
  sellColor: null,
};

export const IMBALANCE_KEYS = [
  "mode",
  "minVolume",
  "zeroAsImbalance",
  "buyColor",
  "sellColor",
] as const satisfies readonly (keyof ImbalanceOptions)[];

export const IMBALANCE_MIN_VOLUME_PRESETS = [0, 1, 5, 10] as const;
export const IMBALANCE_MIN_VOLUME_LIMITS = { min: 0, max: 10_000, step: 0.5 } as const;

function sanitizeColor(value: unknown): string | null {
  if (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value)) return value;
  return null;
}

export function clampImbalanceMinVolume(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_IMBALANCE.minVolume;
  const { min, max, step } = IMBALANCE_MIN_VOLUME_LIMITS;
  const snapped = Math.round(value / step) * step;
  return Math.min(max, Math.max(min, Number(snapped.toFixed(2))));
}

export function sanitizeImbalance(saved: unknown): ImbalanceOptions {
  const raw = (saved ?? {}) as Partial<Record<keyof ImbalanceOptions, unknown>>;
  return {
    mode: raw.mode === "diagonal" ? "diagonal" : "horizontal",
    minVolume: clampImbalanceMinVolume(raw.minVolume),
    zeroAsImbalance: typeof raw.zeroAsImbalance === "boolean" ? raw.zeroAsImbalance : DEFAULT_IMBALANCE.zeroAsImbalance,
    buyColor: sanitizeColor(raw.buyColor),
    sellColor: sanitizeColor(raw.sellColor),
  };
}

export function sameImbalanceOptions(a: ImbalanceOptions, b: ImbalanceOptions): boolean {
  return IMBALANCE_KEYS.every((key) => a[key] === b[key]);
}

/**
 * Check imbalance at a level for the chosen ratio and options.
 * When `opposite` is provided, diagonal comparison uses those opposite-side
 * volumes instead of the same level's bid/ask.
 */
export function imbalanceOf(
  level: FootprintLevel,
  ratio: number,
  options?: Partial<Pick<ImbalanceOptions, "minVolume" | "zeroAsImbalance">>,
  opposite?: { bid: number; ask: number }
): "buy" | "sell" | null {
  const minVolume = options?.minVolume ?? 0;
  const zeroAsImbalance = options?.zeroAsImbalance ?? false;
  const oppBid = opposite ? opposite.bid : level.bidVolume;
  const oppAsk = opposite ? opposite.ask : level.askVolume;
  const buyOk =
    level.askVolume > 0 &&
    level.askVolume >= minVolume &&
    (oppBid > 0 ? level.askVolume / oppBid >= ratio : zeroAsImbalance);
  const sellOk =
    level.bidVolume > 0 &&
    level.bidVolume >= minVolume &&
    (oppAsk > 0 ? level.bidVolume / oppAsk >= ratio : zeroAsImbalance);
  if (buyOk && !sellOk) return "buy";
  if (sellOk && !buyOk) return "sell";
  if (buyOk && sellOk) {
    const buyStrength = oppBid > 0 ? level.askVolume / oppBid : Infinity;
    const sellStrength = oppAsk > 0 ? level.bidVolume / oppAsk : Infinity;
    return buyStrength >= sellStrength ? "buy" : "sell";
  }
  return null;
}

/** Imbalance at `candle.sortedPrices[index]`, supporting horizontal and diagonal comparison. */
export function imbalanceAtIndex(
  candle: FootprintCandle,
  index: number,
  ratio: number,
  options?: Partial<ImbalanceOptions>,
  tickSize = 0
): "buy" | "sell" | null {
  const prices = candle.sortedPrices;
  const level = candle.levels.get(prices[index]);
  if (!level) return null;
  if (options?.mode !== "diagonal") {
    return imbalanceOf(level, ratio, options);
  }
  const price = prices[index];
  const prevPrice = index > 0 ? prices[index - 1] : undefined;
  const nextPrice = index + 1 < prices.length ? prices[index + 1] : undefined;
  const adjBelow = prevPrice !== undefined && (tickSize <= 0 || price - prevPrice <= tickSize * 1.5);
  const adjAbove = nextPrice !== undefined && (tickSize <= 0 || nextPrice - price <= tickSize * 1.5);
  const bidBelow = adjBelow ? (candle.levels.get(prevPrice)?.bidVolume ?? 0) : 0;
  const askAbove = adjAbove ? (candle.levels.get(nextPrice)?.askVolume ?? 0) : 0;
  return imbalanceOf(level, ratio, options, { bid: bidBelow, ask: askAbove });
}

/** Look up `level.price` in `candle.sortedPrices` and evaluate its imbalance. */
export function imbalanceForLevel(
  candle: FootprintCandle,
  level: FootprintLevel,
  ratio: number,
  options?: Partial<ImbalanceOptions>,
  tickSize = 0
): "buy" | "sell" | null {
  if (options?.mode !== "diagonal") {
    return imbalanceOf(level, ratio, options);
  }
  const prices = candle.sortedPrices;
  let lo = 0;
  let hi = prices.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const p = prices[mid];
    if (p === level.price) return imbalanceAtIndex(candle, mid, ratio, options, tickSize);
    if (p < level.price) lo = mid + 1;
    else hi = mid - 1;
  }
  return imbalanceOf(level, ratio, options, { bid: 0, ask: 0 });
}

/** Runs of ≥ minLevels consecutive traded levels imbalanced in the same direction. */
export function stackedRuns(
  candle: FootprintCandle,
  ratio: number,
  minLevels: number,
  options?: Partial<ImbalanceOptions>,
  tickSize = 0
) {
  const out: { dir: "buy" | "sell"; start: number; end: number }[] = [];
  const prices = candle.sortedPrices;
  let dir: "buy" | "sell" | null = null;
  let startIndex = 0;
  const flush = (endIndex: number) => {
    if (dir && endIndex - startIndex + 1 >= minLevels) out.push({ dir, start: prices[startIndex], end: prices[endIndex] });
  };
  for (let i = 0; i < prices.length; i++) {
    const d = imbalanceAtIndex(candle, i, ratio, options, tickSize);
    if (d !== dir) {
      flush(i - 1);
      dir = d;
      startIndex = i;
    }
  }
  flush(prices.length - 1);
  return out;
}

/** A stacked imbalance drawn as support (buy) or resistance (sell) until price breaks it. */
export interface StackedZone {
  dir: "buy" | "sell";
  start: number;
  end: number;
  fromIndex: number;
  /** Last candle the zone is drawn through: the break candle, or the latest candle. */
  toIndex: number;
  broken: boolean;
}

/** Buy stacks hold as support until a later low trades below them; sell stacks hold as resistance until a later high trades above them. */
export function stackedZoneBroken(
  zone: { dir: "buy" | "sell"; start: number; end: number },
  candle: FootprintCandle
): boolean {
  if (candle.ohlcOnly) {
    if (!Number.isFinite(candle.low) || !Number.isFinite(candle.high)) return false;
    return zone.dir === "buy" ? candle.low < zone.start : candle.high > zone.end;
  }
  if (candle.tradeCount === 0) return false;
  return zone.dir === "buy" ? candle.low < zone.start : candle.high > zone.end;
}

/** Stacked-imbalance zones from each candle, extended right until a later candle breaks them. */
export function stackedZones(
  candles: FootprintCandle[],
  ratio: number,
  minLevels: number,
  options?: Partial<ImbalanceOptions>,
  tickSize = 0
): StackedZone[] {
  const zones: StackedZone[] = [];
  for (let i = 0; i < candles.length; i++) {
    const candle = candles[i];
    if (candle.tradeCount === 0) continue;
    for (const stack of stackedRuns(candle, ratio, minLevels, options, tickSize)) {
      let toIndex = candles.length - 1;
      let broken = false;
      for (let j = i + 1; j < candles.length; j++) {
        if (!stackedZoneBroken(stack, candles[j])) continue;
        toIndex = j;
        broken = true;
        break;
      }
      zones.push({ ...stack, fromIndex: i, toIndex, broken });
    }
  }
  return zones;
}
