import type { OrderSide } from "@/lib/engine/chartOrders";
import type { ExchangeAccount } from "@/lib/exchange/types";

export interface AdapterPlaceInput {
  symbol: string;
  side: OrderSide;
  kind: "market" | "pending";
  orderTypeLabel: string;
  qty: number;
  entryPrice: number;
  tpPrice: number | null;
  slPrice: number | null;
  pipSize: number;
}

export interface AdapterModifyInput {
  remoteOrderId: string;
  side: OrderSide;
  kind: "market" | "pending";
  entryPrice: number;
  tpPrice: number | null;
  slPrice: number | null;
}

export interface AdapterTicket {
  remoteOrderId: string;
  state: "pending" | "open" | "closed";
  symbol: string | null;
  side: "buy" | "sell" | null;
  qty: number | null;
  entryPrice: number | null;
  closePrice: number | null;
}

export interface ExchangeAdapter {
  provider: string;
  connect(account: ExchangeAccount): Promise<ExchangeAccount>;
  mapSymbol(symbol: string): string;
  place(account: ExchangeAccount, input: AdapterPlaceInput): Promise<{ remoteOrderId: string | null }>;
  modify(account: ExchangeAccount, input: AdapterModifyInput): Promise<void>;
  close(account: ExchangeAccount, remoteOrderId: string, pending: boolean): Promise<void>;
  listTickets?(account: ExchangeAccount): Promise<{ parsed: boolean; tickets: AdapterTicket[] }>;
  readTicket?(account: ExchangeAccount, remoteOrderId: string): Promise<AdapterTicket | null>;
}

const adapters = new Map<string, ExchangeAdapter>();

export function registerExchangeAdapter(adapter: ExchangeAdapter): void {
  adapters.set(adapter.provider, adapter);
}

export function getExchangeAdapter(provider: string): ExchangeAdapter {
  const adapter = adapters.get(provider);
  if (!adapter) {
    throw new Error(`No trading adapter is registered for ${provider}`);
  }
  return adapter;
}

export function listRegisteredAdapters(): string[] {
  return [...adapters.keys()];
}
