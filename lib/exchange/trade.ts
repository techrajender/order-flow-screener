import {
  createExchangeAccount,
  getActiveExchangeAccount,
  getExchangeAccount,
  getExchangeOrderLink,
  unlinkExchangeOrder,
} from "@/lib/db/exchangeAccountsDb";
import { getExchangeAdapter } from "@/lib/exchange/adapter";
import { ExchangeRequestError } from "@/lib/exchange/errors";
import { ensureExchangeAdapters } from "@/lib/exchange/registerAdapters";
import { getSlippageUnitSize, slipPrice, slipQuote } from "@/lib/exchange/slippage";
import type { ExchangeAccount } from "@/lib/exchange/types";
import type { OrderSide } from "@/lib/engine/chartOrders";

export interface PlaceExchangeOrderInput {
  localOrderId?: string;
  symbol: string;
  side: OrderSide;
  kind: "market" | "pending";
  orderTypeLabel: string;
  qty: number;
  entryPrice: number;
  tpPrice: number | null;
  slPrice: number | null;
  bid: number;
  ask: number;
  lastPrice: number;
  pipSize: number;
}

export interface ModifyExchangeOrderInput {
  localOrderId: string;
  side: OrderSide;
  kind: "market" | "pending";
  entryPrice: number;
  tpPrice: number | null;
  slPrice: number | null;
  pipSize: number;
  slipEntry?: boolean;
}

function adapterFor(account: ExchangeAccount) {
  ensureExchangeAdapters();
  try {
    return getExchangeAdapter(account.provider);
  } catch (error) {
    throw new ExchangeRequestError(error instanceof Error ? error.message : "This account provider is not supported", 400);
  }
}

export async function connectExchangeAccount(account: ExchangeAccount): Promise<ExchangeAccount> {
  return adapterFor(account).connect(account);
}

export async function placeExchangeOrder(input: PlaceExchangeOrderInput) {
  const account = await getActiveExchangeAccount();
  if (!account) return { routed: false as const };

  const unitSize = getSlippageUnitSize(account.slippageUnit, input.pipSize);
  const slipped = slipQuote(input.side, input.bid, input.ask, input.lastPrice, account.slippagePips, unitSize);
  const entryPrice = slipPrice(input.entryPrice, input.side, account.slippagePips, unitSize) ?? input.entryPrice;
  const tpPrice = input.tpPrice;
  const slPrice = input.slPrice;
  const adapter = adapterFor(account);
  const placed = await adapter.place(account, {
    symbol: input.symbol,
    side: input.side,
    kind: input.kind,
    orderTypeLabel: input.orderTypeLabel,
    qty: input.qty,
    entryPrice,
    tpPrice,
    slPrice,
  });

  return {
    routed: true as const,
    accountId: account.id,
    remoteOrderId: placed.remoteOrderId,
    entryPrice,
    tpPrice,
    slPrice,
    bid: slipped.bid,
    ask: slipped.ask,
    lastPrice: slipped.lastPrice,
  };
}

export async function modifyExchangeOrder(input: ModifyExchangeOrderInput) {
  const account = await getActiveExchangeAccount();
  if (!account) return { routed: false as const };
  const link = await getExchangeOrderLink(input.localOrderId);
  if (!link) return { routed: false as const };

  const liveAccount = (await getExchangeAccount(link.accountId)) ?? account;
  const entryPrice =
    input.kind === "pending" && input.slipEntry
      ? slipPrice(
          input.entryPrice,
          input.side,
          liveAccount.slippagePips,
          getSlippageUnitSize(liveAccount.slippageUnit, input.pipSize)
        ) ?? input.entryPrice
      : input.entryPrice;
  const tpPrice = input.tpPrice;
  const slPrice = input.slPrice;

  await adapterFor(liveAccount).modify(liveAccount, {
    remoteOrderId: link.remoteOrderId,
    side: input.side,
    kind: input.kind,
    entryPrice,
    tpPrice,
    slPrice,
  });

  return { routed: true as const, entryPrice, tpPrice, slPrice };
}

export async function closeExchangeOrder(localOrderId: string, pending: boolean) {
  const account = await getActiveExchangeAccount();
  if (!account) return { routed: false as const };
  const link = await getExchangeOrderLink(localOrderId);
  if (!link) return { routed: false as const };
  const liveAccount = (await getExchangeAccount(link.accountId)) ?? account;
  await adapterFor(liveAccount).close(liveAccount, link.remoteOrderId, pending);
  await unlinkExchangeOrder(localOrderId);
  return { routed: true as const };
}

export { createExchangeAccount };
