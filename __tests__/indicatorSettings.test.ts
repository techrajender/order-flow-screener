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
      ohlcStrip: false,
      summaryRows: false,
      deltaChange: false,
      lastPrice: false,
      backgroundGrid: false,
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
      ohlcStrip: false,
      summaryRows: false,
      deltaChange: false,
      lastPrice: false,
      backgroundGrid: false,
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
    expect(sanitizeIndicators({ vwap: "no", valueAreaPct: 70, imbalanceRatio: 9, vwapColor: "red" })).toEqual(DEFAULT_INDICATORS);
    expect(sanitizeIndicators(null)).toEqual(DEFAULT_INDICATORS);
  });
});
