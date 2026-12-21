// Footprint imbalance rules, evaluated at render / alert time so the ratio
// and minimum stack size can change without recomputing candles.

import type { FootprintCandle, FootprintLevel } from "@/lib/types/market";

/** Horizontal imbalance at a level for the chosen ratio (engine rule, evaluated at render time). */
export function imbalanceOf(level: FootprintLevel, ratio: number): "buy" | "sell" | null {
  if (level.bidVolume > 0 && level.askVolume / level.bidVolume >= ratio) return "buy";
  if (level.askVolume > 0 && level.bidVolume / level.askVolume >= ratio) return "sell";
  return null;
}

/** Runs of ≥ minLevels consecutive traded levels imbalanced in the same direction. */
export function stackedRuns(candle: FootprintCandle, ratio: number, minLevels: number) {
  const out: { dir: "buy" | "sell"; start: number; end: number }[] = [];
  const prices = candle.sortedPrices;
  let dir: "buy" | "sell" | null = null;
  let startIndex = 0;
  const flush = (endIndex: number) => {
    if (dir && endIndex - startIndex + 1 >= minLevels) out.push({ dir, start: prices[startIndex], end: prices[endIndex] });
  };
  for (let i = 0; i < prices.length; i++) {
    const level = candle.levels.get(prices[i]);
    const d = level ? imbalanceOf(level, ratio) : null;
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
export function stackedZones(candles: FootprintCandle[], ratio: number, minLevels: number): StackedZone[] {
  const zones: StackedZone[] = [];
  for (let i = 0; i < candles.length; i++) {
    const candle = candles[i];
    if (candle.tradeCount === 0) continue;
    for (const stack of stackedRuns(candle, ratio, minLevels)) {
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
