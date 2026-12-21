import { venuesForSelection, venueSupports } from "@/lib/adapters/capabilities";
import { FOREX_SYMBOLS } from "@/lib/config/venues";
import { isStockSymbol } from "@/lib/config/stocks";
import type { MarketType, Venue, VenueSelection } from "@/lib/types/market";
import type { TerminalStore } from "@/lib/store/terminalStore";
import type { StoreApi } from "zustand";

export interface DefaultExchange {
  venue: VenueSelection;
  marketType: MarketType;
}

export const FACTORY_DEFAULT_EXCHANGE: DefaultExchange = {
  venue: "bybit-futures",
  marketType: "perpetual",
};

const VENUES = new Set<string>([
  "binance-futures", "binance-spot", "bybit-futures", "bybit-spot",
  "okx-futures", "okx-spot", "bitget-futures", "bitget-spot",
  "hyperliquid", "deribit", "coinbase-spot",
  "gate-futures", "gate-spot", "kucoin-futures", "kucoin-spot",
  "kraken-futures", "kraken-spot", "htx-futures", "htx-spot",
  "finnhub-forex", "all-perps", "all-spot",
]);

function marketTypeForVenue(venue: VenueSelection): MarketType {
  if (venue === "all-spot" || venue.endsWith("-spot") || venue === "coinbase-spot") return "spot";
  if (venue === "finnhub-forex") return "forex";
  return "perpetual";
}

/** Keep a saved default only when the venue and market still match. */
export function sanitizeDefaultExchange(saved: unknown): DefaultExchange {
  const raw = (saved ?? {}) as Partial<DefaultExchange>;
  const venue = typeof raw.venue === "string" && VENUES.has(raw.venue) ? (raw.venue as VenueSelection) : FACTORY_DEFAULT_EXCHANGE.venue;
  const marketType = marketTypeForVenue(venue);
  return { venue, marketType };
}

function fallbackSymbol(marketType: MarketType): string {
  return marketType === "forex" ? "EUR/USD" : "BTCUSDT";
}

function symbolFits(symbol: string, venue: VenueSelection, marketType: MarketType): boolean {
  if (marketType === "forex") return (FOREX_SYMBOLS as readonly string[]).includes(symbol);
  if (isStockSymbol(symbol)) return marketType === "perpetual" && (venue === "all-perps" || venueSupports(venue as Venue, symbol, "perpetual"));
  if (symbol.includes("/")) return false;
  if (venue === "all-perps" || venue === "all-spot") return venuesForSelection(venue, marketType, symbol).length > 0;
  return venueSupports(venue as Venue, symbol, marketType);
}

/** Open the saved exchange, keeping the current coin when that venue lists it. */
export function applyDefaultExchange(store: StoreApi<TerminalStore>, pref: DefaultExchange): void {
  const next = sanitizeDefaultExchange(pref);
  const state = store.getState();
  if (state.replay) return;
  if (state.venue === next.venue && state.marketType === next.marketType) return;

  if (!symbolFits(state.symbol, next.venue, next.marketType)) {
    state.setSymbol(fallbackSymbol(next.marketType));
  }
  if (store.getState().marketType !== next.marketType) {
    store.getState().setMarketType(next.marketType);
  }
  store.getState().setVenue(next.venue);
  if (next.venue === "all-perps" || next.venue === "all-spot") {
    const symbol = store.getState().symbol;
    store.getState().setSelectedVenues(venuesForSelection(next.venue, next.marketType, symbol));
  }
}
