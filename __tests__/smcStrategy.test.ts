/**
 * @jest-environment node
 */
import { createEmptyCandle } from "@/lib/engine/orderFlowEngine";
import {
  DEFAULT_SMC_STRATEGY_SETTINGS,
  applyRiskLevels,
  decideSmcExecution,
  evaluateSmcStrategy,
  passesSmcConditions,
  sanitizeSmcStrategySettings,
  sanitizeStrategyBook,
  scoreSmcConfluence,
  unrealizedLossPct,
} from "@/lib/engine/smcStrategy";
import { strategyDefaultSnapshot, strategyGuide } from "@/lib/engine/strategyDetails";
import { applyStrategyPreset, defaultStrategyProfile, profileToSettings, STRATEGY_CATALOG, sanitizeStrategyProfiles } from "@/lib/engine/strategyProfiles";
import type { FootprintCandle } from "@/lib/types/market";

function makeCandle(i: number, open: number, high: number, low: number, close: number): FootprintCandle {
  return {
    ...createEmptyCandle(1_700_000_000_000 + i * 300_000, "5m"),
    open,
    high,
    low,
    close,
    volume: 100,
    tradeCount: 10,
    maxVolumeAtLevel: 100,
    complete: true,
    ohlcOnly: true,
  };
}

describe("SMC strategy settings", () => {
  it("defaults to off and clamps risk percentages", () => {
    expect(DEFAULT_SMC_STRATEGY_SETTINGS.enabled).toBe(false);
    const next = sanitizeSmcStrategySettings({
      enabled: true,
      qty: 0,
      minLossPct: 2,
      maxLossPct: 1,
      slPct: 9,
      tpPct: 80,
      scanIntervalSec: 1,
      scripts: ["btcusdt", "BTCUSDT", "ethusdt"],
      timeframe: "5m",
    });
    expect(next.enabled).toBe(true);
    expect(next.qty).toBe(0.001);
    expect(next.minLossPct).toBe(2);
    expect(next.maxLossPct).toBe(2);
    expect(next.slPct).toBe(2);
    expect(next.tpPct).toBe(50);
    expect(next.scanIntervalSec).toBe(5);
    expect(next.scripts).toEqual(["BTCUSDT", "ETHUSDT"]);
    expect(next.timeframe).toBe("5m");
    expect(next.strategies).toEqual(DEFAULT_SMC_STRATEGY_SETTINGS.strategies);
  });

  it("keeps only known strategies the user selected", () => {
    const next = sanitizeSmcStrategySettings({
      strategies: ["sweepReversal", "nope", "zoneRetest", "sweepReversal"],
    });
    expect(next.strategies).toEqual(["sweepReversal", "zoneRetest"]);
    expect(sanitizeSmcStrategySettings({ strategies: [] }).strategies).toEqual([]);
  });

  it("saves named algos and keeps each one on or off", () => {
    const book = sanitizeStrategyBook({
      enabled: true,
      algos: [
        { id: "algo-1", name: "BTC sweep", enabled: true, qty: 0.02, strategies: ["sweepReversal"] },
        { id: "algo-1", name: "dup", enabled: true },
        { id: "algo-2", name: "ETH retest", enabled: false, strategies: ["zoneRetest"] },
      ],
      selectedAlgoId: "algo-2",
    });
    expect(book.enabled).toBe(true);
    expect(book.algos).toHaveLength(2);
    expect(book.algos[0]).toMatchObject({ id: "algo-1", name: "BTC sweep", enabled: true, qty: 0.02 });
    expect(book.algos[1]).toMatchObject({ id: "algo-2", name: "ETH retest", enabled: false });
    expect(book.selectedAlgoId).toBe("algo-2");
  });

  it("explains each catalog strategy and shows catalog defaults", () => {
    for (const item of STRATEGY_CATALOG) {
      const guide = strategyGuide(item.id);
      const defaults = strategyDefaultSnapshot(item.id);
      expect(guide.summary).toMatch(/\w/);
      expect(guide.steps.length).toBeGreaterThanOrEqual(4);
      expect(guide.long.length).toBeGreaterThan(0);
      expect(guide.short.length).toBeGreaterThan(0);
      expect(defaults.group).toBe(item.group === "reversal" ? "Reversal" : "Continuation");
      expect(defaults.rows.find((row) => row.label === "Execution")?.value).toBe("Manual Confirm");
      expect(defaults.rows.find((row) => row.label === "Min score")?.value).toBe("6 / 10");
      expect(defaults.sessions).toEqual(["Asian", "London", "New York", "LON-NY Overlap"]);
    }
    expect(strategyDefaultSnapshot("chochReversal").enabled).toBe(true);
    expect(strategyDefaultSnapshot("zoneRetest").enabled).toBe(false);
    expect(strategyDefaultSnapshot("chochReversal").rows.find((row) => row.label === "Stop loss")?.value).toBe("0.6%");
  });

  it("keeps the six manager strategies and custom copies", () => {
    const profiles = sanitizeStrategyProfiles([
      { id: "chochReversal", enabled: true },
      { id: "custom-1", baseId: "obReversal", name: "OB copy", custom: true, enabled: false },
    ]);
    expect(profiles.filter((profile) => !profile.custom)).toHaveLength(6);
    expect(profiles.find((profile) => profile.id === "chochReversal")?.enabled).toBe(true);
    expect(profiles.find((profile) => profile.id === "custom-1")?.name).toBe("OB copy");
    expect(profiles.find((profile) => profile.id === "chochReversal")?.sessions.overlap).toBe(true);
    expect(profiles.find((profile) => profile.id === "chochReversal")?.confluenceWeights.htfAlignment).toBe(2);
  });

  it("applies a conservative preset to the selected strategy", () => {
    const next = applyStrategyPreset(defaultStrategyProfile(STRATEGY_CATALOG[0]), "conservative");
    expect(next.confluence.minScore).toBe(8);
    expect(next.executionMode).toBe("confirm");
    expect(next.maxOpen).toBe(1);
  });

  it("keeps risk settings per script and uses them when mapping a strategy", () => {
    const [profile] = sanitizeStrategyProfiles([
      {
        id: "chochReversal",
        enabled: true,
        scripts: ["btcusdt"],
        qty: 0.01,
        slPct: 0.6,
        tpPct: 1.2,
        scriptRisk: { btcusdt: { qty: 0.2, slPct: 1, tpPct: 2, minLossPct: 0.5, maxLossPct: 2, maxOpen: 1 } },
      },
    ]);
    expect(profile.scripts).toEqual(["BTCUSDT"]);
    expect(profile.scriptRisk.BTCUSDT).toMatchObject({ qty: 0.2, slPct: 1, tpPct: 2, maxOpen: 1, slTpMode: "pct", riskReward: 2 });
    expect(profileToSettings(profile, ["ETHUSDT"], "BTCUSDT")).toMatchObject({ qty: 0.2, slPct: 1, tpPct: 2 });
    expect(profileToSettings(profile, ["ETHUSDT"], "ETHUSDT").qty).toBe(0.01);
    const conservative = applyStrategyPreset(profile, "conservative");
    expect(conservative.scriptRisk.BTCUSDT).toMatchObject({ slPct: 0.4, tpPct: 0.8, maxOpen: 1 });
  });

  it("holds a setup when required conditions or the confluence score fail", () => {
    const rules = sanitizeSmcStrategySettings({
      rules: {
        conditions: { primary: true, liquiditySweep: true, orderBlock: false, fairValueGap: false, structureValidation: true },
        confluence: { minScore: 6 },
      },
    }).rules;
    expect(passesSmcConditions("buy", { primary: true, sweep: false, orderBlock: true, fairValueGap: true, structure: true }, rules)).toBe(false);
    expect(
      scoreSmcConfluence(
        {
          htfAlignment: true,
          primaryConfirmed: true,
          validOrderBlock: false,
          activeFvg: false,
          liquiditySweep: false,
          sessionTiming: true,
          entryCandle: true,
        },
        rules
      )
    ).toBe(6);
  });
});

