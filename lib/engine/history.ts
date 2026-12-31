// ============================================================
// FOOTPRINT HISTORY
// Backfills recent public trade prints so the footprint can draw
// earlier candles. Only executed trades are loaded: those are the
// prints that build bid × ask, delta, volume profile and VWAP.
// ============================================================

import { coinbaseProductId } from "@/lib/adapters/coinbase";
import { gatePair } from "@/lib/adapters/gate";
import { hyperliquidCoin } from "@/lib/adapters/hyperliquid";
import { kucoinSymbol } from "@/lib/adapters/kucoin";
import { okxInstId } from "@/lib/adapters/okx";
import { krakenSymbol } from "@/lib/adapters/kraken";
import { isStockSymbol, stockNativeSymbol } from "@/lib/config/stocks";
import { resolveTickSize } from "@/lib/engine/analytics";
import { TIMEFRAME_MS } from "@/lib/engine/orderFlowEngine";
import { getChartCandleLimit, parseOhlcKlines, type OhlcBar } from "@/lib/engine/ohlcHistory";
import type { MarketType, NormalizedTrade, Timeframe, TradeSide, Venue } from "@/lib/types/market";

export const HISTORY_CANDLES = 40;
export const HISTORY_PAGES = 24;
export const OLDER_HISTORY_PAGES = 12;
export const MAX_HISTORY_TRADES = 1_600_000;
const MAX_TRADES_PER_VENUE = 200_000;
const FETCH_MS = 8_000;

export interface HistoryQuery {
  /** Normalized id of the oldest print already on the chart. */
  beforeId?: string;
  pages?: number;
}

/** Candles to keep on the chart: at least 40, or enough to fill the visible plot. */
export function historyTargetCandles(visibleCandles = 0, maxCandles = getChartCandleLimit()): number {
  return Math.min(maxCandles, Math.max(HISTORY_CANDLES, Math.ceil(visibleCandles)));
}

/** Page count for one venue fetch. OKX pages are 100 prints; most others are 1000. */
export function historyPagesForVenue(venue: Venue, maxTrades = MAX_TRADES_PER_VENUE): number {
  const pageSize = venue === "okx-futures" || venue === "okx-spot" ? 100 : 1000;
  return Math.min(200, Math.max(1, Math.ceil(maxTrades / pageSize)));
}

const nativeBase = (venue: Venue, symbol: string): string => {
  if (!isStockSymbol(symbol)) return symbol;
  return stockNativeSymbol(venue, symbol) ?? symbol;
};

export function historyNativeSymbol(venue: Venue, symbol: string): string {
  const base = nativeBase(venue, symbol);
  switch (venue) {
    case "okx-futures": return okxInstId(base, true);
    case "okx-spot": return okxInstId(base, false);
    case "gate-futures":
    case "gate-spot": return gatePair(base);
    case "kucoin-futures": return kucoinSymbol(base, true);
    case "kucoin-spot": return kucoinSymbol(base, false);
    case "kraken-futures": return krakenSymbol(base, true);
    case "kraken-spot": return krakenSymbol(base, false);
    case "coinbase-spot": return coinbaseProductId(base);
    case "hyperliquid": return hyperliquidCoin(base);
    case "htx-futures": return `${base.toUpperCase().replace(/-?USDT$/, "")}-USDT`;
    case "htx-spot": return `${base.toUpperCase().replace(/-?USDT$/, "").toLowerCase()}usdt`;
    case "deribit": {
      const s = base.toUpperCase();
      if (s.endsWith("-PERPETUAL")) return s;
      return `${s.replace("USDT", "").replace("USD", "")}-PERPETUAL`;
    }
    default: return base.toUpperCase();
  }
}

