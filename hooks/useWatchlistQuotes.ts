"use client";

import { useEffect, useState } from "react";
import { binanceQuoteSymbol } from "@/lib/watchlist/watchlist";
import type { MarketType } from "@/lib/types/market";

export interface WatchQuote {
  last: number;
  changePct: number;
}

interface BinanceTicker {
  symbol?: string;
  lastPrice?: string;
  priceChangePercent?: string;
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
      const base =
        marketType === "spot" ? "https://api.binance.com/api/v3/ticker/24hr" : "https://fapi.binance.com/fapi/v1/ticker/24hr";
      const response = await fetch(base, { signal: controller.signal });
      if (!response.ok) return;
      const rows = (await response.json()) as BinanceTicker[];
      if (!Array.isArray(rows)) return;
      const next: Record<string, WatchQuote> = {};
      for (const row of rows) {
        const appSymbol = row.symbol ? wanted.get(row.symbol) : undefined;
        if (!appSymbol) continue;
        const last = Number(row.lastPrice);
        const changePct = Number(row.priceChangePercent);
        if (!Number.isFinite(last)) continue;
        next[appSymbol] = { last, changePct: Number.isFinite(changePct) ? changePct : 0 };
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
