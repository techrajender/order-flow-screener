import {
  LIQUIDATION_TOOLTIP_WIDTH,
  buildHeatmapLiquidationInsight,
  buildTimelineLiquidationInsight,
  heatmapClusterStrength,
} from "@/lib/engine/liquidationInsight";

describe("heatmapClusterStrength", () => {
  it("classifies pooled values relative to the map scale", () => {
    expect(heatmapClusterStrength(0, 100)).toBe("Minimal");
    expect(heatmapClusterStrength(4, 100)).toBe("Minimal");
    expect(heatmapClusterStrength(20, 100)).toBe("Low");
    expect(heatmapClusterStrength(50, 100)).toBe("Moderate");
    expect(heatmapClusterStrength(130, 100)).toBe("High");
    expect(heatmapClusterStrength(10, 0)).toBe("Moderate");
  });
});

describe("buildHeatmapLiquidationInsight", () => {
  it("explains the during-up vs after-down sequence for short clusters above price", () => {
    const insight = buildHeatmapLiquidationInsight({
      longNotional: 10,
      shortNotional: 90,
      price: 102,
      close: 100,
      scale: 50,
    });
    expect(insight.heading).toContain("Short liquidation cluster");
    expect(insight.summary).toMatch(/push price up/i);
    expect(insight.summary).toMatch(/go down/i);
    expect(insight.steps.map((s) => s.label)).toEqual([
      "1 Approach",
      "2 During",
      "3 Exhaustion",
      "4 After",
      "Watch",
    ]);
    expect(insight.bothSides).toHaveLength(2);
    expect(insight.bothSides?.[0].title).toMatch(/short liquidity/i);
    expect(insight.bothSides?.[1].title).toMatch(/long liquidity/i);
    expect(insight.bothSides?.[1].during).toMatch(/forced market sells/i);
    expect(insight.bothSides?.[1].after).toMatch(/bounce/i);
    expect(insight.footnote).toContain("10×");
  });

  it("explains the during-down vs after-bounce sequence for long clusters below price", () => {
    const insight = buildHeatmapLiquidationInsight({
      longNotional: 95,
      shortNotional: 5,
      price: 98,
      close: 100,
      scale: 50,
    });
    expect(insight.heading).toContain("Long liquidation cluster");
    expect(insight.summary).toMatch(/push price down/i);
    expect(insight.summary).toMatch(/bounce up/i);
    expect(insight.bothSides).toHaveLength(2);
    expect(insight.bothSides?.[0].title).toMatch(/short liquidity/i);
    expect(insight.bothSides?.[1].title).toMatch(/long liquidity/i);
  });

  it("handles mixed and minimal bands", () => {
    const mixed = buildHeatmapLiquidationInsight({
      longNotional: 50,
      shortNotional: 50,
      price: 100,
      close: 100,
      scale: 50,
    });
    expect(mixed.heading).toContain("Mixed");
    expect(mixed.bothSides).toHaveLength(2);

    const minimal = buildHeatmapLiquidationInsight({
      longNotional: 1,
      shortNotional: 1,
      price: 105,
      close: 100,
      scale: 100,
    });
    expect(minimal.heading).toContain("No major cluster");
    expect(minimal.steps).toHaveLength(0);
    expect(minimal.bothSides).toHaveLength(2);
  });

  it("uses a wider default width for liquidation tooltips", () => {
    expect(LIQUIDATION_TOOLTIP_WIDTH).toBeGreaterThanOrEqual(460);
  });
});

describe("buildTimelineLiquidationInsight", () => {
  it("labels cascade spikes and covers short, long, mixed, and quiet buckets", () => {
    const shortCascade = buildTimelineLiquidationInsight({
      longNotional: 10,
      shortNotional: 90,
      count: 4,
      isCascade: true,
    });
    expect(shortCascade.heading).toContain("Short liquidations (cascade)");
    expect(shortCascade.summary).toMatch(/pushed price up/i);
    expect(shortCascade.summary).toMatch(/drop after/i);
    expect(shortCascade.bothSides).toHaveLength(2);
    expect(shortCascade.bothSides?.[1].title).toMatch(/long liquidations/i);

    const longBucket = buildTimelineLiquidationInsight({
      longNotional: 80,
      shortNotional: 20,
      count: 3,
    });
    expect(longBucket.heading).toContain("Long liquidations");
    expect(longBucket.summary).toMatch(/bounce after/i);
    expect(longBucket.bothSides).toHaveLength(2);

    const mixed = buildTimelineLiquidationInsight({
      longNotional: 50,
      shortNotional: 50,
      count: 2,
    });
    expect(mixed.heading).toContain("Both sides");
    expect(mixed.bothSides).toHaveLength(2);

    const quiet = buildTimelineLiquidationInsight({
      longNotional: 0,
      shortNotional: 0,
      count: 0,
    });
    expect(quiet.heading).toContain("Quiet bucket");
    expect(quiet.bothSides).toHaveLength(2);
  });
});
