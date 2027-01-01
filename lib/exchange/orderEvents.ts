import type { AdapterTicket } from "@/lib/exchange/adapter";
import {
  isOpenPositionStatus,
  isPendingStatus,
  type CloseReason,
  type LiveOrderStatus,
  type OrderStatus,
} from "@/lib/engine/chartOrders";

export interface OrderStatusEvent {
  localOrderId: string;
  status: OrderStatus;
  entryPrice?: number | null;
  closePrice?: number | null;
  closeReason?: CloseReason;
}

export interface LocalLiveOrder {
  id: string;
  status: LiveOrderStatus;
  accountId?: string | null;
  remoteOrderId?: string | null;
  entryPrice: number;
  tpPrice: number | null;
  slPrice: number | null;
}

function nearPrice(left: number, right: number): boolean {
  const scale = Math.max(Math.abs(left), Math.abs(right), 1);
  return Math.abs(left - right) <= scale * 0.0002;
}

export function closeReasonFromPrices(
  order: Pick<LocalLiveOrder, "tpPrice" | "slPrice">,
  closePrice: number | null | undefined
): CloseReason {
  if (!(closePrice && closePrice > 0)) return "manual";
  if (order.slPrice && nearPrice(closePrice, order.slPrice)) return "sl";
  if (order.tpPrice && nearPrice(closePrice, order.tpPrice)) return "tp";
  return "manual";
}

/** Map one exchange ticket onto the next local status event, if the status changed. */
export function statusEventFromTicket(order: LocalLiveOrder, ticket: AdapterTicket | null): OrderStatusEvent | null {
  if (!order.accountId || !order.remoteOrderId || !ticket) return null;

  if (ticket.state === "pending") {
    if (isPendingStatus(order.status)) return null;
    return { localOrderId: order.id, status: "pending" };
  }

  if (ticket.state === "open") {
    if (isPendingStatus(order.status)) {
      return {
        localOrderId: order.id,
        status: "filled",
        entryPrice: ticket.entryPrice,
      };
    }
    if (order.status === "filled") {
      return { localOrderId: order.id, status: "open", entryPrice: ticket.entryPrice };
    }
    return null;
  }

  if (ticket.state === "closed") {
    if (isPendingStatus(order.status)) {
      return { localOrderId: order.id, status: "cancelled" };
    }
    if (isOpenPositionStatus(order.status)) {
      const closePrice = ticket.closePrice && ticket.closePrice > 0 ? ticket.closePrice : order.entryPrice;
      return {
        localOrderId: order.id,
        status: "closed",
        closePrice,
        closeReason: closeReasonFromPrices(order, closePrice),
      };
    }
  }

  return null;
}
