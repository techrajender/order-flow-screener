import type { NextRequest } from "next/server";
import { unauthorizedIfAnonymous } from "@/lib/auth/dal";
import { cachedJson } from "@/lib/cache/cached";
import { cacheKeys } from "@/lib/cache/keys";

interface BinanceTicker {
  symbol?: string;
  lastPrice?: string;
  priceChangePercent?: string;
}

interface TickerQuote {
  last: number;
  changePct: number;
}

const TICKER_TTL_SEC = 4;

async function loadTickerMap(market: "spot" | "perpetual"): Promise<Record<string, TickerQuote>> {
  return cachedJson(cacheKeys.tickers(market), TICKER_TTL_SEC, async () => {
    const url =
      market === "spot" ? "https://api.binance.com/api/v3/ticker/24hr" : "https://fapi.binance.com/fapi/v1/ticker/24hr";
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw new Error("Ticker request failed");
    const rows = (await response.json()) as BinanceTicker[];
    const next: Record<string, TickerQuote> = {};
    if (!Array.isArray(rows)) return next;
    for (const row of rows) {
      if (!row.symbol) continue;
      const last = Number(row.lastPrice);
      const changePct = Number(row.priceChangePercent);
      if (!Number.isFinite(last)) continue;
      next[row.symbol] = { last, changePct: Number.isFinite(changePct) ? changePct : 0 };
    }
    return next;
  });
}

export async function GET(request: NextRequest) {
  const denied = await unauthorizedIfAnonymous();
  if (denied) return denied;
  const market = request.nextUrl.searchParams.get("market") === "spot" ? "spot" : "perpetual";
  const wanted = (request.nextUrl.searchParams.get("symbols") ?? "")
    .split(",")
    .map((item) => item.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 80);

  try {
    const all = await loadTickerMap(market);
    const quotes: Record<string, TickerQuote> = {};
    const symbols = wanted.length > 0 ? wanted : Object.keys(all);
    for (const symbol of symbols) {
      if (all[symbol]) quotes[symbol] = all[symbol];
    }
    return Response.json({ market, quotes }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ error: "Tickers are unavailable" }, { status: 502 });
  }
}
