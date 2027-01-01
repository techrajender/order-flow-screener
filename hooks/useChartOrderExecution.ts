"use client";

import { useEffect } from "react";
import { useSessionStore } from "@/lib/session/SessionContext";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";

/** Fill pending orders and close trades when live price reaches TP or SL. */
export function useChartOrderExecution() {
  const symbol = useSessionStore((s) => s.symbol);
  const ticker = useSessionStore((s) => s.ticker);
  const orderBook = useSessionStore((s) => s.orderBook);
  const aggregatedBook = useSessionStore((s) => s.aggregatedBook);
  const currentCandle = useSessionStore((s) => s.currentCandle);
  const syncMarketOrders = useChartOrderStore((s) => s.syncMarketOrders);
  const orderCount = useChartOrderStore((s) => s.orders.length);

  useEffect(() => {
    if (!symbol || orderCount === 0) return;
    const last = ticker?.price ?? currentCandle?.close ?? 0;
    const bids = aggregatedBook?.bids.length ? aggregatedBook.bids : orderBook?.bids ?? [];
    const asks = aggregatedBook?.asks.length ? aggregatedBook.asks : orderBook?.asks ?? [];
    const bid = bids[0]?.price ?? last;
    const ask = asks[0]?.price ?? last;
    if (!(last > 0) && !(bid > 0) && !(ask > 0)) return;
    syncMarketOrders(symbol, bid, ask, last);
  }, [symbol, ticker?.price, orderBook, aggregatedBook, currentCandle?.close, orderCount, syncMarketOrders]);
}
