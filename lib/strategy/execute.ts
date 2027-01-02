import { getContractSize, isOpenPositionStatus, type ChartOrder } from "@/lib/engine/chartOrders";
import { resolveTickSize } from "@/lib/engine/analytics";
import { algoOrderLabel, type SmcExecutionCommand } from "@/lib/engine/smcStrategy";
import { closeLiveOrder, placeLiveTicket } from "@/lib/exchange/liveOrders";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";
import { useExchangeAccountStore } from "@/lib/store/exchangeAccountStore";
import type { MarketType } from "@/lib/types/market";

export async function executeStrategyCommand(
  command: SmcExecutionCommand,
  market: {
    marketType: MarketType;
    bid: number;
    ask: number;
    lastPrice: number;
    tickSize?: number;
  }
): Promise<ChartOrder | null> {
  if (command.action === "hold") return null;
  const store = useChartOrderStore.getState();
  const tickSize = market.tickSize && market.tickSize > 0 ? market.tickSize : resolveTickSize(market.lastPrice, market.marketType);
  const contractSize = getContractSize(command.symbol, market.marketType);

  if (command.action === "close" && command.orderId) {
    const order = store.orders.find((item) => item.id === command.orderId);
    if (!order || !isOpenPositionStatus(order.status)) return null;
    const live = Boolean(useExchangeAccountStore.getState().activeAccount() || order.accountId || order.remoteOrderId);
    if (live) await closeLiveOrder(order);
    const closePrice = order.side === "buy" ? market.bid || market.lastPrice : market.ask || market.lastPrice;
    store.closeOrder(order.id, closePrice, "strategy", order.contractSize ?? contractSize);
    return order;
  }

  if (command.action === "open" && command.side && command.qty && command.sl && command.tp) {
    return placeLiveTicket({
      symbol: command.symbol,
      marketType: market.marketType,
      tickSize,
      bid: market.bid,
      ask: market.ask,
      lastPrice: market.lastPrice,
      contractSize,
      side: command.side,
      qty: command.qty,
      tpPrice: command.tp,
      slPrice: command.sl,
      strategyId: command.algoId ?? command.strategyId ?? null,
      catalogStrategyId: command.strategyId ?? null,
      strategyLabel: algoOrderLabel(command.algoName, command.strategyId),
    });
  }
  return null;
}
