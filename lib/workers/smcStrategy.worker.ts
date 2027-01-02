/// <reference lib="webworker" />

import { evaluateSmcStrategy, sanitizeSmcStrategySettings, type SmcStrategyBar, type SmcStrategySettings } from "@/lib/engine/smcStrategy";
import { createEmptyCandle } from "@/lib/engine/orderFlowEngine";
import type { FootprintCandle, Timeframe } from "@/lib/types/market";

export interface SmcStrategyWorkerRequest {
  id: number;
  symbol: string;
  timeframe: Timeframe;
  bars: SmcStrategyBar[];
  settings: SmcStrategySettings;
  price: number;
  openSide?: "buy" | "sell" | null;
}

function candlesFromBars(bars: SmcStrategyBar[], timeframe: Timeframe): FootprintCandle[] {
  return bars.map((bar) => ({
    ...createEmptyCandle(bar.openTime, timeframe),
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    volume: bar.volume,
    complete: true,
    ohlcOnly: true,
  }));
}

self.onmessage = (event: MessageEvent<SmcStrategyWorkerRequest>) => {
  const request = event.data;
  const settings = sanitizeSmcStrategySettings(request.settings);
  const signal = evaluateSmcStrategy(candlesFromBars(request.bars, request.timeframe), settings, request.price, request.openSide);
  self.postMessage({ id: request.id, symbol: request.symbol, signal });
};
