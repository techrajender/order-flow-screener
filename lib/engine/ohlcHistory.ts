// ============================================================
// OHLC HISTORY
// When trade-level footprint history hits its cap, older columns
// are filled from public klines: open, high, low, close, volume.
// ============================================================

import { TIMEFRAME_MS } from "@/lib/engine/orderFlowEngine";
import type { FootprintCandle, Timeframe } from "@/lib/types/market";

/** Full bid × ask footprint columns kept in memory. */
export const MAX_FOOTPRINT_CANDLES = 500;
/** Hard ceiling for chart columns, including older OHLC-only candles. */
export const MAX_CHART_CANDLES = 2048;
export const HISTORY_CANDLE_OPTIONS = [500, 1000, 1500, 2048] as const;
export type HistoryCandleLimit = (typeof HISTORY_CANDLE_OPTIONS)[number];

const HISTORY_CANDLE_SET = new Set<number>(HISTORY_CANDLE_OPTIONS);
let chartCandleLimit: HistoryCandleLimit = MAX_CHART_CANDLES;

export function sanitizeHistoryCandles(value: unknown): HistoryCandleLimit {
  return typeof value === "number" && HISTORY_CANDLE_SET.has(value) ? (value as HistoryCandleLimit) : MAX_CHART_CANDLES;
}

export function getChartCandleLimit(): HistoryCandleLimit {
  return chartCandleLimit;
}

export function setChartCandleLimit(value: unknown): HistoryCandleLimit {
  chartCandleLimit = sanitizeHistoryCandles(value);
  return chartCandleLimit;
}

export interface OhlcBar {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  tradeCount: number;
  takerBuyVolume: number;
}

/** Parse Binance kline rows into OHLC bars. */
export function parseOhlcKlines(rows: unknown[][]): OhlcBar[] {
  return rows
    .map((row) => ({
      openTime: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
      tradeCount: Number(row[8] ?? 0),
      takerBuyVolume: Number(row[9] ?? 0),
    }))
    .filter((bar) => Number.isFinite(bar.openTime) && bar.high > 0 && bar.low > 0 && bar.open > 0 && bar.close > 0);
}

/** Drop the price ladder and keep the candle's OHLC and volume. */
export function toOhlcOnly(candle: FootprintCandle): FootprintCandle {
  if (candle.ohlcOnly) return candle;
  return {
    ...candle,
    ohlcOnly: true,
    levels: new Map(),
    sortedPrices: [],
    maxVolumeAtLevel: 0,
  };
}

/** Build an OHLC-only chart column from a kline. */
export function candleFromOhlc(bar: OhlcBar, timeframe: Timeframe): FootprintCandle {
  const buy = Number.isFinite(bar.takerBuyVolume) ? Math.max(0, Math.min(bar.volume, bar.takerBuyVolume)) : 0;
  const delta = buy * 2 - bar.volume;
  return {
    openTime: bar.openTime,
    closeTime: bar.openTime + TIMEFRAME_MS[timeframe] - 1,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    volume: bar.volume,
    delta,
    cumulativeDelta: 0,
    levels: new Map(),
    sortedPrices: [],
    tradeCount: Number.isFinite(bar.tradeCount) ? bar.tradeCount : 0,
    maxVolumeAtLevel: 0,
    complete: true,
    venueVolumes: {},
    ohlcOnly: true,
  };
}

/**
 * Keep at most the configured chart-candle limit. Footprint ladders stay on the
 * newest MAX_FOOTPRINT_CANDLES; older columns collapse to OHLC.
 */
export function trimChartCandles(candles: FootprintCandle[], maxChart = getChartCandleLimit()): FootprintCandle[] {
  const cap = Math.min(MAX_CHART_CANDLES, Math.max(1, Math.floor(maxChart)));
  const sliced = candles.length > cap ? candles.slice(-cap) : candles;
  let footprint = 0;
  for (const candle of sliced) if (!candle.ohlcOnly) footprint += 1;
  if (footprint <= MAX_FOOTPRINT_CANDLES) return sliced === candles ? candles : sliced;
  let extra = footprint - MAX_FOOTPRINT_CANDLES;
  return sliced.map((candle) => {
    if (extra > 0 && !candle.ohlcOnly) {
      extra -= 1;
      return toOhlcOnly(candle);
    }
    return candle;
  });
}
