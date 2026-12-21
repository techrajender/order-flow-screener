import { EventEmitter } from "events";
import type { NormalizedTrade, Venue } from "@/lib/types/market";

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

jest.mock("@/lib/engine/history", () => {
  const actual = jest.requireActual("@/lib/engine/history");
  return { ...actual, fetchVenuePrints: jest.fn(async () => []) };
});

import { fetchVenuePrints } from "@/lib/engine/history";
import { createTerminalStore } from "@/lib/store/terminalStore";
import { MarketDataManager } from "@/lib/managers/marketDataManager";

const T0 = 1_700_000_040_000;
const MIN = 60_000;

const print = (id: string, timestamp: number, price: number, quantity: number, side: "buy" | "sell" = "buy"): NormalizedTrade => ({
  id,
  venue: "bybit-futures",
  symbol: "BTCUSDT",
  timestamp,
  localTimestamp: timestamp,
  price,
  quantity,
  quoteVolume: price * quantity,
  side,
  marketType: "perpetual",
});

function setup() {
  const store = createTerminalStore();
  const manager = new MarketDataManager(store);
  manager.subscribe("bybit-futures", "BTCUSDT", "perpetual", "1m", 10, 3, ["bybit-futures"]);
  return { store, manager, feed: fakes.get("bybit-futures")! };
}

const allCandles = (store: ReturnType<typeof createTerminalStore>) => {
  const s = store.getState();
  return s.currentCandle ? [...s.candles, s.currentCandle] : s.candles;
};

describe("hidden tab data", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(T0);
    fakes.clear();
    (fetchVenuePrints as jest.Mock).mockReset();
    (fetchVenuePrints as jest.Mock).mockResolvedValue([]);
  });
  afterEach(() => jest.useRealTimers());

  it("keeps applying live prints while the feed is paused", () => {
    const { store, manager, feed } = setup();
    feed.emit("trade", print("a", T0 + 1_000, 100, 2));
    manager.pause();
    feed.emit("trade", print("b", T0 + 2_000, 101, 3, "sell"));
    manager.resume();
    jest.advanceTimersByTime(100);

    const [candle] = allCandles(store);
    expect(candle.volume).toBe(5);
    expect(candle.delta).toBe(-1);
    manager.disconnect();
  });

  it("fills candles that opened while the tab was away", async () => {
    const { store, manager, feed } = setup();
    feed.emit("trade", print("live-1", T0 + 1_000, 100, 1));
    jest.advanceTimersByTime(100);

    (fetchVenuePrints as jest.Mock).mockResolvedValue([
      print("gap-1", T0 + 20_000, 100, 4, "sell"),
      print("gap-2", T0 + MIN + 5_000, 99, 2, "buy"),
      print("gap-3", T0 + 2 * MIN + 5_000, 98, 3, "sell"),
    ]);
    jest.setSystemTime(T0 + 2 * MIN + 10_000);

    await manager.catchUpLiveGap();

    const candles = allCandles(store);
    expect(candles.map((candle) => candle.openTime)).toEqual([T0, T0 + MIN, T0 + 2 * MIN]);
    expect(candles[0].volume).toBe(5);
    expect(candles[0].delta).toBe(-3);
    expect(candles[1].volume).toBe(2);
    expect(candles[2].volume).toBe(3);
    expect(candles[2].delta).toBe(-3);
    expect(candles[2].cumulativeDelta).toBe(-4);
    manager.disconnect();
  });
});