export function historyLookbackMs(timeframe: Timeframe, candles = HISTORY_CANDLES): number {
  return Math.max(1, candles) * TIMEFRAME_MS[timeframe];
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function getJson(url: string, signal: AbortSignal, init?: RequestInit): Promise<unknown> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch(url, { ...init, signal: AbortSignal.any([signal, AbortSignal.timeout(FETCH_MS)]) });
    if (response.status === 429 || response.status === 418) {
      // A long Retry-After would leave the footprint on the loading overlay.
      // Fail this attempt quickly; the background fill can try again.
      if (attempt >= 1 || response.status === 418) {
        throw new Error(`History request failed (${response.status})`);
      }
      await sleep(800, signal);
      continue;
    }
    if (!response.ok) throw new Error(`History request failed (${response.status})`);
    return response.json();
  }
  throw new Error("History request failed (429)");
}

function aborted(signal: AbortSignal, err: unknown): boolean {
  return signal.aborted || (err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError"));
}

function rawId(id: string | undefined, prefix: string): string {
  if (!id) return "";
  return id.startsWith(`${prefix}-`) ? id.slice(prefix.length + 1) : id;
}

function trade(
  venue: Venue,
  symbol: string,
  marketType: MarketType,
  id: string,
  timestamp: number,
  price: number,
  quantity: number,
  side: TradeSide
): NormalizedTrade | null {
  if (!id || !Number.isFinite(timestamp) || !(price > 0) || !(quantity > 0)) return null;
  return { id, venue, symbol, timestamp, localTimestamp: timestamp, price, quantity, quoteVolume: price * quantity, side, marketType };
}

function sideOf(value: unknown): TradeSide {
  const s = String(value ?? "").toLowerCase();
  return s === "buy" || s === "b" || s === "bid" ? "buy" : "sell";
}

function pushTrade(out: NormalizedTrade[], item: NormalizedTrade | null, from: number, to: number): void {
  if (item && item.timestamp >= from && item.timestamp <= to) out.push(item);
}

async function okxContractValue(instId: string, signal: AbortSignal): Promise<number> {
  try {
    const body = (await getJson(`https://www.okx.com/api/v5/public/instruments?instType=SWAP&instId=${encodeURIComponent(instId)}`, signal)) as { data?: Array<{ ctVal?: string }> };
    const value = Number(body.data?.[0]?.ctVal);
    return value > 0 ? value : 1;
  } catch {
    return 1;
  }
}

async function gateMultiplier(contract: string, signal: AbortSignal): Promise<number> {
  try {
    const body = (await getJson(`https://api.gateio.ws/api/v4/futures/usdt/contracts/${encodeURIComponent(contract)}`, signal)) as { quanto_multiplier?: string };
    const value = Number(body.quanto_multiplier);
    return value > 0 ? value : 1;
  } catch {
    return 1;
  }
}

async function kucoinMultiplier(symbol: string, signal: AbortSignal): Promise<number> {
  try {
    const body = (await getJson(`/api/kucoin?op=contract&symbol=${encodeURIComponent(symbol)}`, signal)) as { data?: { multiplier?: string | number } };
    const value = Number(body.data?.multiplier);
    return value > 0 ? value : 1;
  } catch {
    return 1;
  }
}

async function htxContractSize(contract: string, signal: AbortSignal): Promise<number> {
  try {
    const body = (await getJson(`/api/htx?op=contract&contract=${encodeURIComponent(contract)}`, signal)) as { data?: Array<{ contract_size?: number }> };
    const value = Number(body.data?.[0]?.contract_size);
    return value > 0 ? value : 1;
  } catch {
    return 1;
  }
}

async function fetchBinanceTrades(venue: Venue, symbol: string, marketType: MarketType, from: number, to: number, signal: AbortSignal, pages: number): Promise<NormalizedTrade[]> {
  const futures = venue === "binance-futures";
  const base = futures ? "https://fapi.binance.com/fapi/v1/aggTrades" : "https://api.binance.com/api/v3/aggTrades";
  const prefix = futures ? "bf" : "bs";
  const out: NormalizedTrade[] = [];
  let end = to;
  for (let page = 0; page < pages && out.length < MAX_TRADES_PER_VENUE && end > from; page++) {
    // endTime alone returns the most recent prints up to `end`. A startTime
    // window returns the oldest page in that hour and would skip the live edge.
    let rows: Array<{ a: number; p: string; q: string; T: number; m: boolean }>;
    try {
      rows = (await getJson(`${base}?symbol=${encodeURIComponent(symbol)}&endTime=${end}&limit=1000`, signal)) as Array<{ a: number; p: string; q: string; T: number; m: boolean }>;
    } catch (err) {
      if (aborted(signal, err) || out.length) break;
      throw err;
    }
    if (!Array.isArray(rows) || !rows.length) break;
    for (const row of rows) pushTrade(out, trade(venue, symbol, marketType, `${prefix}-${row.a}`, row.T, Number(row.p), Number(row.q), row.m ? "sell" : "buy"), from, to);
    const oldest = rows[0]?.T ?? end;
    if (!(oldest < end) || oldest <= from || rows.length < 1000) break;
    end = oldest - 1;
    // aggTrades weight is 20; stay under the 2,400/min IP cap while paging back.
    if (page + 1 < pages) {
      try {
        await sleep(520, signal);
      } catch {
        break;
      }
    }
  }
  return out;
}

async function fetchBybitTrades(venue: Venue, symbol: string, marketType: MarketType, from: number, to: number, signal: AbortSignal): Promise<NormalizedTrade[]> {
  const category = venue === "bybit-spot" ? "spot" : "linear";
  const limit = category === "spot" ? 60 : 1000;
  const prefix = venue === "bybit-spot" ? "bbs" : "bb";
  const body = (await getJson(`https://api.bybit.com/v5/market/recent-trade?category=${category}&symbol=${encodeURIComponent(symbol)}&limit=${limit}`, signal)) as { result?: { list?: Array<{ execId: string; price: string; size: string; side: string; time: string }> } };
  const out: NormalizedTrade[] = [];
  for (const row of body.result?.list ?? []) {
    pushTrade(out, trade(venue, symbol, marketType, `${prefix}-${row.execId}`, Number(row.time), Number(row.price), Number(row.size), sideOf(row.side)), from, to);
  }
  return out;
}

async function fetchOkxTrades(venue: Venue, instId: string, marketType: MarketType, from: number, to: number, signal: AbortSignal, contractValue: number, beforeId: string | undefined, pages: number): Promise<NormalizedTrade[]> {
  const prefix = venue === "okx-spot" ? "okxs" : "okx";
  const out: NormalizedTrade[] = [];
  let after = rawId(beforeId, prefix);
  let byTime = !after && to < Date.now() - 2_000;
  if (byTime) after = String(to);
  for (let page = 0; page < pages && out.length < MAX_TRADES_PER_VENUE; page++) {
    const cursor = after ? `&type=${byTime ? "2" : "1"}&after=${encodeURIComponent(after)}` : "";
    const url = `https://www.okx.com/api/v5/market/history-trades?instId=${encodeURIComponent(instId)}&limit=100${cursor}`;
    let body: { data?: Array<{ tradeId: string; px: string; sz: string; side: string; ts: string }> };
    try {
      body = (await getJson(url, signal)) as { data?: Array<{ tradeId: string; px: string; sz: string; side: string; ts: string }> };
    } catch (err) {
      if (aborted(signal, err) || out.length) break;
      throw err;
    }
    const rows = body.data ?? [];
    if (!rows.length) break;
    for (const row of rows) pushTrade(out, trade(venue, instId, marketType, `${prefix}-${row.tradeId}`, Number(row.ts), Number(row.px), Number(row.sz) * contractValue, sideOf(row.side)), from, to);
    const oldest = rows[rows.length - 1];
    if (!oldest || Number(oldest.ts) < from) break;
    after = oldest.tradeId;
    byTime = false;
  }
  return out;
}

async function fetchBitgetTrades(venue: Venue, symbol: string, marketType: MarketType, from: number, to: number, signal: AbortSignal, pages: number): Promise<NormalizedTrade[]> {
  const prefix = venue === "bitget-spot" ? "bgs" : "bg";
  const out: NormalizedTrade[] = [];
  let end = to;
  for (let page = 0; page < pages && out.length < MAX_TRADES_PER_VENUE && end > from; page++) {
    const url = venue === "bitget-spot"
      ? `https://api.bitget.com/api/v2/spot/market/fills-history?symbol=${encodeURIComponent(symbol)}&limit=1000&endTime=${end}`
      : `https://api.bitget.com/api/v2/mix/market/fills-history?symbol=${encodeURIComponent(symbol)}&productType=USDT-FUTURES&limit=1000&endTime=${end}`;
    let body: { data?: Array<{ tradeId: string; price: string; size: string; side: string; ts: string }> };
    try {
      body = (await getJson(url, signal)) as { data?: Array<{ tradeId: string; price: string; size: string; side: string; ts: string }> };
    } catch (err) {
      if (aborted(signal, err) || out.length) break;
      throw err;
    }
    const rows = body.data ?? [];
    if (!rows.length) break;
    for (const row of rows) pushTrade(out, trade(venue, symbol, marketType, `${prefix}-${row.tradeId}`, Number(row.ts), Number(row.price), Number(row.size), sideOf(row.side)), from, to);
    const oldest = Math.min(...rows.map((r) => Number(r.ts)));
    if (!(oldest < end) || oldest <= from) break;
    end = oldest - 1;
  }
  return out;
}

async function fetchGateTrades(venue: Venue, symbol: string, marketType: MarketType, from: number, to: number, signal: AbortSignal, multiplier: number, pages: number): Promise<NormalizedTrade[]> {
  const out: NormalizedTrade[] = [];
  const futures = venue === "gate-futures";
  let end = Math.floor(to / 1000);
  const start = Math.floor(from / 1000);
  for (let page = 0; page < pages && out.length < MAX_TRADES_PER_VENUE && end > start; page++) {
    const url = futures
      ? `https://api.gateio.ws/api/v4/futures/usdt/trades?contract=${encodeURIComponent(symbol)}&limit=1000&from=${start}&to=${end}`
      : `https://api.gateio.ws/api/v4/spot/trades?currency_pair=${encodeURIComponent(symbol)}&limit=1000&from=${start}&to=${end}`;
    const rows = (await getJson(url, signal)) as Array<Record<string, unknown>>;
    if (!Array.isArray(rows) || !rows.length) break;
    for (const row of rows) {
      if (futures) {
        const size = Number(row.size);
        const ts = Math.round(Number(row.create_time_ms));
        pushTrade(out, trade(venue, symbol, marketType, `gtf-${row.id}`, ts, Number(row.price), Math.abs(size) * multiplier, size > 0 ? "buy" : "sell"), from, to);
      } else {
        const ts = Math.round(Number(row.create_time_ms));
        pushTrade(out, trade(venue, symbol, marketType, `gts-${row.id}`, ts, Number(row.price), Number(row.amount), sideOf(row.side)), from, to);
      }
    }
    const oldest = Math.min(...rows.map((r) => Math.round(Number(r.create_time_ms))));
    if (!(oldest < end * 1000) || oldest <= from || rows.length < 1000) break;
    end = Math.floor(oldest / 1000);
  }
  return out;
}

async function fetchKucoinTrades(venue: Venue, symbol: string, marketType: MarketType, from: number, to: number, signal: AbortSignal, multiplier: number): Promise<NormalizedTrade[]> {
  const futures = venue === "kucoin-futures";
  const url = futures
    ? `/api/kucoin?op=trades&market=futures&symbol=${encodeURIComponent(symbol)}`
    : `/api/kucoin?op=trades&market=spot&symbol=${encodeURIComponent(symbol)}`;
  const body = (await getJson(url, signal)) as { data?: Array<Record<string, unknown>> };
  const out: NormalizedTrade[] = [];
  for (const row of body.data ?? []) {
    const ts = futures ? Math.round(Number(row.ts) / 1e6) : Math.round(Number(row.time) / 1e6);
    const qty = Number(row.size) * multiplier;
    const prefix = futures ? "kcf" : "kcs";
    pushTrade(out, trade(venue, symbol, marketType, `${prefix}-${row.tradeId}`, ts, Number(row.price), qty, sideOf(row.side)), from, to);
  }
  return out;
}

async function fetchKrakenTrades(venue: Venue, symbol: string, marketType: MarketType, from: number, to: number, signal: AbortSignal, pages: number): Promise<NormalizedTrade[]> {
  const out: NormalizedTrade[] = [];
  if (venue === "kraken-futures") {
    let lastTime = to < Date.now() - 2_000 ? new Date(to).toISOString() : "";
    for (let page = 0; page < pages && out.length < MAX_TRADES_PER_VENUE; page++) {
      const url = `/api/kraken?op=history&symbol=${encodeURIComponent(symbol)}${lastTime ? `&lastTime=${encodeURIComponent(lastTime)}` : ""}`;
      let body: { history?: Array<{ uid: string; time: string; price: number; size: number; side: string }> };
      try {
        body = (await getJson(url, signal)) as { history?: Array<{ uid: string; time: string; price: number; size: number; side: string }> };
      } catch (err) {
        if (aborted(signal, err)) break;
        throw err;
      }
      const rows = body.history ?? [];
      if (!rows.length) break;
      for (const row of rows) pushTrade(out, trade(venue, symbol, marketType, `krf-${row.uid}`, Date.parse(row.time), Number(row.price), Number(row.size), sideOf(row.side)), from, to);
      const oldest = rows.reduce((min, row) => Math.min(min, Date.parse(row.time)), Infinity);
      if (!(oldest < to) || oldest <= from) break;
      lastTime = new Date(oldest).toISOString();
    }
    return out;
  }
  let since = String(from * 1e6);
  for (let page = 0; page < pages && out.length < MAX_TRADES_PER_VENUE; page++) {
    const body = (await getJson(`https://api.kraken.com/0/public/Trades?pair=${encodeURIComponent(symbol.replace("/", ""))}&since=${since}`, signal)) as { result?: Record<string, unknown> };
    const key = Object.keys(body.result ?? {}).find((k) => k !== "last");
    const rows = (key ? body.result?.[key] : []) as Array<[string, string, number, string, string, string, number]>;
    if (!Array.isArray(rows) || !rows.length) break;
    for (const row of rows) pushTrade(out, trade(venue, symbol, marketType, `krs-${row[6]}`, Math.round(row[2] * 1000), Number(row[0]), Number(row[1]), sideOf(row[3])), from, to);
    const next = String(body.result?.last ?? "");
    if (!next || next === since) break;
    since = next;
    const newest = Math.max(...rows.map((r) => r[2] * 1000));
    if (newest >= to) break;
  }
  return out;
}

async function fetchHtxTrades(venue: Venue, symbol: string, marketType: MarketType, from: number, to: number, signal: AbortSignal, contractSize: number): Promise<NormalizedTrade[]> {
  const futures = venue === "htx-futures";
  const url = futures
    ? `/api/htx?op=trades&market=futures&contract=${encodeURIComponent(symbol)}`
    : `/api/htx?op=trades&market=spot&symbol=${encodeURIComponent(symbol)}`;
  const body = (await getJson(url, signal)) as { data?: Array<{ id: number; ts: number; data?: Array<Record<string, unknown>> }> };
  const out: NormalizedTrade[] = [];
  for (const batch of body.data ?? []) {
    (batch.data ?? []).forEach((row, i) => {
      const ts = Number(row.ts ?? batch.ts);
      if (futures) {
        const qty = Number(row.quantity ?? Number(row.amount) * contractSize);
        pushTrade(out, trade(venue, symbol, marketType, `hxf-${batch.id}-${i}`, ts, Number(row.price), qty, sideOf(row.direction)), from, to);
      } else {
        pushTrade(out, trade(venue, symbol, marketType, `hxs-${row["trade-id"] ?? row.tradeId}`, ts, Number(row.price), Number(row.amount), sideOf(row.direction)), from, to);
      }
    });
  }
  return out;
}

async function fetchHyperliquidTrades(venue: Venue, symbol: string, marketType: MarketType, from: number, to: number, signal: AbortSignal): Promise<NormalizedTrade[]> {
  const rows = (await getJson("https://api.hyperliquid.xyz/info", signal, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "recentTrades", coin: symbol }),
  })) as Array<{ tid: number; time: number; px: string; sz: string; side: string }>;
  const out: NormalizedTrade[] = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    pushTrade(out, trade(venue, symbol, marketType, `hl-${row.tid}`, row.time, Number(row.px), Number(row.sz), row.side === "B" ? "buy" : "sell"), from, to);
  }
  return out;
}

