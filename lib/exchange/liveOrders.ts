import { getOrderTypeLabel, getPipSize, isPendingStatus, type ChartOrder, type OrderSide } from "@/lib/engine/chartOrders";
import type { MarketType } from "@/lib/types/market";
import { refreshExchangeAccounts, useExchangeAccountStore } from "@/lib/store/exchangeAccountStore";
import { getExchangeProvider } from "@/lib/exchange/providers";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    return body.error || "Exchange request failed";
  } catch {
    return "Exchange request failed";
  }
}

export async function placeLiveOrder(opts: {
  symbol: string;
  marketType: MarketType;
  tickSize: number;
  bid: number;
  ask: number;
  lastPrice: number;
  contractSize: number;
}): Promise<ChartOrder | null> {
  const store = useChartOrderStore.getState();
  const draft = store.drafts[opts.symbol];
  if (!useExchangeAccountStore.getState().loaded) {
    await refreshExchangeAccounts().catch(() => undefined);
  }
  const account = useExchangeAccountStore.getState().activeAccount();
  const pipSize = getPipSize(opts.symbol, opts.marketType, opts.tickSize);
  const side: OrderSide = draft?.side ?? "buy";

  if (!account) {
    return store.placeDraft(opts.symbol, opts.bid, opts.ask, opts.lastPrice, opts.tickSize, opts.contractSize);
  }
  if (!getExchangeProvider(account.provider)?.live) {
    throw new Error("The default exchange is saved, but live trading starts when its adapter is added");
  }

  const response = await fetch("/api/exchange/place", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      symbol: opts.symbol,
      side,
      kind: draft?.kind ?? "market",
      orderTypeLabel: getOrderTypeLabel(
        draft?.kind ?? "market",
        side,
        draft?.kind === "pending" ? draft.entryPrice : side === "buy" ? opts.ask : opts.bid,
        opts.lastPrice
      ),
      qty: draft?.qty ?? 0,
      entryPrice: draft?.kind === "pending" ? draft.entryPrice : side === "buy" ? opts.ask : opts.bid,
      tpPrice: draft?.tpslEnabled ? draft.tpPrice : null,
      slPrice: draft?.tpslEnabled ? draft.slPrice : null,
      bid: opts.bid,
      ask: opts.ask,
      lastPrice: opts.lastPrice,
      pipSize,
    }),
  });
  if (!response.ok) throw new Error(await readError(response));
  const result = (await response.json()) as {
    routed?: boolean;
    accountId?: string;
    remoteOrderId?: string | null;
    entryPrice?: number;
    tpPrice?: number | null;
    slPrice?: number | null;
    bid?: number;
    ask?: number;
    lastPrice?: number;
  };

  if (draft) {
    store.updateDraft(
      opts.symbol,
      {
        entryPrice: result.entryPrice ?? draft.entryPrice,
      },
      result.lastPrice ?? opts.lastPrice,
      opts.tickSize,
      opts.contractSize
    );
  }

  const order = useChartOrderStore.getState().placeDraft(
    opts.symbol,
    result.bid ?? opts.bid,
    result.ask ?? opts.ask,
    result.lastPrice ?? opts.lastPrice,
    opts.tickSize,
    opts.contractSize
  );
  if (order && result.accountId) {
    useChartOrderStore.getState().setOrderExchangeIds(order.id, result.accountId, result.remoteOrderId ?? null);
    if (result.remoteOrderId) {
      await fetch("/api/exchange/link", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          localOrderId: order.id,
          accountId: result.accountId,
          remoteOrderId: result.remoteOrderId,
        }),
      });
    }
    return useChartOrderStore.getState().orders.find((item) => item.id === order.id) ?? order;
  }
  return order;
}

