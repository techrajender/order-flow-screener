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

import { historyLookbackMs, historyNativeSymbol, mergePrints } from "@/lib/engine/history";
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
    expect(historyLookbackMs("5m")).toBe(48 * 300_000);
    expect(historyLookbackMs("1m")).toBe(48 * 60_000);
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

  it("prepends older footprint candles when the chart asks for earlier prints", () => {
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
    const lastBefore = store.getState().session?.last;
    expect(applyOlder([
      print("h1", t0, 63000, 2, "buy"),
      print("h2", t0 + 60_000, 63020, 3, "buy"),
    ])).toBe(true);
    manager.flushNow();
    const state = store.getState();
    expect(state.candles.map((candle) => candle.openTime)).toEqual([t0, t0 + 60_000]);
    expect(state.candles[0].levels.get(63000)?.askVolume).toBe(2);
    expect(state.candles[1].cumulativeDelta).toBe(5);
    expect(state.currentCandle?.cumulativeDelta).toBe(4);
    expect(state.session?.last).toBe(lastBefore);
    expect(state.session?.startTime).toBe(t0);
    expect(state.volumeProfile?.totalVolume).toBe(6);
    expect(state.recentTrades).toHaveLength(0);
    expect(manager.tapeLogSize).toBe(0);
    expect(applyOlder([print("h1", t0, 63000, 2, "buy")])).toBe(false);
    manager.disconnect();
  });
});
