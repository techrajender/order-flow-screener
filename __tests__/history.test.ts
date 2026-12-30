import { EventEmitter } from "events";
import type { Venue } from "@/lib/types/market";

const fakes = new Map<Venue, EventEmitter>();
jest.mock("@/lib/session/adapterPool", () => ({
  acquireAdapter: (venue: Venue) => {
    const adapter = Object.assign(new EventEmitter(), {
      getStatus: () => ({ venue, status: "connecting", lastHeartbeat: 0, reconnectAttempts: 0 }),
    });
    fakes.set(venue, adapter);
    return adapter;
  },
  releaseAdapter: () => undefined,
}));

import { footprintHistoryFallbackVenue, footprintHistoryVenue, historyLookbackMs, historyNativeSymbol, historyPagesForVenue, historyTargetCandles, mergePrints, venuePagesOlderHistory } from "@/lib/engine/history";
import { candleFromOhlc, DEFAULT_CHART_CANDLES, getFootprintCandleLimit, MAX_CHART_CANDLES, parseOhlcKlines, setChartCandleLimit, toOhlcOnly, trimChartCandles } from "@/lib/engine/ohlcHistory";
import { createEmptyCandle } from "@/lib/engine/orderFlowEngine";
import { createTerminalStore } from "@/lib/store/terminalStore";
import { MarketDataManager } from "@/lib/managers/marketDataManager";
import type { NormalizedTrade } from "@/lib/types/market";

const print = (id: string, timestamp: number, price: number, quantity: number, side: "buy" | "sell"): NormalizedTrade => ({
  id, venue: "bybit-futures", symbol: "BTCUSDT", timestamp, localTimestamp: timestamp,
  price, quantity, quoteVolume: price * quantity, side, marketType: "perpetual",
});