async function fetchCoinbaseTrades(venue: Venue, symbol: string, marketType: MarketType, from: number, to: number, signal: AbortSignal, beforeId: string | undefined, pages: number): Promise<NormalizedTrade[]> {
  const out: NormalizedTrade[] = [];
  let after = rawId(beforeId, "cb");
  for (let page = 0; page < pages && out.length < MAX_TRADES_PER_VENUE; page++) {
    const url = `https://api.exchange.coinbase.com/products/${encodeURIComponent(symbol)}/trades?limit=1000${after ? `&after=${encodeURIComponent(after)}` : ""}`;
    let rows: Array<{ trade_id: number; price: string; size: string; side: string; time: string }>;
    try {
      rows = (await getJson(url, signal)) as Array<{ trade_id: number; price: string; size: string; side: string; time: string }>;
    } catch (err) {
      if (aborted(signal, err)) break;
      throw err;
    }
    if (!Array.isArray(rows) || !rows.length) break;
    for (const row of rows) pushTrade(out, trade(venue, symbol, marketType, `cb-${row.trade_id}`, Date.parse(row.time), Number(row.price), Number(row.size), sideOf(row.side)), from, to);
    const oldest = rows[rows.length - 1];
    if (!oldest || Date.parse(oldest.time) < from) break;
    after = String(oldest.trade_id);
  }
  return out;
}

