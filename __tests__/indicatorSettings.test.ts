/**
 * @jest-environment node
 */
import { DEFAULT_CANDLE_VA } from "@/lib/engine/candleValueArea";
import { DEFAULT_CANDLE_STYLE, sanitizeCandleStyle } from "@/lib/engine/candleStyle";
import { DEFAULT_IMBALANCE, DEFAULT_SR_STYLE } from "@/lib/engine/imbalance";
import { DEFAULT_ABSORPTION } from "@/lib/engine/microstructure";
import { CHART_INDICATOR_KEYS, DEFAULT_INDICATORS, ORDER_FLOW_INDICATOR_KEYS, sanitizeIndicators, useUIStore } from "@/lib/store/uiStore";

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
      candleFooter: false,
      lastPrice: false,
      backgroundGrid: false,
      scaleTextWithZoom: true,
      textSize: "large",
      textMinSize: 8,
      textMaxSize: 28,
      liquidations: false,
      liquidationMaxAgeSec: 15,
      longLiquidationMaxAgeSec: 10,
      shortLiquidationMaxAgeSec: 60,
      bigTrades: false,
      bigTradeRatio: 20,
      bigTradeMaxAgeSec: 10,
      venueBadges: false,
      absorption: false,
      absorptionMaxAgeSec: 60,
      icebergs: false,
      icebergMaxAgeSec: 30,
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
      candleFooter: false,
      lastPrice: false,
      backgroundGrid: false,
      scaleTextWithZoom: true,
      textSize: "large",
      textMinSize: 8,
      textMaxSize: 28,
      liquidations: false,
      liquidationMaxAgeSec: 15,
      longLiquidationMaxAgeSec: 10,
      shortLiquidationMaxAgeSec: 60,
      bigTrades: false,
      bigTradeRatio: 20,
      bigTradeMaxAgeSec: 10,
      venueBadges: false,
      absorption: false,
      absorptionMaxAgeSec: 60,
      icebergs: false,
      icebergMaxAgeSec: 30,
      priorDay: true,
      nakedPocs: true,
    });
  });

  it("falls back to defaults for missing or invalid fields", () => {
    expect(sanitizeIndicators({ vwap: "no", valueAreaPct: 70, imbalanceRatio: "9", bigTradeMaxAgeSec: "10", liquidationMaxAgeSec: "10", vwapColor: "red", candlePocColor: "blue", textSize: "huge", textMinSize: 3, textMaxSize: 40 })).toEqual(DEFAULT_INDICATORS);
    expect(sanitizeIndicators({ ...DEFAULT_INDICATORS, bigTradeMaxAgeSec: -5 }).bigTradeMaxAgeSec).toBe(0);
    expect(sanitizeIndicators({ ...DEFAULT_INDICATORS, bigTradeMaxAgeSec: 9999 }).bigTradeMaxAgeSec).toBe(3600);
    expect(sanitizeIndicators({ ...DEFAULT_INDICATORS, bigTradeMaxAgeSec: 12.6 }).bigTradeMaxAgeSec).toBe(13);
    expect(sanitizeIndicators({ ...DEFAULT_INDICATORS, liquidationMaxAgeSec: -5 }).liquidationMaxAgeSec).toBe(0);
    expect(sanitizeIndicators({ ...DEFAULT_INDICATORS, liquidationMaxAgeSec: 9999 }).liquidationMaxAgeSec).toBe(3600);
    expect(sanitizeIndicators({ ...DEFAULT_INDICATORS, liquidationMaxAgeSec: 9.4 }).liquidationMaxAgeSec).toBe(9);
    // Legacy shared liquidation timer seeds both long and short when new keys are absent.
    const seeded = sanitizeIndicators({ liquidationMaxAgeSec: 30 });
    expect(seeded.longLiquidationMaxAgeSec).toBe(30);
    expect(seeded.shortLiquidationMaxAgeSec).toBe(30);
    const legacyZero = sanitizeIndicators({ liquidationMaxAgeSec: 0 });
    expect(legacyZero.longLiquidationMaxAgeSec).toBe(0);
    expect(legacyZero.shortLiquidationMaxAgeSec).toBe(0);
    // Explicit 0 ("Off") stays Off; missing keys use the default 30s hide timer.
    expect(sanitizeIndicators({ longLiquidationMaxAgeSec: 0, shortLiquidationMaxAgeSec: 0 }).longLiquidationMaxAgeSec).toBe(0);
    expect(sanitizeIndicators({}).longLiquidationMaxAgeSec).toBe(30);
    expect(sanitizeIndicators({}).shortLiquidationMaxAgeSec).toBe(30);
    expect(sanitizeIndicators({ ...DEFAULT_INDICATORS, absorptionMaxAgeSec: -1 }).absorptionMaxAgeSec).toBe(0);
    expect(sanitizeIndicators({ ...DEFAULT_INDICATORS, absorptionMaxAgeSec: 9999 }).absorptionMaxAgeSec).toBe(3600);
    expect(sanitizeIndicators({ ...DEFAULT_INDICATORS, icebergMaxAgeSec: 45.4 }).icebergMaxAgeSec).toBe(45);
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

  it("partitions every indicator key cleanly between order flow and chart settings", () => {
    const combined = [...ORDER_FLOW_INDICATOR_KEYS, ...CHART_INDICATOR_KEYS];
    const allKeys = Object.keys(DEFAULT_INDICATORS);
    expect(new Set(combined).size).toBe(combined.length);
    expect(combined.sort()).toEqual(allKeys.sort());
  });

  it("resets order flow and chart settings independently", () => {
    useUIStore.setState({
      indicators: {
        ...DEFAULT_INDICATORS,
        vwap: false,
        imbalanceRatio: 7,
        backgroundGrid: false,
        candleFooter: false,
      },
      absorption: {
        ...DEFAULT_ABSORPTION,
        windowMs: 20_000,
        minRatio: 2.5,
      },
    });
    useUIStore.getState().resetOrderFlowIndicators();
    expect(useUIStore.getState().indicators.vwap).toBe(true);
    expect(useUIStore.getState().indicators.imbalanceRatio).toBe(DEFAULT_INDICATORS.imbalanceRatio);
    expect(useUIStore.getState().absorption).toEqual(DEFAULT_ABSORPTION);
    expect(useUIStore.getState().indicators.backgroundGrid).toBe(false);
    expect(useUIStore.getState().indicators.candleFooter).toBe(false);

    useUIStore.getState().setAbsorption("minShare", 0.75);
    useUIStore.getState().resetChartIndicators();
    expect(useUIStore.getState().indicators.backgroundGrid).toBe(true);
    expect(useUIStore.getState().indicators.candleFooter).toBe(true);
    expect(useUIStore.getState().absorption.minShare).toBe(0.75);

    useUIStore.getState().resetAbsorption();
    expect(useUIStore.getState().absorption).toEqual(DEFAULT_ABSORPTION);

    useUIStore.getState().setIndicator("imbalanceRatio", 8);
    useUIStore.getState().setIndicator("stackedLevels", 5);
    useUIStore.getState().setImbalance("mode", "diagonal");
    useUIStore.getState().setImbalance("minVolume", 4);
    useUIStore.getState().setImbalance("zeroAsImbalance", true);
    useUIStore.getState().setImbalance("buyColor", "#2fd897");
    useUIStore.getState().setIndicator("backgroundGrid", false);
    useUIStore.getState().resetImbalance();
    expect(useUIStore.getState().imbalance).toEqual(DEFAULT_IMBALANCE);
    expect(useUIStore.getState().indicators.imbalanceRatio).toBe(DEFAULT_INDICATORS.imbalanceRatio);
    expect(useUIStore.getState().indicators.stackedLevels).toBe(DEFAULT_INDICATORS.stackedLevels);
    expect(useUIStore.getState().indicators.backgroundGrid).toBe(false);
  });

  it("persists candle value area settings per script and resets cleanly", () => {
    useUIStore.getState().setActiveScript("BTCUSDT");
    useUIStore.getState().setCandleValueArea("pct", 65);
    useUIStore.getState().setCandleValueArea("colorMode", "delta");
    useUIStore.getState().setCandleValueArea("color", "#ff5c74");
    useUIStore.getState().setCandleValueArea("opacity", 0.4);
    useUIStore.getState().setCandleValueArea("borderStyle", "dashed");
    useUIStore.getState().setCandleValueArea("borderWidth", 3);
    useUIStore.getState().setCandleValueArea("borderColorMode", "custom");
    useUIStore.getState().setCandleValueArea("borderColor", "#2fd897");
    useUIStore.getState().setCandleValueArea("borderOpacity", 0.8);
    expect(useUIStore.getState().candleValueArea).toEqual({
      enabled: true,
      pct: 65,
      colorMode: "delta",
      color: "#ff5c74",
      opacity: 0.4,
      borderStyle: "dashed",
      borderWidth: 3,
      borderColorMode: "custom",
      borderColor: "#2fd897",
      borderOpacity: 0.8,
    });

    useUIStore.getState().setActiveScript("XAUUSDT");
    // Unconfigured scripts inherit the latest configured template instead of wiping settings.
    expect(useUIStore.getState().candleValueArea.pct).toBe(65);
    expect(useUIStore.getState().candleValueArea.color).toBe("#ff5c74");

    useUIStore.getState().setActiveScript("BTCUSDT");
    expect(useUIStore.getState().candleValueArea.pct).toBe(65);
    expect(useUIStore.getState().candleValueArea.colorMode).toBe("delta");
    expect(useUIStore.getState().candleValueArea.color).toBe("#ff5c74");
    expect(useUIStore.getState().candleValueArea.opacity).toBe(0.4);
    expect(useUIStore.getState().candleValueArea.borderStyle).toBe("dashed");
    expect(useUIStore.getState().candleValueArea.borderWidth).toBe(3);
    expect(useUIStore.getState().candleValueArea.borderColorMode).toBe("custom");
    expect(useUIStore.getState().candleValueArea.borderColor).toBe("#2fd897");
    expect(useUIStore.getState().candleValueArea.borderOpacity).toBe(0.8);

    useUIStore.getState().resetCandleValueArea();
    expect(useUIStore.getState().candleValueArea).toEqual(DEFAULT_CANDLE_VA);

    // Switching Colour by auto-selects the matching border colour mode.
    useUIStore.getState().setCandleValueArea("borderColorMode", "custom");
    useUIStore.getState().setCandleValueArea("borderColor", "#ff5c74");
    useUIStore.getState().setCandleValueArea("colorMode", "delta");
    expect(useUIStore.getState().candleValueArea.borderColorMode).toBe("delta");
    expect(useUIStore.getState().candleValueArea.borderColor).toBeNull();
    useUIStore.getState().setCandleValueArea("colorMode", "candle");
    expect(useUIStore.getState().candleValueArea.borderColorMode).toBe("candle");
    useUIStore.getState().setCandleValueArea("colorMode", "custom");
    expect(useUIStore.getState().candleValueArea.borderColorMode).toBe("custom");
    expect(useUIStore.getState().candleValueArea.borderColor).toBeNull();
  });

  it("persists support/resistance zone style per script and resets cleanly", () => {
    useUIStore.getState().setActiveScript("BTCUSDT");
    useUIStore.getState().setSupportResistanceStyle("supportColor", "#2fd897");
    useUIStore.getState().setSupportResistanceStyle("resistanceColor", "#ff5c74");
    useUIStore.getState().setSupportResistanceStyle("liveBorderStyle", "dashed");
    useUIStore.getState().setSupportResistanceStyle("completedSupportColor", "#4f8cff");
    useUIStore.getState().setSupportResistanceStyle("completedResistanceColor", "#ff9f43");
    useUIStore.getState().setSupportResistanceStyle("completedBorderStyle", "dotted");
    useUIStore.getState().setSupportResistanceStyle("borderWidth", 2);
    expect(useUIStore.getState().supportResistanceStyle).toMatchObject({
      supportColor: "#2fd897",
      resistanceColor: "#ff5c74",
      liveBorderStyle: "dashed",
      completedSupportColor: "#4f8cff",
      completedResistanceColor: "#ff9f43",
      completedBorderStyle: "dotted",
      borderWidth: 2,
    });

    useUIStore.getState().setActiveScript("SOLUSDT");
    expect(useUIStore.getState().supportResistanceStyle.liveBorderStyle).toBe("dashed");
    expect(useUIStore.getState().supportResistanceStyle.completedBorderStyle).toBe("dotted");

    useUIStore.getState().resetSupportResistanceStyle();
    expect(useUIStore.getState().supportResistanceStyle).toEqual(DEFAULT_SR_STYLE);

    // Resetting SOLUSDT leaves BTCUSDT intact.
    useUIStore.getState().setActiveScript("BTCUSDT");
    expect(useUIStore.getState().supportResistanceStyle.supportColor).toBe("#2fd897");
    expect(useUIStore.getState().supportResistanceStyle.completedBorderStyle).toBe("dotted");
  });

  it("allows custom history candle limits clamped to 50..5116", () => {
    useUIStore.getState().setActiveScript("BTCUSDT");
    useUIStore.getState().setHistoryCandles(750);
    expect(useUIStore.getState().historyCandles).toBe(750);
    useUIStore.getState().setHistoryCandles(10);
    expect(useUIStore.getState().historyCandles).toBe(50);
    useUIStore.getState().setHistoryCandles(9999);
    expect(useUIStore.getState().historyCandles).toBe(5116);
    useUIStore.getState().resetChartIndicators();
    expect(useUIStore.getState().historyCandles).toBe(2048);
  });

  it("sanitizes and persists candlestick style per script", () => {
    expect(
      sanitizeCandleStyle({
        upColor: "#2fd897",
        downColor: "bad",
        wickUpColor: "#4f8cff",
        wickDownColor: "#ff5c74",
        hollowBull: true,
        showWicks: false,
        widthPct: 200,
      })
    ).toEqual({
      upColor: "#2fd897",
      downColor: null,
      wickUpColor: "#4f8cff",
      wickDownColor: "#ff5c74",
      hollowBull: true,
      showWicks: false,
      widthPct: 95,
    });
    expect(sanitizeCandleStyle(null)).toEqual(DEFAULT_CANDLE_STYLE);

    useUIStore.getState().setActiveScript("BTCUSDT");
    useUIStore.getState().setCandleStyle("upColor", "#2fd897");
    useUIStore.getState().setCandleStyle("hollowBull", true);
    useUIStore.getState().setCandleStyle("widthPct", 80);
    expect(useUIStore.getState().candleStyle).toMatchObject({
      upColor: "#2fd897",
      hollowBull: true,
      widthPct: 80,
    });

    useUIStore.getState().resetCandleStyle();
    expect(useUIStore.getState().candleStyle).toEqual(DEFAULT_CANDLE_STYLE);
  });

  it("persists order flow, chart, and absorption settings across reloads and module reloads", async () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => { map.set(key, String(value)); },
      removeItem: (key: string) => { map.delete(key); },
    };
    const origWindow = (globalThis as { window?: unknown }).window;
    try {
      // Simulate module load before window/localStorage exist, then attach later.
      delete (globalThis as { window?: unknown }).window;
      jest.resetModules();
      let storeMod = await import("@/lib/store/uiStore");

      (globalThis as { window?: unknown }).window = { localStorage: storage };
      storeMod.hydrateUIPreferences();
      storeMod.useUIStore.getState().setIndicator("vwap", false);
      storeMod.useUIStore.getState().setIndicator("candleFooter", false);
      storeMod.useUIStore.getState().setIndicator("scaleTextWithZoom", true);
      storeMod.useUIStore.getState().setHistoryCandles(1000);
      storeMod.useUIStore.getState().setAbsorption("windowMs", 15_000);
      storeMod.useUIStore.getState().setAbsorption("minRatio", 2.4);
      storeMod.useUIStore.getState().setAbsorption("minShare", 0.65);
      storeMod.useUIStore.getState().setAbsorption("slackTicks", 3);
      storeMod.useUIStore.getState().setAbsorption("warmupWindows", 10);
      storeMod.useUIStore.getState().setImbalance("mode", "diagonal");
      storeMod.useUIStore.getState().setImbalance("minVolume", 2.5);
      storeMod.useUIStore.getState().setImbalance("zeroAsImbalance", true);
      storeMod.useUIStore.getState().setImbalance("buyColor", "#2fd897");
      storeMod.useUIStore.getState().setImbalance("sellColor", "#ff5c74");
      storeMod.useUIStore.getState().setFootprintView("candle");
      storeMod.useUIStore.getState().setCandleStyle("upColor", "#3ecf8e");
      storeMod.useUIStore.getState().setCandleStyle("downColor", "#f4566b");
      storeMod.useUIStore.getState().setCandleStyle("wickUpColor", "#4f8cff");
      storeMod.useUIStore.getState().setCandleStyle("wickDownColor", "#f5a524");
      storeMod.useUIStore.getState().setCandleStyle("hollowBull", true);
      storeMod.useUIStore.getState().setCandleStyle("showWicks", false);
      storeMod.useUIStore.getState().setCandleStyle("widthPct", 80);
      storeMod.useUIStore.getState().setSupportResistanceStyle("liveBorderStyle", "dashed");
      storeMod.useUIStore.getState().setSupportResistanceStyle("completedSupportColor", "#4f8cff");
      storeMod.useUIStore.getState().setSmcSetting("enabled", true);
      storeMod.useUIStore.getState().setSmcSetting("swingLength", 8);
      storeMod.useUIStore.getState().setSmcSetting("showPredictionCandle", true);
      storeMod.useUIStore.getState().setSplitView("side");
      storeMod.useUIStore.getState().setSplitRatio(0.65);
      storeMod.useUIStore.getState().setSplitSyncCrosshair(false);
      storeMod.useUIStore.getState().setSplitSyncInterval(false);
      storeMod.useUIStore.getState().setSplitCandleTimeframe("15m");

      // Simulate browser refresh: fresh module instance hydrated on mount.
      jest.resetModules();
      storeMod = await import("@/lib/store/uiStore");
      storeMod.hydrateUIPreferences();
      expect(storeMod.useUIStore.getState().indicators.vwap).toBe(false);
      expect(storeMod.useUIStore.getState().indicators.candleFooter).toBe(false);
      expect(storeMod.useUIStore.getState().indicators.scaleTextWithZoom).toBe(true);
      expect(storeMod.useUIStore.getState().historyCandles).toBe(1000);
      expect(storeMod.useUIStore.getState().absorption).toEqual({
        windowMs: 15_000,
        minRatio: 2.4,
        minShare: 0.65,
        slackTicks: 3,
        warmupWindows: 10,
      });
      expect(storeMod.useUIStore.getState().imbalance).toEqual({
        mode: "diagonal",
        minVolume: 2.5,
        zeroAsImbalance: true,
        buyColor: "#2fd897",
        sellColor: "#ff5c74",
      });
      expect(storeMod.useUIStore.getState().footprintView).toBe("candle");
      expect(storeMod.useUIStore.getState().candleStyle).toEqual({
        upColor: "#3ecf8e",
        downColor: "#f4566b",
        wickUpColor: "#4f8cff",
        wickDownColor: "#f5a524",
        hollowBull: true,
        showWicks: false,
        widthPct: 80,
      });
      expect(storeMod.useUIStore.getState().supportResistanceStyle.liveBorderStyle).toBe("dashed");
      expect(storeMod.useUIStore.getState().supportResistanceStyle.completedSupportColor).toBe("#4f8cff");
      expect(storeMod.useUIStore.getState().smc).toMatchObject({
        enabled: true,
        swingLength: 8,
        showPredictionCandle: true,
      });
      expect(storeMod.useUIStore.getState().splitView).toBe("side");
      expect(storeMod.useUIStore.getState().splitRatio).toBe(0.65);
      expect(storeMod.useUIStore.getState().splitSyncCrosshair).toBe(false);
      expect(storeMod.useUIStore.getState().splitSyncInterval).toBe(false);
      expect(storeMod.useUIStore.getState().splitCandleTimeframe).toBe("15m");

      // Simulate Fast Refresh: fresh module instance mutated BEFORE hydrateUIPreferences runs.
      jest.resetModules();
      storeMod = await import("@/lib/store/uiStore");
      storeMod.useUIStore.getState().setIndicator("backgroundGrid", false);

      // Refresh again: both prior saved preferences and the Fast Refresh edit must survive.
      jest.resetModules();
      storeMod = await import("@/lib/store/uiStore");
      storeMod.hydrateUIPreferences();
      expect(storeMod.useUIStore.getState().indicators.vwap).toBe(false);
      // Since splitView is "side", the Fast Refresh edit targeted the active pane ("pane-main") without altering pane-2.
      expect(storeMod.selectPaneIndicators(storeMod.useUIStore.getState(), "pane-main").backgroundGrid).toBe(false);
      expect(storeMod.selectPaneIndicators(storeMod.useUIStore.getState(), "pane-2").backgroundGrid).toBe(true);
      expect(storeMod.useUIStore.getState().historyCandles).toBe(1000);
      expect(storeMod.useUIStore.getState().absorption.windowMs).toBe(15_000);
    } finally {
      if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else (globalThis as { window?: unknown }).window = origWindow;
      jest.resetModules();
    }
  });

  it("persists Order Flow, Imbalance, Absorption, and Chart settings per symbol (script)", async () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => { map.set(key, String(value)); },
      removeItem: (key: string) => { map.delete(key); },
    };
    const origWindow = (globalThis as { window?: unknown }).window;
    try {
      (globalThis as { window?: unknown }).window = { localStorage: storage };
      jest.resetModules();
      let storeMod = await import("@/lib/store/uiStore");
      storeMod.hydrateUIPreferences();

      // Configure BTCUSDT.
      storeMod.useUIStore.getState().setActiveScript("BTCUSDT");
      storeMod.useUIStore.getState().setIndicator("vwap", false);
      storeMod.useUIStore.getState().setIndicator("imbalanceRatio", 5);
      storeMod.useUIStore.getState().setImbalance("minVolume", 10);
      storeMod.useUIStore.getState().setAbsorption("minRatio", 2.5);
      storeMod.useUIStore.getState().setHistoryCandles(500);

      // Unconfigured ETHUSDT inherits the configured template instead of losing all settings.
      storeMod.useUIStore.getState().setActiveScript("ethusdt");
      expect(storeMod.useUIStore.getState().activeScript).toBe("ETHUSDT");
      expect(storeMod.useUIStore.getState().lastSymbol).toBe("ETHUSDT");
      expect(storeMod.useUIStore.getState().indicators.vwap).toBe(false);
      expect(storeMod.useUIStore.getState().indicators.imbalanceRatio).toBe(5);
      expect(storeMod.useUIStore.getState().imbalance.minVolume).toBe(10);
      expect(storeMod.useUIStore.getState().absorption.minRatio).toBe(2.5);
      expect(storeMod.useUIStore.getState().historyCandles).toBe(500);

      // Configure ETHUSDT differently (isolated from BTCUSDT).
      storeMod.useUIStore.getState().setIndicator("vwap", true);
      storeMod.useUIStore.getState().setIndicator("candleFooter", false);
      storeMod.useUIStore.getState().setImbalance("mode", "diagonal");
      storeMod.useUIStore.getState().setImbalance("minVolume", 50);
      storeMod.useUIStore.getState().setAbsorption("windowMs", 30_000);
      storeMod.useUIStore.getState().setHistoryCandles(1000);

      // Unconfigured SOLUSDT inherits the latest template without creating an entry.
      storeMod.useUIStore.getState().setActiveScript("SOLUSDT", false);
      expect(storeMod.useUIStore.getState().scriptSettings.SOLUSDT).toBeUndefined();
      expect(storeMod.useUIStore.getState().indicators.candleFooter).toBe(false);

      // Simulate browser refresh: restores lastSymbol (ETHUSDT) and both scripts independently.
      jest.resetModules();
      storeMod = await import("@/lib/store/uiStore");
      storeMod.hydrateUIPreferences();
      expect(storeMod.useUIStore.getState().activeScript).toBe("ETHUSDT");
      expect(storeMod.useUIStore.getState().lastSymbol).toBe("ETHUSDT");
      expect(storeMod.useUIStore.getState().indicators.vwap).toBe(true);
      expect(storeMod.useUIStore.getState().indicators.candleFooter).toBe(false);
      expect(storeMod.useUIStore.getState().imbalance.mode).toBe("diagonal");
      expect(storeMod.useUIStore.getState().imbalance.minVolume).toBe(50);
      expect(storeMod.useUIStore.getState().absorption.windowMs).toBe(30_000);
      expect(storeMod.useUIStore.getState().historyCandles).toBe(1000);

      storeMod.useUIStore.getState().setActiveScript("BTCUSDT");
      expect(storeMod.useUIStore.getState().indicators.vwap).toBe(false);
      expect(storeMod.useUIStore.getState().indicators.imbalanceRatio).toBe(5);
      expect(storeMod.useUIStore.getState().imbalance.minVolume).toBe(10);
      expect(storeMod.useUIStore.getState().absorption.minRatio).toBe(2.5);
      expect(storeMod.useUIStore.getState().historyCandles).toBe(500);

      // Resetting ETHUSDT leaves BTCUSDT untouched and stays reset after refresh.
      storeMod.useUIStore.getState().setActiveScript("ETHUSDT");
      storeMod.useUIStore.getState().resetIndicators();
      expect(storeMod.useUIStore.getState().indicators.candleFooter).toBe(true);
      expect(storeMod.useUIStore.getState().historyCandles).toBe(2048);
      storeMod.useUIStore.getState().setActiveScript("BTCUSDT");
      expect(storeMod.useUIStore.getState().indicators.vwap).toBe(false);
      expect(storeMod.useUIStore.getState().imbalance.minVolume).toBe(10);
    } finally {
      if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else (globalThis as { window?: unknown }).window = origWindow;
      jest.resetModules();
    }
  });

  it("migrates legacy top-level preferences onto the default startup script once", async () => {
    const map = new Map<string, string>();
    map.set("oft-ui-preferences", JSON.stringify({
      version: 4,
      state: {
        indicators: { ...DEFAULT_INDICATORS, vwap: false, imbalanceRatio: 7 },
        absorption: { ...DEFAULT_ABSORPTION, minRatio: 2 },
        imbalance: { ...DEFAULT_IMBALANCE, mode: "diagonal" },
        historyCandles: 1500,
      },
    }));
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => { map.set(key, String(value)); },
      removeItem: (key: string) => { map.delete(key); },
    };
    const origWindow = (globalThis as { window?: unknown }).window;
    try {
      (globalThis as { window?: unknown }).window = { localStorage: storage };
      jest.resetModules();
      let storeMod = await import("@/lib/store/uiStore");
      storeMod.hydrateUIPreferences();
      expect(storeMod.useUIStore.getState().indicators.vwap).toBe(false);
      expect(storeMod.useUIStore.getState().indicators.imbalanceRatio).toBe(7);
      expect(storeMod.useUIStore.getState().absorption.minRatio).toBe(2);
      expect(storeMod.useUIStore.getState().imbalance.mode).toBe("diagonal");
      expect(storeMod.useUIStore.getState().historyCandles).toBe(1500);

      // Resetting BTCUSDT back to defaults must stay reset after refresh.
      storeMod.useUIStore.getState().resetIndicators();
      jest.resetModules();
      storeMod = await import("@/lib/store/uiStore");
      storeMod.hydrateUIPreferences();
      expect(storeMod.useUIStore.getState().indicators.vwap).toBe(true);
      expect(storeMod.useUIStore.getState().indicators.imbalanceRatio).toBe(DEFAULT_INDICATORS.imbalanceRatio);
      expect(storeMod.useUIStore.getState().historyCandles).toBe(2048);
    } finally {
      if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else (globalThis as { window?: unknown }).window = origWindow;
      jest.resetModules();
    }
  });

  it("keeps SMC enabled when switching to a script that only customized another section", async () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => { map.set(key, String(value)); },
      removeItem: (key: string) => { map.delete(key); },
    };
    const origWindow = (globalThis as { window?: unknown }).window;
    try {
      (globalThis as { window?: unknown }).window = { localStorage: storage };
      jest.resetModules();
      let storeMod = await import("@/lib/store/uiStore");
      storeMod.hydrateUIPreferences();

      // Configure ETHUSDT indicator before SMC is enabled anywhere.
      storeMod.useUIStore.getState().setActiveScript("ETHUSDT");
      storeMod.useUIStore.getState().setIndicator("vwap", false);

      // Enable and customize SMC on BTCUSDT.
      storeMod.useUIStore.getState().setActiveScript("BTCUSDT");
      storeMod.useUIStore.getState().setSmcSetting("enabled", true);
      storeMod.useUIStore.getState().setSmcSetting("swingLength", 8);

      // Switching back to ETHUSDT must keep ETHUSDT's own indicator override AND inherit SMC ON.
      storeMod.useUIStore.getState().setActiveScript("ETHUSDT");
      expect(storeMod.useUIStore.getState().indicators.vwap).toBe(false);
      expect(storeMod.useUIStore.getState().smc.enabled).toBe(true);
      expect(storeMod.useUIStore.getState().smc.swingLength).toBe(8);

      // Explicitly turning SMC off on ETHUSDT stays isolated to ETHUSDT.
      storeMod.useUIStore.getState().setSmcSetting("enabled", false);
      storeMod.useUIStore.getState().setActiveScript("BTCUSDT");
      expect(storeMod.useUIStore.getState().smc.enabled).toBe(true);
      storeMod.useUIStore.getState().setActiveScript("ETHUSDT");
      expect(storeMod.useUIStore.getState().smc.enabled).toBe(false);

      // Refresh preserves both scripts accurately.
      jest.resetModules();
      storeMod = await import("@/lib/store/uiStore");
      storeMod.hydrateUIPreferences();
      expect(storeMod.useUIStore.getState().smc.enabled).toBe(false);
      storeMod.useUIStore.getState().setActiveScript("BTCUSDT");
      expect(storeMod.useUIStore.getState().smc.enabled).toBe(true);
    } finally {
      if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else (globalThis as { window?: unknown }).window = origWindow;
      jest.resetModules();
    }
  });

  it("isolates SMC, indicators, and candle style per split pane and prunes on close", async () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => { map.set(key, String(value)); },
      removeItem: (key: string) => { map.delete(key); },
    };
    const origWindow = (globalThis as { window?: unknown }).window;
    try {
      (globalThis as { window?: unknown }).window = { localStorage: storage };
      jest.resetModules();
      let storeMod = await import("@/lib/store/uiStore");
      storeMod.hydrateUIPreferences();

      // Enter split view: creates pane-main (cluster) and pane-2 (candle).
      storeMod.useUIStore.getState().setSplitView("side");
      expect(storeMod.useUIStore.getState().chartLayout.type).toBe("split");

      // Enable SMC and disable grid ONLY on pane-2.
      storeMod.useUIStore.getState().setActivePaneId("pane-2");
      storeMod.useUIStore.getState().setSmcSetting("enabled", true);
      storeMod.useUIStore.getState().setSmcSetting("swingLength", 9);
      storeMod.useUIStore.getState().setIndicator("backgroundGrid", false);
      storeMod.useUIStore.getState().setCandleStyle("hollowBull", true);

      // Verify pane-2 has overrides while pane-main still inherits defaults.
      let s = storeMod.useUIStore.getState();
      expect(storeMod.selectPaneSmc(s, "pane-2")).toMatchObject({ enabled: true, swingLength: 9 });
      expect(storeMod.selectPaneSmc(s, "pane-main").enabled).toBe(false);
      expect(storeMod.selectPaneIndicators(s, "pane-2").backgroundGrid).toBe(false);
      expect(storeMod.selectPaneIndicators(s, "pane-main").backgroundGrid).toBe(true);
      expect(storeMod.selectPaneCandleStyle(s, "pane-2").hollowBull).toBe(true);
      expect(storeMod.selectPaneCandleStyle(s, "pane-main").hollowBull).toBe(false);

      // Simulate reload: per-pane overrides survive cleanly.
      jest.resetModules();
      storeMod = await import("@/lib/store/uiStore");
      storeMod.hydrateUIPreferences();
      s = storeMod.useUIStore.getState();
      expect(storeMod.selectPaneSmc(s, "pane-2")).toMatchObject({ enabled: true, swingLength: 9 });
      expect(storeMod.selectPaneSmc(s, "pane-main").enabled).toBe(false);
      expect(storeMod.selectPaneCandleStyle(s, "pane-2").hollowBull).toBe(true);

      // Closing pane-2 prunes its overrides cleanly.
      storeMod.useUIStore.getState().closeChartPane("pane-2");
      expect(storeMod.useUIStore.getState().paneSettings["pane-2"]).toBeUndefined();
    } finally {
      if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else (globalThis as { window?: unknown }).window = origWindow;
      jest.resetModules();
    }
  });
});
