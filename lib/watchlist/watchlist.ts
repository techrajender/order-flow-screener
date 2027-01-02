import { FOREX_SYMBOLS } from "@/lib/config/venues";
import { isMetal, venuesWithData } from "@/lib/config/instruments";
import { isStockSymbol, stockNativeSymbol, STOCK_SYMBOLS } from "@/lib/config/stocks";
import type { MarketType } from "@/lib/types/market";

export type WatchlistTab = "futures" | "spot" | "forex" | "us-perp";

export type WatchlistMap = Record<WatchlistTab, string[]>;

export const WATCHLIST_TABS: { value: WatchlistTab; label: string }[] = [
  { value: "futures", label: "Futures" },
  { value: "spot", label: "Spot" },
  { value: "forex", label: "Forex" },
  { value: "us-perp", label: "US Perp" },
];

export const DEFAULT_WATCHLIST: WatchlistMap = {
  futures: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XAUUSDT"],
  spot: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT"],
  forex: ["EUR/USD", "GBP/USD", "USD/JPY", "AUD/USD"],
  "us-perp": ["NVDA.US", "TSLA.US", "AAPL.US"],
};

const MAX_WATCHLIST = 40;

export function watchlistTabFor(symbol: string, marketType: MarketType): WatchlistTab {
  if (isStockSymbol(symbol)) return "us-perp";
  if (marketType === "forex" || symbol.includes("/")) return "forex";
  if (marketType === "spot") return "spot";
  return "futures";
}

export function marketTypeForTab(tab: WatchlistTab): MarketType {
  if (tab === "spot") return "spot";
  if (tab === "forex") return "forex";
  return "perpetual";
}

function allowedSymbol(tab: WatchlistTab, symbol: string): boolean {
  const key = symbol.trim().toUpperCase();
  if (!key) return false;
  if (tab === "forex") return (FOREX_SYMBOLS as readonly string[]).includes(symbol.includes("/") ? symbol : key.replace("_", "/"));
  if (tab === "us-perp") return STOCK_SYMBOLS.includes(symbol) || STOCK_SYMBOLS.includes(`${key.replace(/USDT$/, "")}.US`);
  if (tab === "spot") return venuesWithData(key, "spot").length > 0 && !isMetal(key);
  return venuesWithData(key, "perpetual").length > 0 && !isStockSymbol(key);
}

function normalizeSymbol(tab: WatchlistTab, symbol: string): string | null {
  const raw = symbol.trim();
  if (!raw) return null;
  if (tab === "forex") {
    const pair = raw.toUpperCase().replace("_", "/");
    return (FOREX_SYMBOLS as readonly string[]).includes(pair) ? pair : null;
  }
  if (tab === "us-perp") {
    const stock = raw.toUpperCase().endsWith(".US") ? raw.toUpperCase() : `${raw.toUpperCase().replace(/USDT$/, "")}.US`;
    return STOCK_SYMBOLS.includes(stock) ? stock : null;
  }
  const crypto = raw.toUpperCase();
  return allowedSymbol(tab, crypto) ? crypto : null;
}

export function sanitizeWatchlist(saved: unknown): WatchlistMap {
  const raw = saved && typeof saved === "object" && !Array.isArray(saved) ? (saved as Partial<Record<WatchlistTab, unknown>>) : {};
  const next = { ...DEFAULT_WATCHLIST };
  for (const tab of Object.keys(DEFAULT_WATCHLIST) as WatchlistTab[]) {
    const list = raw[tab];
    if (!Array.isArray(list)) continue;
    const seen = new Set<string>();
    const cleaned: string[] = [];
    for (const item of list) {
      if (typeof item !== "string") continue;
      const symbol = normalizeSymbol(tab, item);
      if (!symbol || seen.has(symbol)) continue;
      seen.add(symbol);
      cleaned.push(symbol);
      if (cleaned.length >= MAX_WATCHLIST) break;
    }
    next[tab] = cleaned;
  }
  return next;
}

export function addWatchlistSymbol(list: WatchlistMap, tab: WatchlistTab, symbol: string): WatchlistMap {
  const nextSymbol = normalizeSymbol(tab, symbol);
  if (!nextSymbol || list[tab].includes(nextSymbol) || list[tab].length >= MAX_WATCHLIST) return list;
  return { ...list, [tab]: [...list[tab], nextSymbol] };
}

export function removeWatchlistSymbol(list: WatchlistMap, tab: WatchlistTab, symbol: string): WatchlistMap {
  return { ...list, [tab]: list[tab].filter((item) => item !== symbol) };
}

/** Binance ticker symbol for a watchlist row. Forex has no Binance book. */
export function binanceQuoteSymbol(symbol: string): string | null {
  if (symbol.includes("/")) return null;
  if (isStockSymbol(symbol)) return stockNativeSymbol("binance-futures", symbol) ?? null;
  return symbol.toUpperCase();
}
