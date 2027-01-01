"use client";

import { useMemo, useState, type CSSProperties, type Ref } from "react";
import { displaySymbol } from "@/lib/config/stocks";
import { priceDecimals } from "@/lib/format";
import { getTickDecimals } from "@/lib/engine/orderFlowEngine";
import {
  getContractSize,
  getPipSize,
  computeOrderPnl,
  formatOrderUsd,
  isOpenPositionStatus,
  isPendingStatus,
} from "@/lib/engine/chartOrders";
import { closeLiveOrder } from "@/lib/exchange/liveOrders";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";
import { getActivePaneId, selectPaneCandleStyle, useUIStore } from "@/lib/store/uiStore";
import { useSessionStore } from "@/lib/session/SessionContext";
import { Icon } from "@/components/ui/Icons";
import { Button } from "@/components/ui/Primitives";
import { OrderListItem } from "./OrderListItem";
import "./OrdersPanel.css";

export default function OrdersPanel({
  maximized,
  collapsed = false,
  onToggleCollapse,
  onToggleMaximize,
  onCloseWindow,
  panelRef,
}: {
  maximized: boolean;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onToggleMaximize: () => void;
  onCloseWindow?: () => void;
  panelRef?: Ref<HTMLElement>;
}) {
  const symbol = useSessionStore((s) => s.symbol);
  const marketType = useSessionStore((s) => s.marketType);
  const ticker = useSessionStore((s) => s.ticker);
  const orderBook = useSessionStore((s) => s.orderBook);
  const aggregatedBook = useSessionStore((s) => s.aggregatedBook);
  const currentCandle = useSessionStore((s) => s.currentCandle);
  const tickSize = useSessionStore((s) => s.tickSize);
  const allOrders = useChartOrderStore((s) => s.orders);
  const pillDisplay = useChartOrderStore((s) => s.pillDisplay);
  const selectedOrderId = useChartOrderStore((s) => s.selectedOrderId);
  const selectOrder = useChartOrderStore((s) => s.selectOrder);
  const removeOrder = useChartOrderStore((s) => s.removeOrder);
  const closeOrder = useChartOrderStore((s) => s.closeOrder);
  const closeAllPositions = useChartOrderStore((s) => s.closeAllPositions);
  const activePaneId = useUIStore((s) => getActivePaneId(s));
  const candleStyle = useUIStore((s) => selectPaneCandleStyle(s, activePaneId));
  const [error, setError] = useState<string | null>(null);

  const bids = aggregatedBook?.bids.length ? aggregatedBook.bids : orderBook?.bids ?? [];
  const asks = aggregatedBook?.asks.length ? aggregatedBook.asks : orderBook?.asks ?? [];
  const bestBid = bids[0]?.price ?? 0;
  const bestAsk = asks[0]?.price ?? 0;
  const lastPrice = ticker?.price ?? currentCandle?.close ?? 0;
  const refPrice = lastPrice > 0 ? lastPrice : bestAsk > 0 ? bestAsk : bestBid;
  const bidPrice = bestBid > 0 ? bestBid : refPrice;
  const askPrice = bestAsk > 0 ? bestAsk : refPrice;
  const pipSize = getPipSize(symbol, marketType, tickSize);
  const contractSize = getContractSize(symbol, marketType);
  const decimals = Math.max(priceDecimals(tickSize, refPrice), getTickDecimals(pipSize));
  const orders = useMemo(() => allOrders.filter((order) => order.symbol === symbol), [allOrders, symbol]);
  const totalPnl = useMemo(() => {
    let sum = 0;
    let counted = false;
    for (const order of orders) {
      if (!isOpenPositionStatus(order.status)) continue;
      const exitQuote = order.side === "buy" ? bidPrice : askPrice;
      if (!(exitQuote > 0)) continue;
      sum += computeOrderPnl(order.side, order.entryPrice, exitQuote, order.qty, contractSize);
      counted = true;
    }
    return counted ? sum : null;
  }, [orders, bidPrice, askPrice, contractSize]);
  const panelColorVars = {
    "--ord-buy": candleStyle.upColor ?? "var(--buy)",
    "--ord-sell": candleStyle.downColor ?? "var(--sell)",
    "--ord-sl": "var(--warn)",
  } as CSSProperties;

  const closeOne = async (order: (typeof orders)[number]) => {
    const exitQuote = order.side === "buy" ? bidPrice : askPrice;
    try {
      await closeLiveOrder(order);
      if (isOpenPositionStatus(order.status)) {
        closeOrder(order.id, exitQuote, "manual", contractSize);
      } else {
        removeOrder(order.id);
      }
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not close the exchange order");
    }
  };

  const clearAll = async () => {
    try {
      for (const order of orders) await closeLiveOrder(order);
      closeAllPositions(symbol, bidPrice, askPrice, lastPrice, contractSize);
      for (const order of useChartOrderStore.getState().orders) {
        if (order.symbol === symbol && isPendingStatus(order.status)) removeOrder(order.id);
      }
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not close the exchange order");
    }
  };

  return (
    <section
      ref={panelRef}
      className={`panel orders-panel ${maximized ? "is-column-maximized" : ""} ${collapsed ? "is-collapsed" : ""}`}
      style={panelColorVars}
      aria-label="Orders"
      onPointerDown={(event) => event.stopPropagation()}
      onPointerMove={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <header className="panel-header orders-panel-header">
        <div
          className="panel-heading orders-panel-heading"
          onClick={() => {
            if (!maximized) onToggleCollapse?.();
          }}
        >
          <span className="panel-icon">
            <Icon.Tape />
          </span>
          <div className="panel-titles">
            <h2 className="panel-title">
              Orders
              <span className="panel-value">{orders.length}</span>
            </h2>
            <span className="panel-subtitle">{displaySymbol(symbol)}</span>
          </div>
          {totalPnl !== null && (
            <strong className={`orders-panel-pnl ${totalPnl >= 0 ? "is-buy" : "is-sell"}`}>
              {formatOrderUsd(totalPnl, true)}
            </strong>
          )}
        </div>
        <div className="panel-actions">
          {orders.length > 0 && !collapsed && (
            <button
              type="button"
              className="orders-panel-clear"
              onClick={(event) => {
                event.stopPropagation();
                void clearAll();
              }}
              title="Close open trades and cancel pending orders"
            >
              Close all
            </button>
          )}
          {!maximized && onToggleCollapse && (
            <Button
              className="chip panel-maximize"
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expand Orders" : "Collapse Orders"}
              title={collapsed ? "Expand Orders" : "Collapse Orders"}
              onClick={(event) => {
                event.stopPropagation();
                onToggleCollapse();
              }}
            >
              {collapsed ? <Icon.Chevron /> : <Icon.ChevronUp />}
            </Button>
          )}
          <Button
            className={`chip panel-maximize ${maximized ? "is-active" : ""}`}
            aria-pressed={maximized}
            aria-label={maximized ? "Restore Orders" : "Maximize Orders"}
            title={maximized ? "Restore panel (Esc)" : "Maximize panel"}
            onClick={onToggleMaximize}
          >
            {maximized ? <Icon.Minimize /> : <Icon.Maximize />}
          </Button>
          {maximized && onCloseWindow && (
            <Button className="chip panel-maximize" onClick={onCloseWindow} aria-label="Close order panel" title="Hide order panel">
              <Icon.Close />
            </Button>
          )}
        </div>
      </header>
      {error && !collapsed && <p className="orders-panel-error">{error}</p>}
      {!collapsed && (
        <div className="panel-body orders-panel-body">
          {orders.length === 0 ? (
            <p className="orders-panel-empty">No open or pending orders for this symbol.</p>
          ) : (
            orders.map((order) => (
              <OrderListItem
                key={order.id}
                order={order}
                selected={selectedOrderId === order.id}
                decimals={decimals}
                contractSize={contractSize}
                pipSize={pipSize}
                bidPrice={bidPrice}
                askPrice={askPrice}
                pillDisplay={pillDisplay}
                onSelect={() => selectOrder(order.id)}
                onClose={() => void closeOne(order)}
              />
            ))
          )}
        </div>
      )}
    </section>
  );
}