async function fetchDeribitTrades(venue: Venue, symbol: string, marketType: MarketType, from: number, to: number, signal: AbortSignal, pages: number): Promise<NormalizedTrade[]> {
  const out: NormalizedTrade[] = [];
  let end = to;
  for (let page = 0; page < pages && out.length < MAX_TRADES_PER_VENUE && end > from; page++) {
    let body: { result?: { trades?: Array<{ trade_id: string; timestamp: number; price: number; amount: number; direction: string }> } };
    try {
      body = (await getJson(`https://www.deribit.com/api/v2/public/get_last_trades_by_instrument_and_time?instrument_name=${encodeURIComponent(symbol)}&start_timestamp=${from}&end_timestamp=${end}&count=1000&sorting=desc`, signal)) as { result?: { trades?: Array<{ trade_id: string; timestamp: number; price: number; amount: number; direction: string }> } };
    } catch (err) {
      if (aborted(signal, err)) break;
      throw err;
    }
    const rows = body.result?.trades ?? [];
    if (!rows.length) break;
    for (const row of rows) {
      const quantity = row.amount / row.price;
      pushTrade(out, trade(venue, symbol, marketType, `db-${row.trade_id}`, row.timestamp, row.price, quantity, sideOf(row.direction)), from, to);
    }
    const oldest = Math.min(...rows.map((r) => r.timestamp));
    if (!(oldest < end) || oldest <= from || rows.length < 1000) break;
    end = oldest - 1;
  }
  return out;
}