describe("footprint history", () => {
  it("maps app symbols onto each venue's contract id", () => {
    expect(historyNativeSymbol("okx-futures", "BTCUSDT")).toBe("BTC-USDT-SWAP");
    expect(historyNativeSymbol("gate-futures", "BTCUSDT")).toBe("BTC_USDT");
    expect(historyNativeSymbol("kucoin-futures", "BTCUSDT")).toBe("XBTUSDTM");
    expect(historyNativeSymbol("kraken-futures", "BTCUSDT")).toBe("PF_XBTUSD");
    expect(historyNativeSymbol("hyperliquid", "BTCUSDT")).toBe("BTC");
    expect(historyNativeSymbol("binance-futures", "NVDA.US")).toBe("NVDAUSDT");
  });

  it("looks back far enough to fill the footprint window", () => {
    expect(historyLookbackMs("5m")).toBe(40 * 300_000);
    expect(historyLookbackMs("5m", 9)).toBe(9 * 300_000);
    expect(historyLookbackMs("1m")).toBe(40 * 60_000);
    expect(historyLookbackMs("1d")).toBe(40 * 86_400_000);
    expect(historyLookbackMs("1w")).toBe(40 * 604_800_000);
    expect(historyTargetCandles(12)).toBe(40);
    expect(historyTargetCandles(56)).toBe(56);
    expect(historyTargetCandles(2_000)).toBe(2_000);
    expect(historyTargetCandles(6_000)).toBe(MAX_CHART_CANDLES);
    expect(DEFAULT_CHART_CANDLES).toBe(2048);
    expect(MAX_CHART_CANDLES).toBe(5116);
    expect(historyPagesForVenue("binance-futures", 12_000)).toBe(12);
    expect(getFootprintCandleLimit()).toBe(DEFAULT_CHART_CANDLES);
    expect(historyPagesForVenue("okx-futures", 1_200)).toBe(12);
    expect(venuePagesOlderHistory("binance-futures")).toBe(true);
    expect(venuePagesOlderHistory("bybit-futures")).toBe(false);
    expect(footprintHistoryVenue("bybit-futures", "perpetual")).toBe("binance-futures");
    expect(footprintHistoryVenue("bybit-spot", "spot")).toBe("binance-spot");
    expect(footprintHistoryFallbackVenue("perpetual")).toBe("bitget-futures");
    expect(footprintHistoryFallbackVenue("spot")).toBe("bitget-spot");
    expect(footprintHistoryVenue("okx-futures", "perpetual")).toBe("okx-futures");
  });

  it("merges venue prints oldest first", () => {
    const merged = mergePrints([
      [print("b", 20, 101, 1, "sell")],
      [print("a", 10, 100, 2, "buy")],
    ]);
    expect(merged.map((t) => t.id)).toEqual(["a", "b"]);
  });

  it("builds footprint candles from history without filling the tape", () => {
    const store = createTerminalStore();
    const manager = new MarketDataManager(store);
    manager.subscribe("bybit-futures", "BTCUSDT", "perpetual", "1m", 10, 3, ["bybit-futures"]);
    const apply = (manager as unknown as { applyFootprintHistory: (trades: NormalizedTrade[]) => void }).applyFootprintHistory.bind(manager);
    const t0 = 1_700_000_040_000;
    apply([
      print("h1", t0, 63000, 2, "buy"),
      print("h2", t0 + 1_000, 63010, 1, "sell"),
      print("h3", t0 + 60_000, 63020, 3, "buy"),
    ]);
    manager.flushNow();
    const state = store.getState();
    expect(state.candles).toHaveLength(1);
    expect(state.candles[0].volume).toBe(3);
    expect(state.candles[0].levels.get(63000)?.askVolume).toBe(2);
    expect(state.currentCandle?.volume).toBe(3);
    expect(state.volumeProfile?.totalVolume).toBe(6);
    expect(state.recentTrades).toHaveLength(0);
    expect(state.flowBars).toHaveLength(0);
    expect(manager.tapeLogSize).toBe(0);
    manager.disconnect();
  });

  it("fills footprint onto an older candlestick after that column is loaded", () => {
    const store = createTerminalStore();
    const manager = new MarketDataManager(store);
    manager.subscribe("bybit-futures", "BTCUSDT", "perpetual", "1m", 10, 3, ["bybit-futures"]);
    const apply = (manager as unknown as { applyFootprintHistory: (trades: NormalizedTrade[]) => void }).applyFootprintHistory.bind(manager);
    const applyOlder = (manager as unknown as { applyOlderFootprintHistory: (trades: NormalizedTrade[]) => boolean }).applyOlderFootprintHistory.bind(manager);
    const t0 = 1_700_000_040_000;
    apply([
      print("h2", t0 + 60_000, 63020, 3, "buy"),
      print("h3", t0 + 120_000, 63030, 1, "sell"),
    ]);
    manager.flushNow();
    expect(applyOlder([print("h1", t0, 63000, 2, "buy")])).toBe(false);
    expect(store.getState().candles.map((candle) => candle.openTime)).toEqual([t0 + 60_000]);
    store.getState().prependCandles([candleFromOhlc({
      openTime: t0, open: 62990, high: 63010, low: 62980, close: 63000,
      volume: 2, tradeCount: 1, takerBuyVolume: 2,
    }, "1m")]);
    expect(applyOlder([print("h1b", t0, 63000, 2, "buy")])).toBe(true);
    manager.flushNow();
    const state = store.getState();
    expect(state.candles.map((candle) => candle.openTime)).toEqual([t0, t0 + 60_000]);
    expect(state.candles[0].open).toBe(62990);
    expect(state.candles[0].levels.get(63000)?.askVolume).toBe(2);
    expect(state.recentTrades).toHaveLength(0);
    expect(manager.tapeLogSize).toBe(0);
    expect(applyOlder([print("h1b", t0, 63000, 2, "buy")])).toBe(false);
    manager.disconnect();
  });

  it("keeps candlestick OHLC when footprint prints fill an existing kline column", () => {
    const store = createTerminalStore();
    const manager = new MarketDataManager(store);
    manager.subscribe("bybit-futures", "BTCUSDT", "perpetual", "1m", 10, 3, ["bybit-futures"]);
    const t0 = 1_700_000_040_000;
    const seeded = candleFromOhlc({
      openTime: t0, open: 62990, high: 63040, low: 62980, close: 63020,
      volume: 12, tradeCount: 8, takerBuyVolume: 7,
    }, "1m");
    store.setState({ candles: [seeded] });
    const applyOlder = (manager as unknown as { applyOlderFootprintHistory: (trades: NormalizedTrade[]) => boolean }).applyOlderFootprintHistory.bind(manager);
    expect(applyOlder([
      print("h1", t0, 63000, 2, "buy"),
      print("h2", t0 + 1_000, 63010, 1, "sell"),
    ])).toBe(true);
    manager.flushNow();
    const candle = store.getState().candles[0];
    expect(candle.open).toBe(62990);
    expect(candle.high).toBe(63040);
    expect(candle.low).toBe(62980);
    expect(candle.close).toBe(63020);
    expect(candle.ohlcOnly).toBe(false);
    expect(candle.levels.get(63000)?.askVolume).toBe(2);
    manager.disconnect();
  });

  it("keeps painting live candles while history is still loading", () => {
    const store = createTerminalStore();
    const manager = new MarketDataManager(store);
    manager.subscribe("bybit-futures", "BTCUSDT", "perpetual", "1m", 10, 3, ["bybit-futures"]);
    (manager as unknown as { historyLoading: boolean }).historyLoading = true;
    const live = (manager as unknown as { onTrade: (trade: NormalizedTrade) => void }).onTrade.bind(manager);
    const t0 = 1_700_000_040_000;
    live({
      id: "live-1", venue: "bybit-futures", symbol: "BTCUSDT", timestamp: t0, localTimestamp: t0,
      price: 63000, quantity: 1, quoteVolume: 63000, side: "buy", marketType: "perpetual",
    });
    manager.flushNow();
    expect(store.getState().currentCandle?.volume).toBe(1);
    manager.disconnect();
  });

  it("rebuilds the footprint when history arrives after a live candle already opened", () => {
    const store = createTerminalStore();
    const manager = new MarketDataManager(store);
    manager.subscribe("binance-futures", "BTCUSDT", "perpetual", "1m", 10, 3, ["binance-futures"]);
    const apply = (manager as unknown as { applyFootprintHistory: (trades: NormalizedTrade[]) => void }).applyFootprintHistory.bind(manager);
    const live = (manager as unknown as { onTrade: (trade: NormalizedTrade) => void }).onTrade.bind(manager);
    (manager as unknown as { finishHistoryLoad: () => void }).finishHistoryLoad();
    const t0 = 1_700_000_040_000;
    live({
      id: "live-1", venue: "binance-futures", symbol: "BTCUSDT", timestamp: t0 + 120_000, localTimestamp: t0 + 120_000,
      price: 63030, quantity: 1, quoteVolume: 63030, side: "buy", marketType: "perpetual",
    });
    apply([
      print("h1", t0, 63000, 2, "buy"),
      print("h2", t0 + 60_000, 63020, 3, "buy"),
      print("h3", t0 + 120_000, 63030, 1, "sell"),
    ]);
    manager.flushNow();
    const state = store.getState();
    expect(state.candles.map((candle) => candle.openTime)).toEqual([t0, t0 + 60_000]);
    expect(state.currentCandle?.openTime).toBe(t0 + 120_000);
    expect(state.session?.startTime).toBe(t0);
    manager.disconnect();
  });

  it("reloads chart data by clearing candles and resubscribing", () => {
    const store = createTerminalStore();
    const manager = new MarketDataManager(store);
    manager.subscribe("bybit-futures", "BTCUSDT", "perpetual", "1m", 10, 3, ["bybit-futures"]);
    const apply = (manager as unknown as { applyFootprintHistory: (trades: NormalizedTrade[]) => void }).applyFootprintHistory.bind(manager);
    const t0 = 1_700_000_040_000;
    apply([
      print("h1", t0, 63000, 2, "buy"),
      print("h2", t0 + 60_000, 63020, 3, "buy"),
    ]);
    manager.flushNow();
    expect(store.getState().candles).toHaveLength(1);
    manager.reloadChartData();
    expect(store.getState().candles).toHaveLength(0);
    expect(store.getState().currentCandle).toBeNull();
    expect(store.getState().historyStatus).toBe("ready");
    manager.disconnect();
  });

  it("does not reload chart data during a replay", () => {
    const store = createTerminalStore();
    const manager = new MarketDataManager(store);
    manager.beginReplay({
      venue: "bybit-futures",
      symbol: "BTCUSDT",
      marketType: "perpetual",
      timeframe: "1m",
      imbalanceThreshold: 3,
      selectedVenues: ["bybit-futures"],
    }, 1_700_000_040_000);
    manager.reloadChartData();
    expect(manager.isReplaying).toBe(true);
    expect(store.getState().historyStatus).toBe("idle");
    manager.endReplay();
  });

  it("builds OHLC-only candles from klines and keeps footprint ladders for the selected history", () => {
    const bars = parseOhlcKlines([
      [1_700_000_000_000, "100", "110", "90", "105", "12", 1_700_000_059_999, "1200", 8, "7"],
    ]);
    expect(bars).toHaveLength(1);
    const candle = candleFromOhlc(bars[0], "1m");
    expect(candle.ohlcOnly).toBe(true);
    expect(candle.high).toBe(110);
    expect(candle.low).toBe(90);
    expect(candle.delta).toBe(2);
    expect(candleFromOhlc({ ...bars[0], takerBuyVolume: Number.NaN }, "1m").delta).toBe(0);
    expect(candle.levels.size).toBe(0);

    setChartCandleLimit(2048);
    const footprint = Array.from({ length: 503 }, (_, i) => {
      const next = createEmptyCandle(i * 60_000, "1m");
      next.high = 110;
      next.low = 90;
      next.tradeCount = 1;
      return next;
    });
    const trimmed = trimChartCandles(footprint);
    expect(trimmed.filter((item) => item.ohlcOnly)).toHaveLength(0);
    expect(trimmed.filter((item) => !item.ohlcOnly)).toHaveLength(503);
    expect(toOhlcOnly(footprint[0]).levels.size).toBe(0);
  });

  it("caps chart history at the configured candle limit", () => {
    setChartCandleLimit(500);
    const candles = Array.from({ length: 520 }, (_, i) => createEmptyCandle(i * 60_000, "1m"));
    expect(trimChartCandles(candles)).toHaveLength(500);
    expect(historyTargetCandles(800)).toBe(500);
    setChartCandleLimit(2048);
    expect(trimChartCandles(candles)).toHaveLength(520);
  });
});
