// ============================================================
// OHLC HISTORY
// When trade-level footprint history hits its cap, older columns
// are filled from public klines: open, high, low, close, volume.
// ============================================================

import { TIMEFRAME_MS } from "@/lib/engine/orderFlowEngine";
import type { FootprintCandle, Timeframe } from "@/lib/types/market";

/** Minimum user-configurable chart-candle history limit. */
export const MIN_CHART_CANDLES = 50;
/** Default chart-candle history limit on first load / reset. */
export const DEFAULT_CHART_CANDLES = 2048;
/** Hard ceiling for chart columns and full bid × ask footprint ladders. */
export const MAX_CHART_CANDLES = 5116;
/** Footprint ladders follow the selected history-candle limit, up to the chart ceiling. */
export const MAX_FOOTPRINT_CANDLES = MAX_CHART_CANDLES;
export const HISTORY_CANDLE_OPTIONS = [500, 1000, 2048, 5116] as const;
export type HistoryCandleLimit = number;

let chartCandleLimit: HistoryCandleLimit = DEFAULT_CHART_CANDLES;

export function sanitizeHistoryCandles(value: unknown): HistoryCandleLimit {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_CHART_CANDLES;
  return Math.min(MAX_CHART_CANDLES, Math.max(MIN_CHART_CANDLES, Math.round(value)));
}

export function getChartCandleLimit(): HistoryCandleLimit {
  return chartCandleLimit;
}

/** Full footprint ladders load for the selected history-candle count. */
export function getFootprintCandleLimit(): HistoryCandleLimit {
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
  const hasTaker = Number.isFinite(bar.takerBuyVolume);
  const buy = hasTaker ? Math.max(0, Math.min(bar.volume, bar.takerBuyVolume)) : 0;
  const delta = hasTaker ? buy * 2 - bar.volume : 0;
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
 * Keep at most the configured chart-candle limit. Footprint ladders stay on
 * every kept column; OHLC-only is reserved for candles that never received prints.
 */
export function trimChartCandles(candles: FootprintCandle[], maxChart = getChartCandleLimit()): FootprintCandle[] {
  const cap = Math.min(MAX_CHART_CANDLES, Math.max(1, Math.floor(maxChart)));
  return candles.length > cap ? candles.slice(-cap) : candles;
}