export async function placeLiveTicket(opts: {
  symbol: string;
  marketType: MarketType;
  tickSize: number;
  bid: number;
  ask: number;
  lastPrice: number;
  contractSize: number;
  side: OrderSide;
  qty: number;
  tpPrice: number | null;
  slPrice: number | null;
  strategyId?: string | null;
  /** Built-in strategy behind this ticket, checked against the user's assignments by the server. */
  catalogStrategyId?: string | null;
  strategyLabel?: string | null;
}): Promise<ChartOrder | null> {
  if (!useExchangeAccountStore.getState().loaded) {
    await refreshExchangeAccounts().catch(() => undefined);
  }
  const account = useExchangeAccountStore.getState().activeAccount();
  const pipSize = getPipSize(opts.symbol, opts.marketType, opts.tickSize);
  const store = useChartOrderStore.getState();

  if (!account) {
    return store.placeStrategyOrder(
      {
        symbol: opts.symbol,
        side: opts.side,
        qty: opts.qty,
        tpPrice: opts.tpPrice,
        slPrice: opts.slPrice,
        strategyId: opts.strategyId,
        strategyLabel: opts.strategyLabel,
      },
      opts.bid,
      opts.ask,
      opts.lastPrice,
      opts.tickSize,
      opts.contractSize
    );
  }
  if (!getExchangeProvider(account.provider)?.live) {
    throw new Error("The default exchange is saved, but live trading starts when its adapter is added");
  }

  const entryPrice = opts.side === "buy" ? opts.ask : opts.bid;
  const response = await fetch("/api/exchange/place", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      symbol: opts.symbol,
      strategyId: opts.catalogStrategyId ?? undefined,
      side: opts.side,
      kind: "market",
      orderTypeLabel: getOrderTypeLabel("market", opts.side, entryPrice, opts.lastPrice),
      qty: opts.qty,
      entryPrice,
      tpPrice: opts.tpPrice,
      slPrice: opts.slPrice,
      bid: opts.bid,
      ask: opts.ask,
      lastPrice: opts.lastPrice,
      pipSize,
    }),
  });
  if (!response.ok) throw new Error(await readError(response));
  const result = (await response.json()) as {
    routed?: boolean;
    accountId?: string;
    remoteOrderId?: string | null;
    entryPrice?: number;
    tpPrice?: number | null;
    slPrice?: number | null;
    bid?: number;
    ask?: number;
    lastPrice?: number;
  };

  const order = useChartOrderStore.getState().placeStrategyOrder(
    {
      symbol: opts.symbol,
      side: opts.side,
      qty: opts.qty,
      tpPrice: result.tpPrice ?? opts.tpPrice,
      slPrice: result.slPrice ?? opts.slPrice,
      strategyId: opts.strategyId,
      strategyLabel: opts.strategyLabel,
    },
    result.bid ?? opts.bid,
    result.ask ?? opts.ask,
    result.lastPrice ?? opts.lastPrice,
    opts.tickSize,
    opts.contractSize
  );
  if (order && result.accountId) {
    useChartOrderStore.getState().setOrderExchangeIds(order.id, result.accountId, result.remoteOrderId ?? null);
    if (result.remoteOrderId) {
      await fetch("/api/exchange/link", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          localOrderId: order.id,
          accountId: result.accountId,
          remoteOrderId: result.remoteOrderId,
        }),
      });
    }
    return useChartOrderStore.getState().orders.find((item) => item.id === order.id) ?? order;
  }
  return order;
}

export async function modifyLiveOrder(
  order: ChartOrder,
  pipSize: number,
  tickSize: number,
  refPrice: number,
  opts?: { slipEntry?: boolean }
): Promise<void> {
  if (!useExchangeAccountStore.getState().loaded) {
    await refreshExchangeAccounts().catch(() => undefined);
  }
  const account = useExchangeAccountStore.getState().activeAccount();
  if (!account && !order.accountId && !order.remoteOrderId) return;
  const response = await fetch("/api/exchange/modify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      localOrderId: order.id,
      accountId: order.accountId ?? null,
      remoteOrderId: order.remoteOrderId ?? null,
      side: order.side,
      kind: isPendingStatus(order.status) ? "pending" : "market",
      entryPrice: order.entryPrice,
      tpPrice: order.tpPrice,
      slPrice: order.slPrice,
      pipSize,
      slipEntry: opts?.slipEntry === true,
    }),
  });
  if (!response.ok) throw new Error(await readError(response));
  const result = (await response.json()) as {
    routed?: boolean;
    entryPrice?: number;
    tpPrice?: number | null;
    slPrice?: number | null;
  };
  if (!result.routed) return;
  useChartOrderStore.getState().updatePlacedOrder(
    order.id,
    {
      entryPrice: result.entryPrice,
      tpPrice: result.tpPrice,
      slPrice: result.slPrice,
    },
    refPrice,
    tickSize,
    order.contractSize ?? 1
  );
}

export async function closeLiveOrder(order: ChartOrder): Promise<void> {
  if (!useExchangeAccountStore.getState().loaded) {
    await refreshExchangeAccounts().catch(() => undefined);
  }
  const account = useExchangeAccountStore.getState().activeAccount();
  if (!account && !order.accountId && !order.remoteOrderId) return;
  const response = await fetch("/api/exchange/close", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      localOrderId: order.id,
      pending: isPendingStatus(order.status),
      accountId: order.accountId ?? null,
      remoteOrderId: order.remoteOrderId ?? null,
    }),
  });
  if (!response.ok) throw new Error(await readError(response));
}

export async function commitPlacedHandle(opts: {
  symbol: string;
  orderId: string;
  kind: "entry" | "tp" | "sl";
  price: number;
  refPrice: number;
  tickSize: number;
  pipSize: number;
}): Promise<void> {
  const store = useChartOrderStore.getState();
  store.updateOrderHandle(opts.symbol, opts.orderId, false, opts.kind, opts.price, opts.refPrice, opts.tickSize);
  const order = useChartOrderStore.getState().orders.find((item) => item.id === opts.orderId);
  if (order) {
    await modifyLiveOrder(order, opts.pipSize, opts.tickSize, opts.refPrice, {
      slipEntry: opts.kind === "entry",
    });
  }
}
