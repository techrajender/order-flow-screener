import { getExchangeAccount } from "@/lib/db/exchangeAccountsDb";
import { readOrderLedger } from "@/lib/db/ordersDb";
import { getExchangeAdapter, type AdapterTicket } from "@/lib/exchange/adapter";
import { statusEventFromTicket, type OrderStatusEvent } from "@/lib/exchange/orderEvents";
import { ensureExchangeAdapters } from "@/lib/exchange/registerAdapters";
import type { ChartOrder } from "@/lib/engine/chartOrders";

function liveOrders(orders: ChartOrder[]): ChartOrder[] {
  return orders.filter((order) => Boolean(order.accountId && order.remoteOrderId));
}

/** Read Wave X One tickets and return status events the blotter should apply. */
export async function collectOrderStatusEvents(userId: string): Promise<OrderStatusEvent[]> {
  const ledger = await readOrderLedger(userId);
  const orders = liveOrders(ledger.orders);
  if (orders.length === 0) return [];

  ensureExchangeAdapters();
  const byAccount = new Map<string, ChartOrder[]>();
  for (const order of orders) {
    const accountId = order.accountId as string;
    const list = byAccount.get(accountId) ?? [];
    list.push(order);
    byAccount.set(accountId, list);
  }

  const events: OrderStatusEvent[] = [];
  for (const [accountId, accountOrders] of byAccount) {
    const account = await getExchangeAccount(userId, accountId);
    if (!account) continue;
    let adapter;
    try {
      adapter = getExchangeAdapter(account.provider);
    } catch {
      continue;
    }
    if (!adapter.listTickets) continue;

    let parsed = false;
    let tickets = new Map<string, AdapterTicket>();
    try {
      const listed = await adapter.listTickets(account);
      parsed = listed.parsed;
      tickets = new Map(listed.tickets.map((ticket) => [ticket.remoteOrderId, ticket]));
    } catch {
      parsed = false;
    }

    for (const order of accountOrders) {
      const remoteOrderId = order.remoteOrderId as string;
      let ticket = tickets.get(remoteOrderId) ?? null;
      if (!ticket && parsed && adapter.readTicket) {
        try {
          ticket = await adapter.readTicket(account, remoteOrderId);
        } catch {
          ticket = null;
        }
      }
      if (!parsed && !ticket) continue;
      const event = statusEventFromTicket(order, ticket);
      if (event) events.push(event);
    }
  }

  return events;
}
