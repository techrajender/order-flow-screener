"use client";

import { useEffect, useRef } from "react";
import { getContractSize } from "@/lib/engine/chartOrders";
import { useSessionStore } from "@/lib/session/SessionContext";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";
import { useExchangeAccountStore } from "@/lib/store/exchangeAccountStore";
import { getExchangeProvider } from "@/lib/exchange/providers";

/** Fill pending orders, close trades at TP/SL, and fire price alerts. */
export function useChartOrderExecution() {
  const symbol = useSessionStore((s) => s.symbol);
  const marketType = useSessionStore((s) => s.marketType);
  const ticker = useSessionStore((s) => s.ticker);
  const orderBook = useSessionStore((s) => s.orderBook);
  const aggregatedBook = useSessionStore((s) => s.aggregatedBook);
  const currentCandle = useSessionStore((s) => s.currentCandle);
  const syncMarketOrders = useChartOrderStore((s) => s.syncMarketOrders);
  const syncPriceAlerts = useChartOrderStore((s) => s.syncPriceAlerts);
  const orderCount = useChartOrderStore((s) => s.orders.length);
  const alertCount = useChartOrderStore((s) => s.priceAlerts.length);
  const defaultAccount = useExchangeAccountStore((s) => s.accounts.find((account) => account.active) ?? null);
  const liveDefault = Boolean(defaultAccount && getExchangeProvider(defaultAccount.provider)?.live);
  const previousLast = useRef(0);

  useEffect(() => {
    previousLast.current = 0;
  }, [symbol]);

  useEffect(() => {
    if (!symbol) return;
    const last = ticker?.price ?? currentCandle?.close ?? 0;
    const bids = aggregatedBook?.bids.length ? aggregatedBook.bids : orderBook?.bids ?? [];
    const asks = aggregatedBook?.asks.length ? aggregatedBook.asks : orderBook?.asks ?? [];
    const bid = bids[0]?.price ?? last;
    const ask = asks[0]?.price ?? last;
    if (!(last > 0) && !(bid > 0) && !(ask > 0)) return;
    if (orderCount > 0 && !liveDefault) {
      syncMarketOrders(
        symbol,
        bid,
        ask,
        last,
        getContractSize(symbol, marketType),
        currentCandle
          ? { high: currentCandle.high, low: currentCandle.low, openTime: currentCandle.openTime }
          : null
      );
    }
    if (alertCount > 0 && last > 0) {
      syncPriceAlerts(symbol, last, previousLast.current);
    }
    if (last > 0) previousLast.current = last;
  }, [
    symbol,
    marketType,
    ticker?.price,
    orderBook,
    aggregatedBook,
    currentCandle,
    orderCount,
    alertCount,
    liveDefault,
    syncMarketOrders,
    syncPriceAlerts,
  ]);
}
