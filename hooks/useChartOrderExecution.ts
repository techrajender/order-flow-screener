"use client";

import { useEffect, useRef } from "react";
import { getContractSize } from "@/lib/engine/chartOrders";
import { useSessionStore } from "@/lib/session/SessionContext";
import { useAlertStore } from "@/lib/store/alertStore";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";
import { notify, playChime } from "@/lib/alerts/delivery";
import { formatPriceValue, priceDecimals } from "@/lib/format";
import { displaySymbol } from "@/lib/config/stocks";

/** Fill pending orders, close trades at TP/SL, and fire price alerts. */
export function useChartOrderExecution() {
  const symbol = useSessionStore((s) => s.symbol);
  const marketType = useSessionStore((s) => s.marketType);
  const ticker = useSessionStore((s) => s.ticker);
  const orderBook = useSessionStore((s) => s.orderBook);
  const aggregatedBook = useSessionStore((s) => s.aggregatedBook);
  const currentCandle = useSessionStore((s) => s.currentCandle);
  const tickSize = useSessionStore((s) => s.tickSize);
  const replay = useSessionStore((s) => s.replay !== null);
  const syncMarketOrders = useChartOrderStore((s) => s.syncMarketOrders);
  const syncPriceAlerts = useChartOrderStore((s) => s.syncPriceAlerts);
  const orderCount = useChartOrderStore((s) => s.orders.length);
  const alertCount = useChartOrderStore((s) => s.priceAlerts.length);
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
    if (orderCount > 0) {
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
      const before = new Map(
        useChartOrderStore.getState().priceAlerts.map((alert) => [alert.id, alert.triggeredAt])
      );
      syncPriceAlerts(symbol, last, previousLast.current);
      const fired = useChartOrderStore
        .getState()
        .priceAlerts.filter((alert) => alert.triggeredAt && !before.get(alert.id));
      if (fired.length) {
        const decimals = priceDecimals(tickSize, last);
        const events = fired.map((alert) => {
          const side = alert.direction ?? (last >= alert.price ? "above" : "below");
          const price = formatPriceValue(alert.price, decimals);
          return {
            id: `price-${alert.id}-${alert.triggeredAt}`,
            rule: "priceLevel" as const,
            time: alert.triggeredAt ?? Date.now(),
            title: `Price crossed ${side} ${price}`,
            headline: `${side === "above" ? "Above" : "Below"} ${price}`,
            figure: formatPriceValue(last, decimals),
            body: alert.note?.trim() || `${displaySymbol(alert.symbol)} ${price}`,
            tone: (side === "above" ? "buy" : "sell") as "buy" | "sell",
            symbol: alert.symbol,
            replay,
          };
        });
        useAlertStore.getState().push(events);
        const settings = useAlertStore.getState().settings;
        if (settings.sound) playChime(events[events.length - 1].tone);
        if (settings.notifications && !replay) {
          for (const event of events) {
            notify(`${displaySymbol(event.symbol)} · ${event.title}`, event.body, event.rule, settings.sound);
          }
        }
      }
    }
    if (last > 0) previousLast.current = last;
  }, [
    symbol,
    marketType,
    ticker?.price,
    orderBook,
    aggregatedBook,
    currentCandle,
    tickSize,
    replay,
    orderCount,
    alertCount,
    syncMarketOrders,
    syncPriceAlerts,
  ]);
}
