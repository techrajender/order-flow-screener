import {
  DEFAULT_IMBALANCE,
  imbalanceForLevel,
  imbalanceOf,
  sanitizeImbalance,
  stackedRuns,
  stackedZoneBroken,
  stackedZones,
} from "@/lib/engine/imbalance";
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

describe("imbalance options", () => {
  test("sanitizes imbalance settings and clamps min volume", () => {
    expect(sanitizeImbalance({ mode: "diagonal", minVolume: 2.3, zeroAsImbalance: true, buyColor: "#2fd897", sellColor: "#ff5c74" })).toEqual({
      mode: "diagonal",
      minVolume: 2.5,
      zeroAsImbalance: true,
      buyColor: "#2fd897",
      sellColor: "#ff5c74",
    });
    expect(sanitizeImbalance({ mode: "invalid", minVolume: -4, zeroAsImbalance: "yes", buyColor: "green", sellColor: "#12" })).toEqual(DEFAULT_IMBALANCE);
    expect(sanitizeImbalance({ minVolume: 50_000 }).minVolume).toBe(10_000);
  });

  test("applies minVolume filter and zero-side handling", () => {
    const smallLevel = {
      price: 100,
      bidVolume: 0.1,
      askVolume: 0.4,
      totalVolume: 0.5,
      delta: 0.3,
      tradeCount: 2,
      buyTrades: 1,
      sellTrades: 1,
      maxTradeSize: 0.4,
      imbalance: "ask" as const,
      isHighVolume: false,
      zScore: 0,
    };
    expect(imbalanceOf(smallLevel, 3)).toBe("buy");
    expect(imbalanceOf(smallLevel, 3, { minVolume: 1 })).toBeNull();

    const zeroBidLevel = {
      price: 100,
      bidVolume: 0,
      askVolume: 2,
      totalVolume: 2,
      delta: 2,
      tradeCount: 1,
      buyTrades: 1,
      sellTrades: 0,
      maxTradeSize: 2,
      imbalance: "neutral" as const,
      isHighVolume: false,
      zScore: 0,
    };
    expect(imbalanceOf(zeroBidLevel, 3, { zeroAsImbalance: false })).toBeNull();
    expect(imbalanceOf(zeroBidLevel, 3, { zeroAsImbalance: true })).toBe("buy");
    expect(imbalanceOf(zeroBidLevel, 3, { zeroAsImbalance: true, minVolume: 5 })).toBeNull();
  });

  test("compares diagonally against adjacent tick levels and treats price gaps as zero opposite volume", () => {
    let candle = createEmptyCandle(0, "5m");
    // 100: bid 1, ask 10  |  110: bid 2, ask 10  |  130 (gap at 120): bid 1, ask 4
    candle = applyTradeToCandle(candle, trade(100, 1, "sell", 1), 10, 3);
    candle = applyTradeToCandle(candle, trade(100, 10, "buy", 2), 10, 3);
    candle = applyTradeToCandle(candle, trade(110, 2, "sell", 3), 10, 3);
    candle = applyTradeToCandle(candle, trade(110, 10, "buy", 4), 10, 3);
    candle = applyTradeToCandle(candle, trade(130, 1, "sell", 5), 10, 3);
    candle = applyTradeToCandle(candle, trade(130, 4, "buy", 6), 10, 3);

    const lvl110 = candle.levels.get(110)!;
    // Diagonal buy at 110 compares ask(10) at 110 against bid(1) at 100 -> 10x buy imbalance.
    expect(imbalanceForLevel(candle, lvl110, 3, { mode: "diagonal" }, 10)).toBe("buy");
    // Gap below 130 (no 120 level): treated as 0 opposite bid -> neutral unless zeroAsImbalance is true.
    const lvl130 = candle.levels.get(130)!;
    expect(imbalanceForLevel(candle, lvl130, 3, { mode: "diagonal", zeroAsImbalance: false }, 10)).toBeNull();
    expect(imbalanceForLevel(candle, lvl130, 3, { mode: "diagonal", zeroAsImbalance: true }, 10)).toBe("buy");
    // With zeroAsImbalance on, 110's missing 120 ask makes its sell side ∞, splitting the stack [buy, sell, buy].
    expect(stackedRuns(candle, 3, 2, { mode: "diagonal", zeroAsImbalance: true }, 10)).toEqual([]);
    expect(stackedRuns(candle, 3, 1, { mode: "diagonal", zeroAsImbalance: false }, 10)).toEqual([{ dir: "buy", start: 110, end: 110 }]);

    // Filling consecutive adjacent ticks builds a diagonal stacked run (110 and 120 both buy-imbalanced).
    candle = applyTradeToCandle(candle, trade(120, 1, "sell", 7), 10, 3);
    candle = applyTradeToCandle(candle, trade(120, 10, "buy", 8), 10, 3);
    expect(stackedRuns(candle, 3, 2, { mode: "diagonal", zeroAsImbalance: false }, 10)).toEqual([
      { dir: "buy", start: 110, end: 130 },
    ]);
  });
});