describe("SMC strategy risk and execution", () => {
  const settings = sanitizeSmcStrategySettings({
    enabled: true,
    qty: 0.05,
    minLossPct: 0.4,
    maxLossPct: 1.2,
    slPct: 0.6,
    tpPct: 1.5,
    scripts: ["BTCUSDT"],
  });

  it("widens a tight stop to the minimum loss and rejects a wide stop", () => {
    const tight = applyRiskLevels("buy", 100, 99.9, settings);
    expect(tight).not.toBeNull();
    expect(tight!.sl).toBeCloseTo(99.6, 5);
    expect(tight!.tp).toBeCloseTo(101.5, 5);
    expect(applyRiskLevels("sell", 100, 102, settings)).toBeNull();
  });

  it("holds while the strategy is off and opens only for selected scripts", () => {
    const signal = {
      action: "open" as const,
      side: "buy" as const,
      reason: "SSL sweep",
      entry: 100,
      sl: 99.4,
      tp: 101.5,
      score: 4,
      strategyId: "sweepReversal" as const,
    };
    expect(
      decideSmcExecution({
        settings: { ...settings, strategies: [] },
        symbol: "BTCUSDT",
        signal,
        price: 100,
        openTrades: [],
      }).reason
    ).toMatch(/Select a strategy/);
    expect(
      decideSmcExecution({
        settings: { ...settings, enabled: false },
        symbol: "BTCUSDT",
        signal,
        price: 100,
        openTrades: [],
      }).action
    ).toBe("hold");
    expect(
      decideSmcExecution({
        settings,
        symbol: "ETHUSDT",
        signal,
        price: 100,
        openTrades: [],
      }).reason
    ).toMatch(/not selected/);
    const open = decideSmcExecution({
      settings,
      symbol: "BTCUSDT",
      signal,
      price: 100,
      openTrades: [],
    });
    expect(open).toMatchObject({ action: "open", side: "buy", qty: 0.05, sl: 99.4, tp: 101.5, strategyId: "sweepReversal" });
  });

  it("keeps an open algo trade until stop loss or take profit", () => {
    expect(unrealizedLossPct("buy", 100, 98.5)).toBeCloseTo(1.5, 5);
    const hold = decideSmcExecution({
      settings,
      symbol: "BTCUSDT",
      signal: { action: "close", reason: "Bearish structure shift", score: 3 },
      price: 98.5,
      openTrades: [{ id: "ord-1", symbol: "BTCUSDT", side: "buy", entryPrice: 100 }],
    });
    expect(hold).toMatchObject({ action: "hold", orderId: "ord-1", reason: "Waiting for stop loss or take profit" });
  });

  it("waits when there are not enough candles", () => {
    const bars = Array.from({ length: 10 }, (_, i) => makeCandle(i, 100, 101, 99, 100.5));
    expect(evaluateSmcStrategy(bars, settings, 100.5).action).toBe("hold");
  });
});
