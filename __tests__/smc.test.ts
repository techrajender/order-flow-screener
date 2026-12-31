/**
 * @jest-environment node
 */
import {
  DEFAULT_SMC_SETTINGS,
  computeSmcStructure,
  normalizeSmcSettings,
  resolveLabelAlign,
  smcPresetPatch,
} from "@/lib/engine/smc";
import { createEmptyCandle } from "@/lib/engine/orderFlowEngine";
import type { FootprintCandle } from "@/lib/types/market";

function makeCandle(
  i: number,
  open: number,
  high: number,
  low: number,
  close: number,
  volume = 100
): FootprintCandle {
  return {
    ...createEmptyCandle(1_700_000_000_000 + i * 300_000, "5m"),
    open,
    high,
    low,
    close,
    volume,
    tradeCount: 10,
    maxVolumeAtLevel: volume,
    complete: true,
    ohlcOnly: true,
  };
}

describe("SMC market structure engine", () => {
  it("normalizes and clamps settings cleanly", () => {
    const s = normalizeSmcSettings({
      enabled: true,
      swingLength: 99,
      internalLength: 0,
      liquidityTolerancePct: 5,
      minFvgPct: -1,
      predictionHistoryCount: 200,
      labelSize: 3,
      bullColor: "not-a-hex",
      labelBos: "A VERY LONG LABEL NAME HERE",
    });
    expect(s.enabled).toBe(true);
    expect(s.swingLength).toBe(20);
    expect(s.internalLength).toBe(1);
    expect(s.liquidityTolerancePct).toBe(1);
    expect(s.minFvgPct).toBe(0);
    expect(s.predictionHistoryCount).toBe(40);
    expect(s.labelSize).toBe(8);
    expect(s.bullColor).toBe(DEFAULT_SMC_SETTINGS.bullColor);
    expect(s.labelBos.length).toBe(14);
  });

  it("stays empty when disabled or fewer than 6 bars", () => {
    const bars = Array.from({ length: 10 }, (_, i) => makeCandle(i, 100, 105, 95, 102));
    expect(computeSmcStructure(bars, { enabled: false }).breaks).toEqual([]);
    expect(computeSmcStructure(bars.slice(0, 5), { enabled: true }).breaks).toEqual([]);
  });

  it("detects causal BOS/CHoCH, swings, OBs, and FVGs", () => {
    // Uptrend wave -> pivot high -> pullback -> strong break up (BOS) + bullish FVG
    const ohlc: Array<[number, number, number, number]> = [
      [100, 102, 99, 101],
      [101, 104, 100, 103],
      [103, 108, 102, 107],
      [107, 112, 106, 111], // pivot high ~112
      [111, 111, 105, 106],
      [106, 107, 103, 104],
      [104, 105, 101, 102], // pivot low ~101
      [102, 105, 102, 104],
      [104, 107, 103, 106],
      [106, 114, 109, 113], // breaks > 112 & leaves FVG (109 > 107)
      [113, 118, 112, 117],
      [117, 120, 116, 119],
      [119, 121, 115, 116],
    ];
    const bars = ohlc.map(([o, h, l, c], i) => makeCandle(i, o, h, l, c));
    const res = computeSmcStructure(bars, {
      enabled: true,
      swingLength: 2,
      closedBarsOnly: false,
      hideMitigatedZones: false,
      showFvg: true,
      showOrderBlocks: true,
    });
    expect(res.swingPoints.some((s) => s.kind === "high" && s.price === 112)).toBe(true);
    expect(res.breaks.some((b) => b.direction === "bull" && b.price === 112)).toBe(true);
    expect(res.orderBlocks.length).toBeGreaterThan(0);
    expect(res.fvgs.some((f) => f.direction === "bull")).toBe(true);
  });

  it("computes projection candle and causal historical backtest when enabled", () => {
    const bars = Array.from({ length: 30 }, (_, i) => {
      const base = 100 + i * 1.2 + Math.sin(i * 0.7) * 3;
      return makeCandle(i, base, base + 2, base - 1.5, base + 1, 120 + (i % 5) * 20);
    });
    const res = computeSmcStructure(bars, {
      enabled: true,
      swingLength: 2,
      closedBarsOnly: true,
      showPredictionCandle: true,
      showPredictionHistory: true,
      predictionHistoryCount: 10,
    });
    expect(res.predictionCandle).not.toBeNull();
    expect(res.predictionCandle!.confidence).toBeGreaterThanOrEqual(50);
    expect(res.predictionCandle!.confidence).toBeLessThanOrEqual(72);
    expect(res.historicalPredictions.length).toBeGreaterThan(0);
    expect(res.predictionStats).not.toBeNull();
  });

  it("applies preset patches cleanly and keeps defaults off", () => {
    expect(DEFAULT_SMC_SETTINGS.enabled).toBe(false);
    expect(DEFAULT_SMC_SETTINGS.showInternal).toBe(false);
    expect(DEFAULT_SMC_SETTINGS.showPredictionCandle).toBe(false);
    expect(DEFAULT_SMC_SETTINGS.showPredictionHistory).toBe(false);
    expect(DEFAULT_SMC_SETTINGS.extendSweptLiquidity).toBe(false);
    expect(smcPresetPatch("allOn")).toMatchObject({ enabled: true, showInternal: true, showPremiumDiscount: true });
    expect(smcPresetPatch("minimal")).toMatchObject({ enabled: true, showFvg: false, hideSweptLiquidity: true });
    expect(smcPresetPatch("liquidity")).toMatchObject({ enabled: true, showOrderBlocks: false, showLiquidityPools: true });
    expect(smcPresetPatch("reset")).toEqual(DEFAULT_SMC_SETTINGS);
  });

  it("normalizes and resolves global and per-feature label alignment", () => {
    const s = normalizeSmcSettings({
      labelAlign: "right",
      fvgLabelAlign: "left",
      obLabelAlign: "invalid",
    });
    expect(s.labelAlign).toBe("right");
    expect(s.fvgLabelAlign).toBe("left");
    expect(s.obLabelAlign).toBe("default");
    expect(resolveLabelAlign(s.fvgLabelAlign, s.labelAlign)).toBe("left");
    expect(resolveLabelAlign(s.obLabelAlign, s.labelAlign)).toBe("right");
    expect(resolveLabelAlign(s.pdLabelAlign, s.labelAlign)).toBe("right");
  });
});
