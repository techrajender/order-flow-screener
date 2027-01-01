"use client";

import React, { useMemo, useState } from "react";
import { AssetLogo } from "@/components/AssetLogo";
import { Icon } from "@/components/ui/Icons";
import { displaySymbol } from "@/lib/config/stocks";
import {
  computeOrderMargin,
  computeOrderPnl,
  computePaperAccount,
  exitMarkPrice,
  formatBlotterMoney,
  formatBlotterPnl,
  formatBlotterVolume,
  formatMarginLevel,
  getContractSize,
  getOrderPriceStep,
  type ChartOrder,
  type ClosedChartOrder,
  type PriceAlert,
} from "@/lib/engine/chartOrders";
import { formatPriceValue, priceDecimals } from "@/lib/format";
import { useSessionStore } from "@/lib/session/SessionContext";
import type { MarketType } from "@/lib/types/market";
import { refreshOrderLedger } from "@/hooks/useChartOrderDb";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";
import "./PositionsPanel.css";

type BlotterTab = "positions" | "pending" | "history" | "alerts";

function contractSizeFor(symbol: string, marketType: MarketType) {
  return getContractSize(symbol, symbol.includes("/") ? "forex" : marketType);
}

function liveQuote(
  orderSymbol: string,
  sessionSymbol: string,
  bid: number,
  ask: number,
  last: number
): { bid: number; ask: number; last: number } | null {
  if (orderSymbol !== sessionSymbol) return null;
  if (!(bid > 0) && !(ask > 0) && !(last > 0)) return null;
  return { bid, ask, last };
}

