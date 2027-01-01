"use client";

import { useEffect } from "react";
import { isPendingStatus, type CloseReason } from "@/lib/engine/chartOrders";
import type { OrderStatusEvent } from "@/lib/exchange/orderEvents";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";

function applyStatusEvent(event: OrderStatusEvent) {
  const store = useChartOrderStore.getState();
  const order = store.orders.find((item) => item.id === event.localOrderId);
  if (!order) return;

  if (event.status === "filled" || event.status === "open") {
    store.setOrderLiveStatus(order.id, event.status, event.entryPrice);
    return;
  }

  if (event.status === "cancelled") {
    store.removeOrder(order.id);
    return;
  }

  if (event.status === "closed") {
    if (isPendingStatus(order.status)) {
      store.setOrderLiveStatus(order.id, "filled", event.entryPrice);
    }
    const closePrice = event.closePrice && event.closePrice > 0 ? event.closePrice : order.entryPrice;
    const reason: CloseReason = event.closeReason ?? "manual";
    store.closeOrder(order.id, closePrice, reason, order.contractSize ?? 1);
  }
}

/** Listen for live ticket status changes: pending, filled, open, closed, cancelled. */
export function useOrderEvents() {
  useEffect(() => {
    const source = new EventSource("/api/orders/events");
    const onStatus = (message: MessageEvent<string>) => {
      try {
        applyStatusEvent(JSON.parse(message.data) as OrderStatusEvent);
      } catch {
        // Ignore a malformed status event and keep the stream open.
      }
    };
    source.addEventListener("status", onStatus as EventListener);
    return () => {
      source.removeEventListener("status", onStatus as EventListener);
      source.close();
    };
  }, []);
}
