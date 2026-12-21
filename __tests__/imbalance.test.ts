import { stackedZoneBroken, stackedZones } from "@/lib/engine/imbalance";
import { applyTradeToCandle, createEmptyCandle } from "@/lib/engine/orderFlowEngine";
import type { FootprintCandle, NormalizedTrade } from "@/lib/types/market";

function trade(price: number, quantity: number, side: "buy" | "sell", timestamp: number): NormalizedTrade {
  return {
    id: `${timestamp}-${price}-${side}`,
    venue: "binance-futures",
    symbol: "BTCUSDT",
    timestamp,
    localTimestamp: timestamp,
    price,
    quantity,
    quoteVolume: price * quantity,
    side,
    marketType: "perpetual",
  };
}

function candleWithStacks(
  openTime: number,
  levels: Array<{ price: number; dir: "buy" | "sell" | "neutral" }>
): FootprintCandle {
  let candle = createEmptyCandle(openTime, "5m");
  for (const { price, dir } of levels) {
    if (dir === "buy") {
      candle = applyTradeToCandle(candle, trade(price, 0.1, "sell", openTime + 1), 10, 3);
      candle = applyTradeToCandle(candle, trade(price, 0.31, "buy", openTime + 2), 10, 3);
    } else if (dir === "sell") {
      candle = applyTradeToCandle(candle, trade(price, 0.31, "sell", openTime + 1), 10, 3);
      candle = applyTradeToCandle(candle, trade(price, 0.1, "buy", openTime + 2), 10, 3);
    } else {
      candle = applyTradeToCandle(candle, trade(price, 1, "sell", openTime + 1), 10, 3);
      candle = applyTradeToCandle(candle, trade(price, 1.2, "buy", openTime + 2), 10, 3);
    }
  }
  return candle;
}

function rangeCandle(openTime: number, high: number, low: number): FootprintCandle {
  let candle = createEmptyCandle(openTime, "5m");
  candle = applyTradeToCandle(candle, trade(high, 1, "buy", openTime + 1), 10, 3);
  candle = applyTradeToCandle(candle, trade(low, 1, "sell", openTime + 2), 10, 3);
  return candle;
}

describe("stacked imbalance zones", () => {
  const buyStack = candleWithStacks(0, [
    { price: 100, dir: "buy" },
    { price: 110, dir: "buy" },
    { price: 120, dir: "buy" },
  ]);
  const sellStack = candleWithStacks(0, [
    { price: 100, dir: "sell" },
    { price: 110, dir: "sell" },
    { price: 120, dir: "sell" },
  ]);

  test("buy stacks break when a later low trades below the zone", () => {
    expect(stackedZoneBroken({ dir: "buy", start: 100, end: 120 }, rangeCandle(300_000, 130, 100))).toBe(false);
    expect(stackedZoneBroken({ dir: "buy", start: 100, end: 120 }, rangeCandle(300_000, 130, 90))).toBe(true);
  });

  test("sell stacks break when a later high trades above the zone", () => {
    expect(stackedZoneBroken({ dir: "sell", start: 100, end: 120 }, rangeCandle(300_000, 120, 90))).toBe(false);
    expect(stackedZoneBroken({ dir: "sell", start: 100, end: 120 }, rangeCandle(300_000, 130, 90))).toBe(true);
  });

  test("unbroken zones extend through the latest candle", () => {
    const later = rangeCandle(300_000, 130, 105);
    const zones = stackedZones([buyStack, later], 3, 3);
    expect(zones).toHaveLength(1);
    expect(zones[0]).toMatchObject({ dir: "buy", start: 100, end: 120, fromIndex: 0, toIndex: 1, broken: false });
  });

  test("broken zones stop on the candle that broke them", () => {
    const hold = rangeCandle(300_000, 125, 105);
    const brk = rangeCandle(600_000, 125, 90);
    const after = rangeCandle(900_000, 140, 80);
    const zones = stackedZones([buyStack, hold, brk, after], 3, 3);
    expect(zones[0]).toMatchObject({ dir: "buy", fromIndex: 0, toIndex: 2, broken: true });
  });

  test("sell zones stop when price trades above the stack", () => {
    const hold = rangeCandle(300_000, 115, 90);
    const brk = rangeCandle(600_000, 130, 90);
    const zones = stackedZones([sellStack, hold, brk], 3, 3);
    expect(zones[0]).toMatchObject({ dir: "sell", start: 100, end: 120, fromIndex: 0, toIndex: 2, broken: true });
  });

  test("OHLC-only candles can still break a stacked zone", () => {
    const ohlc = { ...rangeCandle(300_000, 130, 90), ohlcOnly: true, tradeCount: 0, sortedPrices: [], levels: new Map() };
    expect(stackedZoneBroken({ dir: "buy", start: 100, end: 120 }, ohlc)).toBe(true);
  });
});