export default function PositionsPanel() {
  const symbol = useSessionStore((s) => s.symbol);
  const marketType = useSessionStore((s) => s.marketType);
  const ticker = useSessionStore((s) => s.ticker);
  const orderBook = useSessionStore((s) => s.orderBook);
  const aggregatedBook = useSessionStore((s) => s.aggregatedBook);
  const currentCandle = useSessionStore((s) => s.currentCandle);
  const tickSize = useSessionStore((s) => s.tickSize);

  const orders = useChartOrderStore((s) => s.orders);
  const history = useChartOrderStore((s) => s.history);
  const priceAlerts = useChartOrderStore((s) => s.priceAlerts);
  const selectedOrderId = useChartOrderStore((s) => s.selectedOrderId);
  const panelOpen = useChartOrderStore((s) => s.panelOpen);
  const selectOrder = useChartOrderStore((s) => s.selectOrder);
  const setPanelOpen = useChartOrderStore((s) => s.setPanelOpen);
  const closeOrder = useChartOrderStore((s) => s.closeOrder);
  const closeAllPositions = useChartOrderStore((s) => s.closeAllPositions);
  const removeOrder = useChartOrderStore((s) => s.removeOrder);
  const clearHistory = useChartOrderStore((s) => s.clearHistory);
  const updatePlacedOrder = useChartOrderStore((s) => s.updatePlacedOrder);
  const addPriceAlert = useChartOrderStore((s) => s.addPriceAlert);
  const setPriceAlertEnabled = useChartOrderStore((s) => s.setPriceAlertEnabled);
  const removePriceAlert = useChartOrderStore((s) => s.removePriceAlert);

  const [tab, setTab] = useState<BlotterTab>("positions");
  const [collapsed, setCollapsed] = useState(false);
  const [height, setHeight] = useState(228);
  const [menuOpen, setMenuOpen] = useState(false);
  const [alertPrice, setAlertPrice] = useState("");
  const [alertNote, setAlertNote] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const refreshBlotter = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refreshOrderLedger();
    } finally {
      setRefreshing(false);
    }
  };

  const bids = aggregatedBook?.bids.length ? aggregatedBook.bids : orderBook?.bids ?? [];
  const asks = aggregatedBook?.asks.length ? aggregatedBook.asks : orderBook?.asks ?? [];
  const lastPrice = ticker?.price ?? currentCandle?.close ?? 0;
  const bestBid = bids[0]?.price ?? lastPrice;
  const bestAsk = asks[0]?.price ?? lastPrice;
  const decimals = priceDecimals(tickSize, lastPrice || bestBid || bestAsk);
  const priceStep = getOrderPriceStep(symbol, marketType, tickSize);

  const positions = useMemo(() => orders.filter((order) => order.status === "active"), [orders]);
  const pending = useMemo(() => orders.filter((order) => order.status === "pending"), [orders]);

  const marks = useMemo(() => {
    let unrealized = 0;
    let margin = 0;
    for (const order of positions) {
      const size = contractSizeFor(order.symbol, marketType);
      margin += computeOrderMargin(order.entryPrice, order.qty, order.leverage, size);
      const quote = liveQuote(order.symbol, symbol, bestBid, bestAsk, lastPrice);
      if (!quote) continue;
      const exit = exitMarkPrice(order.side, quote.bid, quote.ask, quote.last);
      if (exit > 0) unrealized += computeOrderPnl(order.side, order.entryPrice, exit, order.qty, size);
    }
    const realized = history.reduce((sum, trade) => sum + trade.pnl, 0);
    return computePaperAccount(realized, unrealized, margin);
  }, [positions, history, marketType, symbol, bestBid, bestAsk, lastPrice]);

  const openOrder = (order: ChartOrder) => {
    if (!panelOpen) setPanelOpen(true);
    selectOrder(order.id);
  };

  const closeLive = (order: ChartOrder) => {
    const quote = liveQuote(order.symbol, symbol, bestBid, bestAsk, lastPrice);
    if (!quote) return;
    const exit = exitMarkPrice(order.side, quote.bid, quote.ask, quote.last);
    closeOrder(order.id, exit, "manual", contractSizeFor(order.symbol, marketType));
  };

  const tabs: { id: BlotterTab; label: string; count?: number }[] = [
    { id: "positions", label: "Open Positions", count: positions.length },
    { id: "pending", label: "Pending Orders", count: pending.length || undefined },
    { id: "history", label: "History" },
    { id: "alerts", label: "Price Alerts", count: priceAlerts.filter((alert) => !alert.triggeredAt).length || undefined },
  ];

  return (
    <section
      className={`positions-blotter ${collapsed ? "is-collapsed" : ""}`}
      style={collapsed ? undefined : { height }}
      aria-label="Positions"
    >
      {!collapsed && (
        <span
          className="resize-handle resize-handle-top"
          role="separator"
          aria-orientation="horizontal"
          onPointerDown={(event) => {
            event.preventDefault();
            const startY = event.clientY;
            const startH = height;
            const move = (moveEvent: PointerEvent) => {
              setHeight(Math.min(420, Math.max(160, startH - (moveEvent.clientY - startY))));
            };
            const stop = () => {
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", stop);
              document.body.classList.remove("is-resizing", "is-resizing-row");
            };
            document.body.classList.add("is-resizing", "is-resizing-row");
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", stop, { once: true });
          }}
        />
      )}

      <div className="positions-tabs">
        <div className="positions-tablist" role="tablist" aria-label="Account blotter">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`positions-tab ${tab === item.id ? "is-active" : ""}`}
              onClick={() => {
                setTab(item.id);
                setCollapsed(false);
              }}
            >
              {item.label}
              {item.count ? <span className="positions-count">{item.count}</span> : null}
            </button>
          ))}
        </div>
        <div className="positions-tab-actions">
          <button
            type="button"
            className={`positions-icon-btn ${refreshing ? "is-spinning" : ""}`}
            aria-label="Refresh orders, pending, history, and alerts"
            disabled={refreshing}
            onClick={() => {
              void refreshBlotter();
            }}
          >
            <Icon.Refresh />
          </button>
          <div className="positions-menu">
            <button
              type="button"
              className="positions-icon-btn"
              aria-label="Blotter menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <Icon.More />
            </button>
            {menuOpen && (
              <div className="positions-menu-pop" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    closeAllPositions(symbol, bestBid, bestAsk, lastPrice, contractSizeFor(symbol, marketType));
                    setMenuOpen(false);
                  }}
                >
                  Close all
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    clearHistory();
                    setMenuOpen(false);
                  }}
                >
                  Clear history
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            className="positions-icon-btn"
            aria-label={collapsed ? "Expand positions" : "Collapse positions"}
            aria-expanded={!collapsed}
            onClick={() => setCollapsed((value) => !value)}
          >
            <span className="positions-chevron" style={{ transform: collapsed ? "rotate(180deg)" : undefined }}>
              <Icon.Chevron />
            </span>
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="positions-body">
          {tab === "positions" && (
            <PositionTable
              rows={positions}
              empty="No open positions"
              decimals={decimals}
              selectedOrderId={selectedOrderId}
              sessionSymbol={symbol}
              marketType={marketType}
              bid={bestBid}
              ask={bestAsk}
              last={lastPrice}
              onSelect={openOrder}
              onClose={closeLive}
              onSave={(order, patch) =>
                updatePlacedOrder(order.id, patch, lastPrice || order.entryPrice, priceStep, contractSizeFor(order.symbol, marketType))
              }
            />
          )}
          {tab === "pending" && (
            <PendingTable
              rows={pending}
              empty="No pending orders"
              decimals={decimals}
              selectedOrderId={selectedOrderId}
              onSelect={openOrder}
              onCancel={(order) => removeOrder(order.id)}
              onSave={(order, patch) =>
                updatePlacedOrder(order.id, patch, lastPrice || order.entryPrice, priceStep, contractSizeFor(order.symbol, marketType))
              }
            />
          )}
          {tab === "history" && <HistoryTable rows={history} empty="No closed trades" decimals={decimals} />}
          {tab === "alerts" && (
            <AlertsTable
              symbol={symbol}
              lastPrice={lastPrice}
              decimals={decimals}
              priceAlerts={priceAlerts}
              alertPrice={alertPrice}
              onAlertPrice={setAlertPrice}
              alertNote={alertNote}
              onAlertNote={setAlertNote}
              onAdd={() => {
                const price = Number(alertPrice);
                if (price > 0) {
                  addPriceAlert(symbol, price, alertNote, lastPrice > 0 && price < lastPrice ? "below" : "above");
                  setAlertPrice("");
                  setAlertNote("");
                }
              }}
              onToggle={setPriceAlertEnabled}
              onRemove={removePriceAlert}
            />
          )}
        </div>
      )}

      <footer className="positions-footer">
        <div className="positions-account">
          <AccountStat label="Equity" value={formatBlotterMoney(marks.equity)} />
          <AccountStat label="Free Margin" value={formatBlotterMoney(marks.freeMargin)} />
          <AccountStat label="Balance" value={formatBlotterMoney(marks.balance)} />
          <AccountStat label="Margin" value={formatBlotterMoney(marks.margin)} />
          <AccountStat
            label="Margin level"
            value={formatMarginLevel(marks.marginLevel)}
            tone={marks.marginLevel !== null && marks.marginLevel >= 100 ? "buy" : undefined}
            hint="Equity divided by used margin"
          />
        </div>
        <div className="positions-footer-actions">
          <span className={`positions-total ${marks.totalPnl < 0 ? "is-sell" : marks.totalPnl > 0 ? "is-buy" : ""}`}>
            Total P/L, USD <strong>{formatBlotterPnl(marks.totalPnl)}</strong>
          </span>
          <button
            type="button"
            className="positions-close-all"
            disabled={!positions.some((order) => order.symbol === symbol)}
            onClick={() => closeAllPositions(symbol, bestBid, bestAsk, lastPrice, contractSizeFor(symbol, marketType))}
          >
            Close all
          </button>
        </div>
      </footer>
    </section>
  );
}

