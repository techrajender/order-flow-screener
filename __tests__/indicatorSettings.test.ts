/**
 * @jest-environment node
 */
import { DEFAULT_INDICATORS, sanitizeIndicators } from "@/lib/store/uiStore";

describe("indicator settings", () => {
  it("restores every saved indicator the user selected", () => {
    expect(sanitizeIndicators({
      ...DEFAULT_INDICATORS,
      vwap: false,
      vwapBands: true,
      vwapColor: "#ff5c74",
      sessionPoc: false,
      valueArea: false,
      valueAreaPct: 0.8,
      sessionHighLow: true,
      pocColor: "#2fd897",
      imbalances: false,
      imbalanceRatio: 2.5,
      stackedImbalances: false,
      stackedLevels: 5,
      supportResistance: false,
      candlePoc: false,
      candlePocColor: "#4f8cff",
      ohlcStrip: false,
      summaryRows: false,
      deltaChange: false,
      lastPrice: false,
      backgroundGrid: false,
      scaleTextWithZoom: true,
      textSize: "large",
      textMinSize: 8,
      textMaxSize: 28,
      liquidations: false,
      bigTrades: false,
      bigTradeRatio: 20,
      venueBadges: false,
      absorption: false,
      icebergs: false,
      priorDay: true,
      nakedPocs: true,
    })).toEqual({
      vwap: false,
      vwapBands: true,
      vwapColor: "#ff5c74",
      sessionPoc: false,
      valueArea: false,
      valueAreaPct: 0.8,
      sessionHighLow: true,
      pocColor: "#2fd897",
      imbalances: false,
      imbalanceRatio: 2.5,
      stackedImbalances: false,
      stackedLevels: 5,
      supportResistance: false,
      candlePoc: false,
      candlePocColor: "#4f8cff",
      ohlcStrip: false,
      summaryRows: false,
      deltaChange: false,
      lastPrice: false,
      backgroundGrid: false,
      scaleTextWithZoom: true,
      textSize: "large",
      textMinSize: 8,
      textMaxSize: 28,
      liquidations: false,
      bigTrades: false,
      bigTradeRatio: 20,
      venueBadges: false,
      absorption: false,
      icebergs: false,
      priorDay: true,
      nakedPocs: true,
    });
  });

  it("falls back to defaults for missing or invalid fields", () => {
    expect(sanitizeIndicators({ vwap: "no", valueAreaPct: 70, imbalanceRatio: "9", vwapColor: "red", candlePocColor: "blue", textSize: "huge", textMinSize: 3, textMaxSize: 40 })).toEqual(DEFAULT_INDICATORS);
    expect(sanitizeIndicators({ ...DEFAULT_INDICATORS, candlePocColor: "#1e40af" }).candlePocColor).toBe("#1e40af");
    expect(sanitizeIndicators({ ...DEFAULT_INDICATORS, candlePocColor: null }).candlePocColor).toBe("#1e40af");
    expect(sanitizeIndicators(null)).toEqual(DEFAULT_INDICATORS);
  });

  it("keeps a user-defined imbalance ratio and clamps values outside the range", () => {
    expect(sanitizeIndicators({ ...DEFAULT_INDICATORS, imbalanceRatio: 3.5 }).imbalanceRatio).toBe(3.5);
    expect(sanitizeIndicators({ ...DEFAULT_INDICATORS, imbalanceRatio: 9 }).imbalanceRatio).toBe(9);
    expect(sanitizeIndicators({ ...DEFAULT_INDICATORS, imbalanceRatio: 0.4 }).imbalanceRatio).toBe(1.5);
    expect(sanitizeIndicators({ ...DEFAULT_INDICATORS, imbalanceRatio: 40 }).imbalanceRatio).toBe(40);
    expect(sanitizeIndicators({ ...DEFAULT_INDICATORS, imbalanceRatio: 150 }).imbalanceRatio).toBe(100);
  });
});