async function contractMultiplier(venue: Venue, symbol: string, signal: AbortSignal): Promise<number> {
  if (venue === "okx-futures") return okxContractValue(symbol, signal);
  if (venue === "gate-futures") return gateMultiplier(symbol, signal);
  if (venue === "kucoin-futures") return kucoinMultiplier(symbol, signal);
  if (venue === "htx-futures") return htxContractSize(symbol, signal);
  return 1;
}

async function fetchVenueTrades(
  venue: Venue,
  symbol: string,
  marketType: MarketType,
  from: number,
  to: number,
  signal: AbortSignal,
  multiplier: number,
  query: HistoryQuery
): Promise<NormalizedTrade[]> {
  const pages = query.pages ?? HISTORY_PAGES;
  try {
    switch (venue) {
      case "binance-futures":
      case "binance-spot": return await fetchBinanceTrades(venue, symbol, marketType, from, to, signal, pages);
      case "bybit-futures":
      case "bybit-spot": return await fetchBybitTrades(venue, symbol, marketType, from, to, signal);
      case "okx-futures":
      case "okx-spot": return await fetchOkxTrades(venue, symbol, marketType, from, to, signal, multiplier, query.beforeId, pages);
      case "bitget-futures":
      case "bitget-spot": return await fetchBitgetTrades(venue, symbol, marketType, from, to, signal, pages);
      case "gate-futures":
      case "gate-spot": return await fetchGateTrades(venue, symbol, marketType, from, to, signal, multiplier, pages);
      case "kucoin-futures":
      case "kucoin-spot": return await fetchKucoinTrades(venue, symbol, marketType, from, to, signal, multiplier);
      case "kraken-futures":
      case "kraken-spot": return await fetchKrakenTrades(venue, symbol, marketType, from, to, signal, pages);
      case "htx-futures":
      case "htx-spot": return await fetchHtxTrades(venue, symbol, marketType, from, to, signal, multiplier);
      case "hyperliquid": return await fetchHyperliquidTrades(venue, symbol, marketType, from, to, signal);
      case "coinbase-spot": return await fetchCoinbaseTrades(venue, symbol, marketType, from, to, signal, query.beforeId, pages);
      case "deribit": return await fetchDeribitTrades(venue, symbol, marketType, from, to, signal, pages);
      default: return [];
    }
  } catch (err) {
    if (aborted(signal, err)) return [];
    throw err;
  }
}