function AccountStat({
  label,
  value,
  tone,
  hint,
}: {
  label: string;
  value: string;
  tone?: "buy";
  hint?: string;
}) {
  return (
    <span className="positions-stat" title={hint}>
      <span>{label}</span>
      <strong className={tone === "buy" ? "is-buy" : undefined}>{value}</strong>
      {hint ? <Icon.Info /> : null}
    </span>
  );
}

type OrderPatch = { qty?: number; entryPrice?: number; tpPrice?: number | null; slPrice?: number | null };

function parseOptionalPrice(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const next = Number(trimmed);
  return Number.isFinite(next) && next > 0 ? next : null;
}

type EditField = "qty" | "entry" | "tp" | "sl";

function InlineNumber({
  label,
  value,
  onChange,
  onCommit,
  onCancel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  return (
    <span className="positions-inline-edit" onClick={(event) => event.stopPropagation()}>
      <input
        className="positions-inline"
        aria-label={label}
        inputMode="decimal"
        value={value}
        autoFocus
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onCommit();
          }
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
      />
      <button type="button" className="positions-tick" aria-label={`Save ${label}`} onClick={onCommit}>
        <Icon.Check />
      </button>
      <button type="button" className="positions-cross" aria-label={`Cancel ${label}`} onClick={onCancel}>
        <Icon.Close />
      </button>
    </span>
  );
}

