import {
  addWatchlistSymbol,
  binanceQuoteSymbol,
  DEFAULT_WATCHLIST,
  removeWatchlistSymbol,
  sanitizeWatchlist,
  watchlistTabFor,
} from "@/lib/watchlist/watchlist";

describe("watchlist", () => {
  it("keeps the default lists when nothing is saved", () => {
    expect(sanitizeWatchlist(null)).toEqual(DEFAULT_WATCHLIST);
  });

  it("drops unknown symbols and duplicates", () => {
    const cleaned = sanitizeWatchlist({
      futures: ["btcusdt", "BTCUSDT", "NOTACOIN", "XAUUSDT"],
      forex: ["EUR/USD", "eur_usd", "NOPE"],
      "us-perp": ["NVDA.US", "NVDA"],
    });
    expect(cleaned.futures).toEqual(["BTCUSDT", "XAUUSDT"]);
    expect(cleaned.forex).toEqual(["EUR/USD"]);
    expect(cleaned["us-perp"]).toEqual(["NVDA.US"]);
    expect(cleaned.spot).toEqual(DEFAULT_WATCHLIST.spot);
  });

  it("adds and removes a symbol on one tab", () => {
    const added = addWatchlistSymbol(DEFAULT_WATCHLIST, "futures", "XRPUSDT");
    expect(added.futures).toContain("XRPUSDT");
    expect(removeWatchlistSymbol(added, "futures", "XRPUSDT").futures).not.toContain("XRPUSDT");
  });

  it("maps the active instrument onto a watchlist tab", () => {
    expect(watchlistTabFor("BTCUSDT", "perpetual")).toBe("futures");
    expect(watchlistTabFor("BTCUSDT", "spot")).toBe("spot");
    expect(watchlistTabFor("EUR/USD", "forex")).toBe("forex");
    expect(watchlistTabFor("NVDA.US", "perpetual")).toBe("us-perp");
  });

  it("quotes crypto and US perps on Binance and skips forex", () => {
    expect(binanceQuoteSymbol("BTCUSDT")).toBe("BTCUSDT");
    expect(binanceQuoteSymbol("NVDA.US")).toBe("NVDAUSDT");
    expect(binanceQuoteSymbol("EUR/USD")).toBeNull();
  });
});