const BYBIT_KLINE_INTERVAL: Record<Timeframe, string> = {
  "1m": "1",
  "5m": "5",
  "15m": "15",
  "30m": "30",
  "1h": "60",
  "4h": "240",
  "1d": "D",
  "1w": "W",
};

function klineVenue(venue: Venue | undefined, marketType: MarketType): Venue {
  if (venue === "bybit-futures" || venue === "bybit-spot") return venue;
  if (venue === "binance-futures" || venue === "binance-spot") return venue;
  return marketType === "spot" ? "binance-spot" : "binance-futures";
}

async function fetchBybitKlines(
  venue: Venue,
  symbol: string,
  timeframe: Timeframe,
  endTime: number,
  limit: number,
  signal: AbortSignal
): Promise<OhlcBar[]> {
  const category = venue === "bybit-spot" ? "spot" : "linear";
  const native = historyNativeSymbol(venue, symbol);
  const page = Math.min(1000, Math.max(1, Math.ceil(limit)));
  const body = (await getJson(
    `https://api.bybit.com/v5/market/kline?category=${category}&symbol=${encodeURIComponent(native)}&interval=${BYBIT_KLINE_INTERVAL[timeframe]}&end=${Math.floor(endTime)}&limit=${page}`,
    signal
  )) as { result?: { list?: unknown[][] } };
  const rows = Array.isArray(body.result?.list) ? body.result.list : [];
  return rows
    .map((row) => ({
      openTime: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
      tradeCount: 0,
      takerBuyVolume: Number.NaN,
    }))
    .filter((bar) => Number.isFinite(bar.openTime) && bar.high > 0 && bar.low > 0 && bar.open > 0 && bar.close > 0)
    .sort((a, b) => a.openTime - b.openTime);
}

