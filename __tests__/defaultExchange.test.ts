/**
 * @jest-environment node
 */
import { applyDefaultExchange, sanitizeDefaultExchange } from "@/lib/config/defaultExchange";
import { createTerminalStore } from "@/lib/store/terminalStore";

describe("default exchange", () => {
  it("falls back to Bybit perpetual when the saved value is unusable", () => {
    expect(sanitizeDefaultExchange(null)).toEqual({ venue: "bybit-futures", marketType: "perpetual" });
    expect(sanitizeDefaultExchange({ venue: "not-a-venue", marketType: "spot" })).toEqual({
      venue: "bybit-futures",
      marketType: "perpetual",
    });
  });

  it("derives the market from the saved venue", () => {
    expect(sanitizeDefaultExchange({ venue: "binance-spot", marketType: "perpetual" })).toEqual({
      venue: "binance-spot",
      marketType: "spot",
    });
    expect(sanitizeDefaultExchange({ venue: "all-spot" })).toEqual({ venue: "all-spot", marketType: "spot" });
  });

  it("opens the saved exchange and keeps BTC when that venue lists it", () => {
    const store = createTerminalStore();
    applyDefaultExchange(store, { venue: "okx-futures", marketType: "perpetual" });
    expect(store.getState()).toMatchObject({
      symbol: "BTCUSDT",
      venue: "okx-futures",
      marketType: "perpetual",
      selectedVenues: ["okx-futures"],
    });
  });

  it("switches to spot when the default exchange is a spot venue", () => {
    const store = createTerminalStore();
    applyDefaultExchange(store, { venue: "coinbase-spot", marketType: "spot" });
    expect(store.getState()).toMatchObject({
      venue: "coinbase-spot",
      marketType: "spot",
      selectedVenues: ["coinbase-spot"],
    });
  });
});
