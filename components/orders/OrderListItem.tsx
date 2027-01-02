"use client";

import { formatPriceValue } from "@/lib/format";
import {
  computeOrderPnl,
  computeOrderRiskReward,
  formatOrderQty,
  formatOrderSource,
  formatOrderStatus,
  formatOrderUsd,
  isOpenPositionStatus,
  priceToPips,
  type ChartOrder,
  type PillDisplayMode,
} from "@/lib/engine/chartOrders";
import { Icon } from "@/components/ui/Icons";
import { OrderRunningTime } from "./OrderRunningTime";
import { orderOpenTime, shortOrderType } from "./orderListFormat";

export function OrderListItem({
  order,
  selected,
  decimals,
  contractSize,
  pipSize,
  bidPrice,
  askPrice,
  pillDisplay,
  onSelect,
  onClose,
}: {
  order: ChartOrder;
  selected: boolean;
  decimals: number;
  contractSize: number;
  pipSize: number;
  bidPrice: number;
  askPrice: number;
  pillDisplay: PillDisplayMode;
  onSelect: () => void;
  onClose: () => void;
}) {
  const rr = computeOrderRiskReward(order.side, order.entryPrice, order.tpPrice, order.slPrice, order.qty, contractSize);
  const exitQuote = order.side === "buy" ? bidPrice : askPrice;
  const livePnl =
    isOpenPositionStatus(order.status) && exitQuote > 0
      ? computeOrderPnl(order.side, order.entryPrice, exitQuote, order.qty, contractSize)
      : null;
  const livePips =
    isOpenPositionStatus(order.status) && exitQuote > 0
      ? (order.side === "buy" ? 1 : -1) * priceToPips(exitQuote, order.entryPrice, pipSize)
      : null;

  return (
    <div
      className={`order-list-item is-${order.side} ${selected ? "is-selected" : ""}`}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") onSelect();
      }}
    >
      <div className="order-list-main">
        <div className="order-list-id">
          <span className="order-list-side">{order.side === "buy" ? "BUY" : "SELL"}</span>
          <span className="order-list-title">
            {formatOrderQty(order.qty)} {shortOrderType(order.kind, order.orderTypeLabel)}
            {order.algo ? ` · ${formatOrderSource(order)}` : ""}
          </span>
          <span className={`order-list-status is-${order.status}`}>{formatOrderStatus(order.status)}</span>
        </div>
        <div className="order-list-pnl-block">
          {livePnl !== null ? (
            <strong className={`order-list-pnl ${livePnl >= 0 ? "is-buy" : "is-sell"}`}>
              {pillDisplay === "pips" && livePips !== null
                ? `${livePips > 0 ? "+" : livePips < 0 ? "−" : ""}${Math.abs(livePips)} pips`
                : formatOrderUsd(livePnl, true)}
            </strong>
          ) : (
            <strong className="order-list-pnl">{formatPriceValue(order.entryPrice, decimals)}</strong>
          )}
          <OrderRunningTime since={orderOpenTime(order)} pending={order.status === "pending"} />
        </div>
      </div>
      <div className="order-list-sub">
        <div className="order-list-facts">
          <span className="order-list-fact">
            <small>Entry</small>
            {formatPriceValue(order.entryPrice, decimals)}
          </span>
          <span className={`order-list-fact is-tp ${rr.tpPnl === null ? "is-empty" : ""}`}>
            <small>TP</small>
            {rr.tpPnl !== null ? formatOrderUsd(rr.tpPnl, true) : "—"}
          </span>
          <span className={`order-list-fact is-sl ${rr.slPnl === null ? "is-empty" : ""}`}>
            <small>SL</small>
            {rr.slPnl !== null ? formatOrderUsd(rr.slPnl, true) : "—"}
          </span>
        </div>
        <button
          type="button"
          className="order-icon-btn"
          aria-label={`Cancel ${order.orderTypeLabel}`}
          onClick={(event) => {
            event.stopPropagation();
            onClose();
          }}
        >
          <Icon.Close />
        </button>
      </div>
    </div>
  );
}
