import {
  DEFAULT_CANDLE_VA,
  clampCandleVaBorderWidth,
  clampCandleVaOpacity,
  clampCandleVaPct,
  computeCandleValueArea,
  sanitizeCandleVa,
} from "@/lib/engine/candleValueArea";
import { applyTradeToCandle, createEmptyCandle } from "@/lib/engine/orderFlowEngine";
import type { NormalizedTrade } from "@/lib/types/market";

function makeTrade(price: number, quantity: number, timestamp: number): NormalizedTrade {
  return {
    id: `${timestamp}-${price}`,
    venue: "binance-futures",
    symbol: "BTCUSDT",
    timestamp,
    localTimestamp: timestamp,
    price,
    quantity,
    quoteVolume: price * quantity,
    side: "buy",
    marketType: "perpetual",
  };
}

describe("candleValueArea", () => {
  test("computes POC, VAH, and VAL around the busiest level for default and custom percentages", () => {
    // Levels: 100(10), 110(20), 120(40 - POC), 130(20), 140(10) => total 100
    let candle = createEmptyCandle(0, "5m");
    candle = applyTradeToCandle(candle, makeTrade(100, 10, 1), 10, 3);
    candle = applyTradeToCandle(candle, makeTrade(110, 20, 2), 10, 3);
    candle = applyTradeToCandle(candle, makeTrade(120, 40, 3), 10, 3);
    candle = applyTradeToCandle(candle, makeTrade(130, 20, 4), 10, 3);
    candle = applyTradeToCandle(candle, makeTrade(140, 10, 5), 10, 3);

    // 40% is covered by POC alone.
    expect(computeCandleValueArea(candle, 40)).toEqual({ poc: 120, vah: 120, val: 120 });
    // 60% expands upward first on tie (130 over 110): 40 + 20 = 60.
    expect(computeCandleValueArea(candle, 60)).toEqual({ poc: 120, vah: 130, val: 120 });
    // 70% (default) expands to include 110: 40 + 20 + 20 = 80.
    expect(computeCandleValueArea(candle, 70)).toEqual({ poc: 120, vah: 130, val: 110 });
    // 95% includes the entire candle.
    expect(computeCandleValueArea(candle, 95)).toEqual({ poc: 120, vah: 140, val: 100 });
  });

  test("returns null for empty or OHLC-only candles", () => {
    const empty = createEmptyCandle(0, "5m");
    expect(computeCandleValueArea(empty, 70)).toBeNull();

    const ohlc = { ...empty, ohlcOnly: true, volume: 100 };
    expect(computeCandleValueArea(ohlc, 70)).toBeNull();
  });

  test("clamps and sanitizes candle VA options", () => {
    expect(clampCandleVaPct(3)).toBe(10);
    expect(clampCandleVaPct(120)).toBe(99);
    expect(clampCandleVaPct(68.4)).toBe(68);
    expect(clampCandleVaPct("bad")).toBe(DEFAULT_CANDLE_VA.pct);

    expect(clampCandleVaOpacity(-1)).toBe(0);
    expect(clampCandleVaOpacity(1.5)).toBe(1);
    expect(clampCandleVaOpacity(0.32)).toBe(0.3);

    expect(clampCandleVaBorderWidth(0)).toBe(1);
    expect(clampCandleVaBorderWidth(10)).toBe(4);
    expect(clampCandleVaBorderWidth(2.6)).toBe(3);

    expect(
      sanitizeCandleVa({
        enabled: false,
        pct: 75.2,
        color: "#12ab34",
        opacity: 0.44,
        borderStyle: "dashed",
        borderWidth: 2,
        borderColor: "#ff5c74",
        borderOpacity: 0.72,
      })
    ).toEqual({
      enabled: false,
      pct: 75,
      color: "#12ab34",
      opacity: 0.45,
      borderStyle: "dashed",
      borderWidth: 2,
      borderColor: "#ff5c74",
      borderOpacity: 0.7,
    });
    expect(sanitizeCandleVa({ color: null, borderStyle: "dotted", borderColor: null })).toEqual({
      ...DEFAULT_CANDLE_VA,
      color: null,
      borderStyle: "dotted",
      borderColor: null,
    });
    expect(
      sanitizeCandleVa({ enabled: "no", pct: NaN, color: "red", opacity: "hi", borderStyle: "zigzag", borderWidth: "big", borderColor: "blue" })
    ).toEqual(DEFAULT_CANDLE_VA);
  });
});