const klineInflight = new Map<string, Promise<OhlcBar[]>>();
const klineCache = new Map<string, { at: number; bars: OhlcBar[] }>();
const KLINE_CACHE_TTL_MS = 5_000;

/**
 * Public klines for candle OHLC. Deduplicates concurrent requests and shares a
 * short cache for the same symbol/interval/venue so split panes use one API call.
 */
export async function fetchOhlcKlines(
  symbol: string,
  marketType: MarketType,
  timeframe: Timeframe,
  endTime: number,
  limit: number,
  signal: AbortSignal,
  venue?: Venue,
  force = false
): Promise<OhlcBar[]> {
  if (marketType === "forex" || !(limit > 0)) return [];
  const source = klineVenue(venue, marketType);
  const end = endTime > 0 ? Math.floor(endTime) : Date.now();
  const page = source === "bybit-futures" || source === "bybit-spot"
    ? Math.min(1000, Math.max(1, Math.ceil(limit)))
    : Math.min(source === "binance-futures" || marketType === "perpetual" ? 1500 : 1000, Math.max(1, Math.ceil(limit)));
  // Bucket endTime to 5s so simultaneous callers for the same symbol & interval share one request.
  const cacheKey = `${source}|${symbol.toUpperCase()}|${marketType}|${timeframe}|${page}|${Math.floor(end / KLINE_CACHE_TTL_MS)}`;
  if (!force) {
    const cached = klineCache.get(cacheKey);
    if (cached && Date.now() - cached.at < KLINE_CACHE_TTL_MS) return cached.bars;
    const inflight = klineInflight.get(cacheKey);
    if (inflight) return inflight;
  }

  const run = (async (): Promise<OhlcBar[]> => {
    if (source === "bybit-futures" || source === "bybit-spot") {
      return fetchBybitKlines(source, symbol, timeframe, end, limit, signal);
    }
    const futures = source === "binance-futures" || marketType === "perpetual";
    const native = historyNativeSymbol(futures ? "binance-futures" : "binance-spot", symbol);
    const base = futures ? "https://fapi.binance.com/fapi/v1/klines" : "https://api.binance.com/api/v3/klines";
    const rows = (await getJson(
      `${base}?symbol=${encodeURIComponent(native)}&interval=${encodeURIComponent(timeframe)}&endTime=${end}&limit=${page}`,
      signal
    )) as unknown[][];
    return Array.isArray(rows) ? parseOhlcKlines(rows) : [];
  })();

  if (!force) {
    klineInflight.set(cacheKey, run);
  }
  try {
    const bars = await run;
    if (bars.length > 0) {
      klineCache.set(cacheKey, { at: Date.now(), bars });
      if (klineCache.size > 40) {
        const oldest = klineCache.keys().next().value;
        if (oldest) klineCache.delete(oldest);
      }
    }
    return bars;
  } finally {
    if (!force) klineInflight.delete(cacheKey);
  }
}

