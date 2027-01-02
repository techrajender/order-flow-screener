"use client";

import { useEffect, useState } from "react";
import { binanceQuoteSymbol } from "@/lib/watchlist/watchlist";
import type { MarketType } from "@/lib/types/market";

export interface WatchQuote {
  last: number;
  changePct: number;
}

const EMPTY_QUOTES: Record<string, WatchQuote> = {};

/** 24h last price and change for the visible watchlist rows. */
export function useWatchlistQuotes(symbols: string[], marketType: MarketType): Record<string, WatchQuote> {
  const [quotes, setQuotes] = useState<Record<string, WatchQuote>>(EMPTY_QUOTES);
  const key = `${marketType}:${symbols.join(",")}`;
  const skip = marketType === "forex" || symbols.length === 0;

  useEffect(() => {
    if (skip) return;
    const wanted = new Map<string, string>();
    for (const symbol of symbols) {
      const native = binanceQuoteSymbol(symbol);
      if (native) wanted.set(native, symbol);
    }
    if (wanted.size === 0) return;

    const controller = new AbortController();
    const load = async () => {
      const market = marketType === "spot" ? "spot" : "perpetual";
      const params = new URLSearchParams({ market, symbols: [...wanted.keys()].join(",") });
      const response = await fetch(`/api/market/tickers?${params}`, { signal: controller.signal, cache: "no-store" });
      if (!response.ok) return;
      const body = (await response.json()) as { quotes?: Record<string, WatchQuote> };
      const next: Record<string, WatchQuote> = {};
      for (const [native, appSymbol] of wanted) {
        const quote = body.quotes?.[native];
        if (quote && Number.isFinite(quote.last)) next[appSymbol] = quote;
      }
      setQuotes(next);
    };

    void load().catch(() => undefined);
    const timer = window.setInterval(() => {
      void load().catch(() => undefined);
    }, 5000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [key, marketType, skip, symbols]);

  return skip ? EMPTY_QUOTES : quotes;
}