function PositionTable({
  rows,
  empty,
  decimals,
  selectedOrderId,
  sessionSymbol,
  marketType,
  bid,
  ask,
  last,
  onSelect,
  onClose,
  onSave,
}: {
  rows: ChartOrder[];
  empty: string;
  decimals: number;
  selectedOrderId: string | null;
  sessionSymbol: string;
  marketType: MarketType;
  bid: number;
  ask: number;
  last: number;
  onSelect: (order: ChartOrder) => void;
  onClose: (order: ChartOrder) => void;
  onSave: (order: ChartOrder, patch: OrderPatch) => void;
}) {
  const [editing, setEditing] = useState<{ id: string; field: EditField } | null>(null);
  const [draft, setDraft] = useState("");

  const begin = (order: ChartOrder, field: EditField) => {
    setEditing({ id: order.id, field });
    setDraft(field === "tp" ? (order.tpPrice ? String(order.tpPrice) : "") : order.slPrice ? String(order.slPrice) : "");
    onSelect(order);
  };

  const commit = (order: ChartOrder) => {
    if (!editing || editing.id !== order.id) return;
    onSave(order, editing.field === "tp" ? { tpPrice: parseOptionalPrice(draft) } : { slPrice: parseOptionalPrice(draft) });
    setEditing(null);
  };
  return (
    <div className="positions-table-wrap">
      <table className="positions-table">
        <thead>
          <tr>
            <th>Symbol</th>
            <th>Type</th>
            <th>Volume</th>
            <th>Open Price</th>
            <th>Current Price</th>
            <th>T/P</th>
            <th>S/L</th>
            <th>Points</th>
            <th>P/L, USD</th>
            <th aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={10} className="positions-empty">
                {empty}
              </td>
            </tr>
          )}
          {rows.map((order) => {
            const quote = liveQuote(order.symbol, sessionSymbol, bid, ask, last);
            const current = quote ? exitMarkPrice(order.side, quote.bid, quote.ask, quote.last) : 0;
            const size = contractSizeFor(order.symbol, marketType);
            const pnl = current > 0 ? computeOrderPnl(order.side, order.entryPrice, current, order.qty, size) : null;
            const points = current > 0 ? pricePoints(order.side, order.entryPrice, current) : null;
            return (
              <tr
                key={order.id}
                className={`${selectedOrderId === order.id ? "is-selected" : ""} ${editing?.id === order.id ? "is-editing" : ""}`}
                onClick={() => onSelect(order)}
              >
                <td>
                  <span className="positions-symbol">
                    <AssetLogo symbol={order.symbol} size={16} />
                    {displaySymbol(order.symbol)}
                  </span>
                </td>
                <td className={order.side === "buy" ? "is-buy" : "is-sell"}>{order.side === "buy" ? "BUY" : "SELL"}</td>
                <td>{formatBlotterVolume(order.qty)}</td>
                <td>{formatPriceValue(order.entryPrice, decimals)}</td>
                <td>{current > 0 ? formatPriceValue(current, decimals) : "—"}</td>
                <td>
                  {editing?.id === order.id && editing.field === "tp" ? (
                    <InlineNumber label="Take profit" value={draft} onChange={setDraft} onCommit={() => commit(order)} onCancel={() => setEditing(null)} />
                  ) : (
                    <button type="button" className="positions-cell-btn" onClick={(event) => { event.stopPropagation(); begin(order, "tp"); }}>
                      {order.tpPrice ? formatPriceValue(order.tpPrice, decimals) : "—"}
                    </button>
                  )}
                </td>
                <td>
                  {editing?.id === order.id && editing.field === "sl" ? (
                    <InlineNumber label="Stop loss" value={draft} onChange={setDraft} onCommit={() => commit(order)} onCancel={() => setEditing(null)} />
                  ) : (
                    <button type="button" className="positions-cell-btn" onClick={(event) => { event.stopPropagation(); begin(order, "sl"); }}>
                      {order.slPrice ? formatPriceValue(order.slPrice, decimals) : "—"}
                    </button>
                  )}
                </td>
                <td className={points === null ? "" : points < 0 ? "is-sell" : points > 0 ? "is-buy" : ""} title="Price points gained or lost">
                  {points === null ? "—" : formatTradePoints(points, decimals)}
                </td>
                <td className={pnl === null ? "" : pnl < 0 ? "is-sell" : pnl > 0 ? "is-buy" : ""}>
                  {pnl === null ? "—" : formatBlotterPnl(pnl)}
                </td>
                <td>
                  <span className="positions-row-actions">
                    <button
                      type="button"
                      className="positions-icon-btn"
                      aria-label={`Edit ${displaySymbol(order.symbol)} take profit`}
                      onClick={(event) => {
                        event.stopPropagation();
                        begin(order, "tp");
                      }}
                    >
                      <Icon.Edit />
                    </button>
                    <button
                      type="button"
                      className="positions-icon-btn"
                      aria-label={`Close ${displaySymbol(order.symbol)} position`}
                      disabled={current <= 0}
                      onClick={(event) => {
                        event.stopPropagation();
                        onClose(order);
                      }}
                    >
                      <Icon.Close />
                    </button>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function PendingTable({
  rows,
  empty,
  decimals,
  selectedOrderId,
  onSelect,
  onCancel,
  onSave,
}: {
  rows: ChartOrder[];
  empty: string;
  decimals: number;
  selectedOrderId: string | null;
  onSelect: (order: ChartOrder) => void;
  onCancel: (order: ChartOrder) => void;
  onSave: (order: ChartOrder, patch: OrderPatch) => void;
}) {
  const [editing, setEditing] = useState<{ id: string; field: EditField } | null>(null);
  const [draft, setDraft] = useState("");

  const begin = (order: ChartOrder, field: EditField) => {
    setEditing({ id: order.id, field });
    setDraft(
      field === "qty"
        ? String(order.qty)
        : field === "entry"
          ? String(order.entryPrice)
          : field === "tp"
            ? order.tpPrice
              ? String(order.tpPrice)
              : ""
            : order.slPrice
              ? String(order.slPrice)
              : ""
    );
    onSelect(order);
  };

  const commit = (order: ChartOrder) => {
    if (!editing || editing.id !== order.id) return;
    if (editing.field === "qty") {
      const nextQty = Number(draft);
      if (!(nextQty > 0)) return;
      onSave(order, { qty: nextQty });
    } else if (editing.field === "entry") {
      const nextEntry = Number(draft);
      if (!(nextEntry > 0)) return;
      onSave(order, { entryPrice: nextEntry });
    } else if (editing.field === "tp") {
      onSave(order, { tpPrice: parseOptionalPrice(draft) });
    } else {
      onSave(order, { slPrice: parseOptionalPrice(draft) });
    }
    setEditing(null);
  };
  return (
    <div className="positions-table-wrap">
      <table className="positions-table">
        <thead>
          <tr>
            <th>Symbol</th>
            <th>Type</th>
            <th>Volume</th>
            <th>Price</th>
            <th>T/P</th>
            <th>S/L</th>
            <th aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="positions-empty">
                {empty}
              </td>
            </tr>
          )}
          {rows.map((order) => (
            <tr
              key={order.id}
              className={`${selectedOrderId === order.id ? "is-selected" : ""} ${editing?.id === order.id ? "is-editing" : ""}`}
              onClick={() => onSelect(order)}
            >
              <td>
                <span className="positions-symbol">
                  <AssetLogo symbol={order.symbol} size={16} />
                  {displaySymbol(order.symbol)}
                </span>
              </td>
              <td className={order.side === "buy" ? "is-buy" : "is-sell"}>{order.orderTypeLabel}</td>
              <td>
                {editing?.id === order.id && editing.field === "qty" ? (
                  <InlineNumber label="Volume" value={draft} onChange={setDraft} onCommit={() => commit(order)} onCancel={() => setEditing(null)} />
                ) : (
                  <button type="button" className="positions-cell-btn" onClick={(event) => { event.stopPropagation(); begin(order, "qty"); }}>
                    {formatBlotterVolume(order.qty)}
                  </button>
                )}
              </td>
              <td>
                {editing?.id === order.id && editing.field === "entry" ? (
                  <InlineNumber label="Pending price" value={draft} onChange={setDraft} onCommit={() => commit(order)} onCancel={() => setEditing(null)} />
                ) : (
                  <button type="button" className="positions-cell-btn" onClick={(event) => { event.stopPropagation(); begin(order, "entry"); }}>
                    {formatPriceValue(order.entryPrice, decimals)}
                  </button>
                )}
              </td>
              <td>
                {editing?.id === order.id && editing.field === "tp" ? (
                  <InlineNumber label="Take profit" value={draft} onChange={setDraft} onCommit={() => commit(order)} onCancel={() => setEditing(null)} />
                ) : (
                  <button type="button" className="positions-cell-btn" onClick={(event) => { event.stopPropagation(); begin(order, "tp"); }}>
                    {order.tpPrice ? formatPriceValue(order.tpPrice, decimals) : "—"}
                  </button>
                )}
              </td>
              <td>
                {editing?.id === order.id && editing.field === "sl" ? (
                  <InlineNumber label="Stop loss" value={draft} onChange={setDraft} onCommit={() => commit(order)} onCancel={() => setEditing(null)} />
                ) : (
                  <button type="button" className="positions-cell-btn" onClick={(event) => { event.stopPropagation(); begin(order, "sl"); }}>
                    {order.slPrice ? formatPriceValue(order.slPrice, decimals) : "—"}
                  </button>
                )}
              </td>
              <td>
                <span className="positions-row-actions">
                  <button
                    type="button"
                    className="positions-icon-btn"
                    aria-label={`Edit ${order.orderTypeLabel}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      begin(order, "entry");
                    }}
                  >
                    <Icon.Edit />
                  </button>
                  <button
                    type="button"
                    className="positions-icon-btn"
                    aria-label={`Cancel ${order.orderTypeLabel}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onCancel(order);
                    }}
                  >
                    <Icon.Close />
                  </button>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function historyDayLabel(timestamp: number) {
  const date = new Date(timestamp);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (sameDay(date, today)) return "Today";
  if (sameDay(date, yesterday)) return "Yesterday";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatTradeTime(timestamp: number) {
  return new Date(timestamp).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
}

function pricePoints(side: ChartOrder["side"], entryPrice: number, exitPrice: number) {
  if (!(entryPrice > 0) || !(exitPrice > 0)) return 0;
  return side === "buy" ? exitPrice - entryPrice : entryPrice - exitPrice;
}

function tradePoints(order: ClosedChartOrder) {
  return pricePoints(order.side, order.entryPrice, order.closePrice);
}

function formatTradePoints(points: number, decimals: number) {
  if (!Number.isFinite(points)) return "—";
  const sign = points > 0 ? "+" : points < 0 ? "−" : "";
  return `${sign}${formatPriceValue(Math.abs(points), decimals)}`;
}

function openTime(order: ClosedChartOrder) {
  return order.filledAt && order.filledAt > 0 ? order.filledAt : order.createdAt;
}

function closeOutcome(order: ClosedChartOrder): { target: boolean; stop: boolean; manual: boolean } {
  return {
    target: order.closeReason === "tp",
    stop: order.closeReason === "sl",
    manual: order.closeReason !== "tp" && order.closeReason !== "sl",
  };
}

function HitCell({ hit, label, tone }: { hit: boolean; label: string; tone: "buy" | "sell" | "manual" }) {
  return <td className={hit ? `positions-hit is-hit is-${tone}` : "positions-hit"}>{hit ? label : "—"}</td>;
}

function HistoryTable({ rows, empty, decimals }: { rows: ClosedChartOrder[]; empty: string; decimals: number }) {
  const groups = new Map<string, ClosedChartOrder[]>();
  for (const order of rows) {
    const label = historyDayLabel(order.closedAt);
    const bucket = groups.get(label) ?? [];
    bucket.push(order);
    groups.set(label, bucket);
  }
  const targetHits = rows.filter((order) => order.closeReason === "tp").length;
  const stopHits = rows.filter((order) => order.closeReason === "sl").length;
  const manualCloses = rows.length - targetHits - stopHits;
  const decided = targetHits + stopHits;
  const targetRate = decided > 0 ? Math.round((targetHits / decided) * 100) : null;

  return (
    <div className="positions-table-wrap">
      {rows.length > 0 && (
        <div className="positions-history-summary" aria-label="Closed trade outcomes">
          <span className="is-buy">Target hit {targetHits}</span>
          <span className="is-sell">SL hit {stopHits}</span>
          <span>Manual {manualCloses}</span>
          {targetRate !== null && <span>Target rate {targetRate}%</span>}
        </div>
      )}
      <table className="positions-table">
        <thead>
          <tr>
            <th>Symbol</th>
            <th>Type</th>
            <th>Lot</th>
            <th>Open price</th>
            <th>Close price</th>
            <th>T/P</th>
            <th>S/L</th>
            <th>Position</th>
            <th>Open time</th>
            <th>Close time</th>
            <th>Target hit</th>
            <th>SL hit</th>
            <th>Manual</th>
            <th>Points</th>
            <th>P/L, USD</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={15} className="positions-empty">
                {empty}
              </td>
            </tr>
          )}
          {[...groups.entries()].map(([label, trades]) => {
            const total = trades.reduce((sum, trade) => sum + trade.pnl, 0);
            const points = trades.reduce((sum, trade) => sum + tradePoints(trade), 0);
            const targets = trades.filter((trade) => trade.closeReason === "tp").length;
            const stops = trades.filter((trade) => trade.closeReason === "sl").length;
            return (
              <React.Fragment key={label}>
                <tr className="positions-day">
                  <td colSpan={13}>
                    {label} · {trades.length} {trades.length === 1 ? "trade" : "trades"}
                    {" · "}
                    {targets} target · {stops} SL
                  </td>
                  <td className={points < 0 ? "is-sell" : points > 0 ? "is-buy" : ""}>{formatTradePoints(points, decimals)}</td>
                  <td className={total < 0 ? "is-sell" : total > 0 ? "is-buy" : ""}>{formatBlotterPnl(total)}</td>
                </tr>
                {trades.map((order) => {
                  const outcome = closeOutcome(order);
                  const points = tradePoints(order);
                  return (
                    <tr key={`${order.id}-${order.closedAt}`}>
                      <td>
                        <span className="positions-symbol">
                          <AssetLogo symbol={order.symbol} size={16} />
                          {displaySymbol(order.symbol)}
                        </span>
                      </td>
                      <td className={order.side === "buy" ? "is-buy" : "is-sell"}>{order.side === "buy" ? "BUY" : "SELL"}</td>
                      <td>{formatBlotterVolume(order.qty)}</td>
                      <td>{formatPriceValue(order.entryPrice, decimals)}</td>
                      <td>{formatPriceValue(order.closePrice, decimals)}</td>
                      <td>{order.tpPrice ? formatPriceValue(order.tpPrice, decimals) : "—"}</td>
                      <td>{order.slPrice ? formatPriceValue(order.slPrice, decimals) : "—"}</td>
                      <td>{order.id.slice(-8)}</td>
                      <td title="Time the position opened">{formatTradeTime(openTime(order))}</td>
                      <td title="Time the position closed">{formatTradeTime(order.closedAt)}</td>
                      <HitCell hit={outcome.target} label="Hit" tone="buy" />
                      <HitCell hit={outcome.stop} label="Hit" tone="sell" />
                      <HitCell hit={outcome.manual} label="Closed" tone="manual" />
                      <td className={points < 0 ? "is-sell" : points > 0 ? "is-buy" : ""} title="Price points gained or lost">
                        {formatTradePoints(points, decimals)}
                      </td>
                      <td className={order.pnl < 0 ? "is-sell" : order.pnl > 0 ? "is-buy" : ""}>{formatBlotterPnl(order.pnl)}</td>
                    </tr>
                  );
                })}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function AlertsTable({
  symbol,
  lastPrice,
  decimals,
  priceAlerts,
  alertPrice,
  alertNote,
  onAlertPrice,
  onAlertNote,
  onAdd,
  onToggle,
  onRemove,
}: {
  symbol: string;
  lastPrice: number;
  decimals: number;
  priceAlerts: PriceAlert[];
  alertPrice: string;
  alertNote: string;
  onAlertPrice: (value: string) => void;
  onAlertNote: (value: string) => void;
  onAdd: () => void;
  onToggle: (id: string, enabled: boolean) => void;
  onRemove: (id: string) => void;
}) {
  const direction = lastPrice > 0 && Number(alertPrice) > 0 && Number(alertPrice) < lastPrice ? "below" : "above";
  return (
    <div className="positions-alerts">
      <form
        className="positions-alert-form"
        onSubmit={(event) => {
          event.preventDefault();
          onAdd();
        }}
      >
        <span className="positions-symbol">
          <AssetLogo symbol={symbol} size={16} />
          {displaySymbol(symbol)}
        </span>
        <input
          id="positions-alert-price"
          aria-label="Alert price"
          type="number"
          step="any"
          value={alertPrice}
          placeholder={lastPrice > 0 ? formatPriceValue(lastPrice, decimals) : "Price"}
          onChange={(event) => onAlertPrice(event.target.value)}
        />
        <input
          aria-label="Alert note"
          value={alertNote}
          placeholder="Note (optional)"
          onChange={(event) => onAlertNote(event.target.value)}
        />
        <span className="positions-alert-hint">Alerts when price goes {direction}</span>
        <button type="submit">Add alert</button>
      </form>
      <div className="positions-table-wrap">
        <table className="positions-table">
          <thead>
            <tr>
              <th>Symbol</th>
              <th>Alert</th>
              <th>Price now</th>
              <th>Status</th>
              <th>Note</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {priceAlerts.length === 0 && (
              <tr>
                <td colSpan={6} className="positions-empty">
                  No price alerts
                </td>
              </tr>
            )}
            {priceAlerts.map((alert) => {
              const side = alert.direction ?? "above";
              return (
                <tr key={alert.id}>
                  <td>
                    <span className="positions-symbol">
                      <AssetLogo symbol={alert.symbol} size={16} />
                      {displaySymbol(alert.symbol)}
                    </span>
                  </td>
                  <td className={side === "above" ? "is-buy" : "is-sell"}>
                    {side === "above" ? "Above" : "Below"} {formatPriceValue(alert.price, decimals)}
                  </td>
                  <td>{alert.symbol === symbol && lastPrice > 0 ? formatPriceValue(lastPrice, decimals) : "—"}</td>
                  <td className={alert.triggeredAt ? "is-warn" : ""}>
                    {alert.triggeredAt ? `Triggered ${formatTradeTime(alert.triggeredAt)}` : alert.enabled === false ? "Paused" : "Watching"}
                  </td>
                  <td>{alert.note || "—"}</td>
                  <td>
                    <span className="positions-row-actions">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={alert.enabled !== false}
                        aria-label="Toggle price alert"
                        className={`positions-switch ${alert.enabled === false ? "" : "is-on"}`}
                        onClick={() => onToggle(alert.id, alert.enabled === false)}
                      >
                        <span />
                      </button>
                      <button type="button" className="positions-icon-btn" aria-label="Remove price alert" onClick={() => onRemove(alert.id)}>
                        <Icon.Close />
                      </button>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