/** True when a venue can walk further back than its latest public page. */
export function venuePagesOlderHistory(venue: Venue): boolean {
  return venue !== "bybit-futures" && venue !== "bybit-spot"
    && venue !== "kucoin-futures" && venue !== "kucoin-spot"
    && venue !== "htx-futures" && venue !== "htx-spot"
    && venue !== "hyperliquid" && venue !== "finnhub-forex";
}

/**
 * Venue used to page older footprint prints. Venues that only expose a recent
 * trade page fall back to Binance public prints for the same symbol.
 */
export function footprintHistoryVenue(venue: Venue, marketType: MarketType): Venue {
  if (venuePagesOlderHistory(venue) || marketType === "forex") return venue;
  return marketType === "spot" ? "binance-spot" : "binance-futures";
}

/** Public tape used when the Binance history fallback is rate-limited. */
export function footprintHistoryFallbackVenue(marketType: MarketType): Venue {
  return marketType === "spot" ? "bitget-spot" : "bitget-futures";
}

export async function fetchVenuePrints(
  venue: Venue,
  appSymbol: string,
  marketType: MarketType,
  from: number,
  to: number,
  signal: AbortSignal,
  query: HistoryQuery = {}
): Promise<NormalizedTrade[]> {
  if (venue === "finnhub-forex") return [];
  const symbol = historyNativeSymbol(venue, appSymbol);
  const multiplier = await contractMultiplier(venue, symbol, signal);
  const trades = await fetchVenueTrades(venue, symbol, marketType, from, to, signal, multiplier, query);
  trades.sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));
  return trades;
}

export function mergePrints(parts: NormalizedTrade[][]): NormalizedTrade[] {
  return parts.flat().sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));
}

export function historyTickSize(trades: NormalizedTrade[], marketType: MarketType, fallback: number): number {
  const price = trades[trades.length - 1]?.price ?? 0;
  return price > 0 ? resolveTickSize(price, marketType) : fallback;
}
