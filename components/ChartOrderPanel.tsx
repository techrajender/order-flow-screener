"use client";

import React, { useEffect, useMemo, useState } from "react";
import { displaySymbol } from "@/lib/config/stocks";
import { formatPriceValue, priceDecimals } from "@/lib/format";
import { getTickDecimals } from "@/lib/engine/orderFlowEngine";
import {
  LEVERAGE_OPTIONS,
  computeOrderMargin,
  computeOrderPnl,
  computeOrderRiskReward,
  computePipValue,
  convertPriceToTargetInput,
  convertTargetInputToPrice,
  effectiveEntryPrice,
  formatOrderPriceInput,
  formatOrderQty,
  formatOrderStatus,
  formatOrderUsd,
  formatPipValue,
  getContractSize,
  getOrderPriceStep,
  getOrderTypeLabel,
  getPipSize,
  orderQuantityError,
  orderTicketError,
  orderTriggerError,
  stopLossError,
  takeProfitError,
  ORDER_QTY_SHORTCUTS,
  orderQtyStep,
  orderUnits,
  isOpenPositionStatus,
  priceToPips,
  roundOrderPrice,
  type OrderKind,
  type PillDisplayMode,
  type TargetInputMode,
  type TriggerInputMode,
} from "@/lib/engine/chartOrders";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";
import { closeLiveOrder, placeLiveOrder } from "@/lib/exchange/liveOrders";
import { useExchangeAccountStore } from "@/lib/store/exchangeAccountStore";
import { getActivePaneId, selectPaneCandleStyle, useUIStore } from "@/lib/store/uiStore";
import { useSessionStore } from "@/lib/session/SessionContext";
import { Icon } from "@/components/ui/Icons";
import { Segmented } from "@/components/ui/Primitives";
import "./ChartOrderPanel.css";

const ORDER_KINDS: readonly { value: OrderKind; label: string }[] = [
  { value: "market", label: "Market" },
  { value: "pending", label: "Pending" },
];

const TRIGGER_MODES: readonly { value: TriggerInputMode; label: string }[] = [
  { value: "price", label: "Price" },
  { value: "pips", label: "Pips away" },
];

const TARGET_MODES: readonly { value: TargetInputMode; label: string }[] = [
  { value: "price", label: "Price" },
  { value: "pips", label: "Pips" },
  { value: "usd", label: "$" },
  { value: "pct", label: "%" },
];

const DISPLAY_MODES: readonly { value: PillDisplayMode; label: string }[] = [
  { value: "usd", label: "USD" },
  { value: "pips", label: "Pips" },
];

function parseOrderPriceText(value: string): number | null {
  const next = Number(value.trim().replace(/[$,\s]/g, ""));
  return Number.isFinite(next) ? next : null;
}

/** Keeps the typed text while focused, then pads a whole price such as 49600 to 49600.00. */
function OrderPriceInput({
  id,
  price,
  decimals,
  onPrice,
}: {
  id: string;
  price: number;
  decimals: number;
  onPrice: (price: number) => void;
}) {
  const formatted = formatOrderPriceInput(price, decimals);
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      value={text ?? formatted}
      onFocus={() => setText(formatted)}
      onChange={(event) => {
        const next = event.target.value;
        setText(next);
        const parsed = parseOrderPriceText(next);
        if (parsed != null && parsed > 0) onPrice(parsed);
      }}
      onBlur={() => {
        const parsed = parseOrderPriceText(text ?? formatted);
        if (parsed != null && parsed > 0) onPrice(parsed);
        setText(null);
      }}
    />
  );
}

/**
 * Dedicated side order-planning panel (Exness / TradingView style).
 * Docked beside the Candlestick chart view so users can drag Entry / TP / SL
 * lines directly on the canvas or type values here. All orders are simulated
 * locally (paper) and persisted in SQLite by default, or Postgres when ORDERS_DB=postgres.
 */
export default function ChartOrderPanel({ onClose }: { onClose: () => void }) {
  const symbol = useSessionStore((s) => s.symbol);
  const marketType = useSessionStore((s) => s.marketType);
  const ticker = useSessionStore((s) => s.ticker);
  const orderBook = useSessionStore((s) => s.orderBook);
  const aggregatedBook = useSessionStore((s) => s.aggregatedBook);
  const currentCandle = useSessionStore((s) => s.currentCandle);
  const tickSize = useSessionStore((s) => s.tickSize);

  const drafts = useChartOrderStore((s) => s.drafts);
  const allOrders = useChartOrderStore((s) => s.orders);
  const pillDisplay = useChartOrderStore((s) => s.pillDisplay);
  const setPillDisplay = useChartOrderStore((s) => s.setPillDisplay);
  const showZoneFill = useChartOrderStore((s) => s.showZoneFill);
  const setShowZoneFill = useChartOrderStore((s) => s.setShowZoneFill);
  const selectedOrderId = useChartOrderStore((s) => s.selectedOrderId);
  const activePaneId = useUIStore((s) => getActivePaneId(s));
  const candleStyle = useUIStore((s) => selectPaneCandleStyle(s, activePaneId));
  const panelColorVars = {
    "--ord-buy": candleStyle.upColor ?? "var(--buy)",
    "--ord-sell": candleStyle.downColor ?? "var(--sell)",
    "--ord-sl": "var(--warn)",
  } as React.CSSProperties;
  const ensureDraft = useChartOrderStore((s) => s.ensureDraft);
  const updateDraft = useChartOrderStore((s) => s.updateDraft);
  const setDraftSide = useChartOrderStore((s) => s.setDraftSide);
  const resetDraft = useChartOrderStore((s) => s.resetDraft);
  const activeAccount = useExchangeAccountStore((s) => s.accounts.find((account) => account.active) ?? null);
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const removeOrder = useChartOrderStore((s) => s.removeOrder);
  const closeOrder = useChartOrderStore((s) => s.closeOrder);
  const clearSymbolOrders = useChartOrderStore((s) => s.clearSymbolOrders);
  const selectOrder = useChartOrderStore((s) => s.selectOrder);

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
  const priceStep = getOrderPriceStep(symbol, marketType, tickSize);
  const decimals = Math.max(priceDecimals(tickSize, refPrice), getTickDecimals(pipSize));
  const priceInputDecimals = Math.max(2, decimals);

  // Quick top-of-book imbalance meter matching the SELL/BUY pressure bar.
  const bidDepth = bids.slice(0, 5).reduce((sum, l) => sum + l.size, 0);
  const askDepth = asks.slice(0, 5).reduce((sum, l) => sum + l.size, 0);
  const depthTotal = bidDepth + askDepth;
  const sellPct = depthTotal > 0 ? Math.round((askDepth / depthTotal) * 100) : 50;
  const buyPct = 100 - sellPct;

  useEffect(() => {
    if (symbol && refPrice > 0) ensureDraft(symbol, refPrice, priceStep, contractSize);
  }, [symbol, refPrice, priceStep, contractSize, ensureDraft]);

  const draft = drafts[symbol];
  const symbolOrders = useMemo(() => allOrders.filter((o) => o.symbol === symbol), [allOrders, symbol]);

  if (!draft) {
    return (
      <aside className="order-panel" aria-label="Order planner">
        <div className="order-panel-header">
          <strong>{displaySymbol(symbol)}</strong>
          <span className="order-sim-badge">{activeAccount ? "LIVE" : "SIM"}</span>
          <button type="button" className="order-icon-btn" onClick={onClose} aria-label="Close order panel">
            <Icon.Close />
          </button>
        </div>
        <div className="order-empty">Waiting for live price…</div>
      </aside>
    );
  }

  const entryPrice = effectiveEntryPrice(draft, bidPrice, askPrice, refPrice);
  const typeLabel = getOrderTypeLabel(draft.kind, draft.side, entryPrice, refPrice);
  const distPips = priceToPips(entryPrice, refPrice, pipSize);
  const qtyStep = orderQtyStep(refPrice, contractSize);
  const units = orderUnits(draft.qty, contractSize);
  const rrSummary = computeOrderRiskReward(
    draft.side,
    entryPrice,
    draft.tpslEnabled ? draft.tpPrice : null,
    draft.tpslEnabled ? draft.slPrice : null,
    draft.qty,
    contractSize
  );
  const tpPips = draft.tpslEnabled && draft.tpPrice ? Math.abs(priceToPips(draft.tpPrice, entryPrice, pipSize)) : null;
  const slPips = draft.tpslEnabled && draft.slPrice ? Math.abs(priceToPips(draft.slPrice, entryPrice, pipSize)) : null;
  const notional = entryPrice * units;
  const margin = computeOrderMargin(entryPrice, draft.qty, draft.leverage, contractSize);
  const pipValue = computePipValue(draft.qty, pipSize, contractSize);
  const qtyError = orderQuantityError(draft.qty);
  const triggerError = draft.kind === "pending" ? orderTriggerError(draft.entryPrice) : null;
  const tpError = draft.tpslEnabled ? takeProfitError(draft.side, entryPrice, draft.tpPrice) : null;
  const slError = draft.tpslEnabled ? stopLossError(draft.side, entryPrice, draft.slPrice) : null;
  const ticketError = orderTicketError({
    side: draft.side,
    kind: draft.kind,
    entryPrice,
    qty: draft.qty,
    tpPrice: draft.tpPrice,
    slPrice: draft.slPrice,
    tpslEnabled: draft.tpslEnabled,
  });

  const triggerValue = Math.abs(distPips);

  const handleTriggerChange = (val: number) => {
    if (!Number.isFinite(val)) return;
    if (draft.triggerMode === "price") {
      if (val > 0) updateDraft(symbol, { entryPrice: roundOrderPrice(val, priceStep) }, refPrice, priceStep, contractSize);
    } else {
      const sign = draft.side === "buy" ? -1 : 1;
      const next = roundOrderPrice(refPrice + sign * Math.abs(val) * pipSize, priceStep);
      updateDraft(symbol, { entryPrice: next }, refPrice, priceStep, contractSize);
    }
  };

  const nudgeTrigger = (dir: 1 | -1) => {
    const next = roundOrderPrice(draft.entryPrice + dir * pipSize, priceStep);
    updateDraft(symbol, { entryPrice: next }, refPrice, priceStep, contractSize);
  };

  const nudgeQty = (dir: 1 | -1) => {
    const next = Number(Math.max(qtyStep, draft.qty + dir * qtyStep).toFixed(4));
    updateDraft(symbol, { qty: next }, refPrice, priceStep, contractSize);
  };

  const tpInput = draft.tpPrice
    ? convertPriceToTargetInput(draft.targetMode, draft.tpPrice, draft.side, entryPrice, draft.qty, pipSize, contractSize)
    : 0;
  const slInput = draft.slPrice
    ? convertPriceToTargetInput(draft.targetMode, draft.slPrice, draft.side, entryPrice, draft.qty, pipSize, contractSize)
    : 0;

  const handleTargetChange = (isTp: boolean, val: number) => {
    if (!Number.isFinite(val) || val < 0) return;
    const price = convertTargetInputToPrice(draft.targetMode, val, isTp, draft.side, entryPrice, draft.qty, pipSize, contractSize);
    updateDraft(symbol, isTp ? { tpPrice: price } : { slPrice: price }, refPrice, priceStep, contractSize);
  };

  const nudgeTarget = (isTp: boolean, dir: 1 | -1) => {
    const current = isTp ? draft.tpPrice ?? entryPrice + pipSize * 50 : draft.slPrice ?? entryPrice - pipSize * 50;
    const next = roundOrderPrice(current + dir * pipSize, priceStep);
    updateDraft(symbol, isTp ? { tpPrice: next, tpslEnabled: true } : { slPrice: next, tpslEnabled: true }, refPrice, priceStep, contractSize);
  };

  const toggleTpSl = () => {
    if (draft.tpslEnabled) {
      updateDraft(symbol, { tpslEnabled: false }, refPrice, priceStep, contractSize);
      return;
    }
    // Leave TP and SL empty until the user drags them on the chart or types a price.
    updateDraft(symbol, { tpslEnabled: true }, refPrice, priceStep, contractSize);
  };

  return (
    <aside
      className="order-panel"
      style={panelColorVars}
      aria-label="Chart order planner"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div className="order-panel-header">
        <div className="order-panel-symbol">
          <strong>{displaySymbol(symbol)}</strong>
          <span
            className="order-sim-badge"
            title={activeAccount ? `Orders go to the default account ${activeAccount.name}` : "Simulated local paper orders — no real trades are sent"}
          >
            {activeAccount ? "LIVE" : "SIM"}
          </span>
        </div>
        <div className="order-panel-header-actions">
          <button
            type="button"
            className="order-icon-btn"
            title="Reset draft around market price"
            aria-label="Reset order draft"
            onClick={() => resetDraft(symbol, refPrice, tickSize)}
          >
            <Icon.Restart />
          </button>
          <button type="button" className="order-icon-btn" onClick={onClose} aria-label="Close order panel" title="Hide order panel">
            <Icon.Close />
          </button>
        </div>
      </div>

      <div className="order-panel-scroll">
        <Segmented
          size="xs"
          value={draft.kind}
          options={ORDER_KINDS}
          onChange={(kind) => updateDraft(symbol, { kind }, refPrice, tickSize)}
          ariaLabel="Order execution type"
        />

        <div className="order-sides">
          <button
            type="button"
            className={`order-side-btn is-sell ${draft.side === "sell" ? "is-selected" : ""}`}
            onClick={() => setDraftSide(symbol, "sell", refPrice, tickSize)}
          >
            <span>SELL</span>
            <strong>{bidPrice > 0 ? formatPriceValue(bidPrice, decimals) : "—"}</strong>
          </button>
          <button
            type="button"
            className={`order-side-btn is-buy ${draft.side === "buy" ? "is-selected" : ""}`}
            onClick={() => setDraftSide(symbol, "buy", refPrice, tickSize)}
          >
            <span>BUY</span>
            <strong>{askPrice > 0 ? formatPriceValue(askPrice, decimals) : "—"}</strong>
          </button>
        </div>

        <div className="order-pressure" title="Top-5 order book ask vs bid share">
          <span className="is-sell">{sellPct}%</span>
          <div className="order-pressure-bar">
            <i className="is-sell" style={{ width: `${sellPct}%` }} />
            <i className="is-buy" style={{ width: `${buyPct}%` }} />
          </div>
          <span className="is-buy">{buyPct}%</span>
        </div>

        {draft.kind === "pending" && (
          <div className="order-field">
            <div className="order-field-head">
              <label htmlFor="ord-trigger-input">TRIGGER PRICE</label>
              <Segmented
                size="xs"
                value={draft.triggerMode}
                options={TRIGGER_MODES}
                onChange={(triggerMode) => updateDraft(symbol, { triggerMode }, refPrice, tickSize)}
                ariaLabel="Trigger price mode"
              />
            </div>
            <div className="order-stepper">
              <button type="button" onClick={() => nudgeTrigger(-1)} aria-label="Decrease trigger price">−</button>
              {draft.triggerMode === "price" ? (
                <OrderPriceInput
                  id="ord-trigger-input"
                  price={draft.entryPrice}
                  decimals={priceInputDecimals}
                  onPrice={(price) => handleTriggerChange(price)}
                />
              ) : (
                <input
                  id="ord-trigger-input"
                  type="number"
                  step={1}
                  value={triggerValue}
                  onChange={(e) => handleTriggerChange(Number(e.target.value))}
                />
              )}
              <button type="button" onClick={() => nudgeTrigger(1)} aria-label="Increase trigger price">+</button>
            </div>
            <div className="order-field-meta">
              <span>{draft.triggerMode === "price" ? "Fixed price · drag line" : "Pips from market"}</span>
              <span>{Math.abs(distPips)} pips from market</span>
            </div>
            {triggerError && <p className="order-field-error">{triggerError}</p>}
          </div>
        )}

        <div className="order-field">
          <div className="order-field-head">
            <label htmlFor="ord-qty-input">{contractSize > 1 ? "VOLUME (LOTS)" : "QUANTITY"}</label>
            <small>{typeLabel}</small>
          </div>
          <div className="order-stepper">
            <button type="button" onClick={() => nudgeQty(-1)} aria-label="Decrease quantity">−</button>
            <input
              id="ord-qty-input"
              type="number"
              min={0}
              step={qtyStep}
              value={draft.qty}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 0) updateDraft(symbol, { qty: v }, refPrice, tickSize);
              }}
            />
            <button type="button" onClick={() => nudgeQty(1)} aria-label="Increase quantity">+</button>
          </div>
          <div className="order-qty-shortcuts" role="group" aria-label="Quick volume">
            {ORDER_QTY_SHORTCUTS.map((qty) => (
              <button
                key={qty}
                type="button"
                className={draft.qty === qty ? "is-selected" : ""}
                onClick={() => updateDraft(symbol, { qty }, refPrice, priceStep, contractSize)}
              >
                {qty}
              </button>
            ))}
          </div>
          {qtyError && <p className="order-field-error">{qtyError}</p>}
        </div>

        <div className="order-tpsl-card">
          <div className="order-tpsl-head">
            <span>Take Profit / Stop Loss</span>
            <button
              type="button"
              role="switch"
              aria-checked={draft.tpslEnabled}
              aria-label="Toggle Take Profit and Stop Loss"
              className={`order-switch ${draft.tpslEnabled ? "is-on" : ""}`}
              onClick={toggleTpSl}
            >
              <span />
            </button>
          </div>

          <div className="order-field-head">
            <span className="order-sub-label">Background</span>
            <button
              type="button"
              role="switch"
              aria-checked={showZoneFill}
              aria-label="Toggle order background"
              className={`order-switch ${showZoneFill ? "is-on" : ""}`}
              onClick={() => setShowZoneFill(!showZoneFill)}
            >
              <span />
            </button>
          </div>

          {draft.tpslEnabled && (
            <>
              <div className="order-field-head">
                <span className="order-sub-label">Set in</span>
                <Segmented
                  size="xs"
                  value={draft.targetMode}
                  options={TARGET_MODES}
                  onChange={(targetMode) => updateDraft(symbol, { targetMode }, refPrice, tickSize)}
                  ariaLabel="Target input unit"
                />
              </div>

              <div className="order-field-head">
                <span className="order-sub-label">Show in</span>
                <Segmented
                  size="xs"
                  value={pillDisplay}
                  options={DISPLAY_MODES}
                  onChange={setPillDisplay}
                  ariaLabel="Show TP and SL in USD or Pips"
                />
              </div>

              <div className="order-target">
                <div className="order-field-head">
                  <label htmlFor="ord-tp-input">Take Profit</label>
                  <strong className="is-buy">
                    {rrSummary.tpPnl === null
                      ? "—"
                      : pillDisplay === "pips" && tpPips !== null
                        ? `+${tpPips} pips`
                        : formatOrderUsd(rrSummary.tpPnl, true)}
                  </strong>
                </div>
                <div className="order-stepper">
                  <button type="button" onClick={() => nudgeTarget(true, -1)} aria-label="Lower take profit">−</button>
                  {draft.targetMode === "price" ? (
                    <OrderPriceInput
                      id="ord-tp-input"
                      price={draft.tpPrice && draft.tpPrice > 0 ? draft.tpPrice : 0}
                      decimals={priceInputDecimals}
                      onPrice={(price) => handleTargetChange(true, price)}
                    />
                  ) : (
                    <input
                      id="ord-tp-input"
                      type="number"
                      step={draft.targetMode === "pips" ? 1 : draft.targetMode === "pct" ? 0.1 : 10}
                      value={tpInput}
                      onChange={(e) => handleTargetChange(true, Number(e.target.value))}
                    />
                  )}
                  <button type="button" onClick={() => nudgeTarget(true, 1)} aria-label="Raise take profit">+</button>
                </div>
                {tpError && <p className="order-field-error">{tpError}</p>}
              </div>

              <div className="order-target">
                <div className="order-field-head">
                  <label htmlFor="ord-sl-input">Stop Loss</label>
                  <strong className="is-sl">
                    {rrSummary.slPnl === null
                      ? "—"
                      : pillDisplay === "pips" && slPips !== null
                        ? `−${slPips} pips`
                        : formatOrderUsd(rrSummary.slPnl, true)}
                  </strong>
                </div>
                <div className="order-stepper">
                  <button type="button" onClick={() => nudgeTarget(false, -1)} aria-label="Lower stop loss">−</button>
                  {draft.targetMode === "price" ? (
                    <OrderPriceInput
                      id="ord-sl-input"
                      price={draft.slPrice && draft.slPrice > 0 ? draft.slPrice : 0}
                      decimals={priceInputDecimals}
                      onPrice={(price) => handleTargetChange(false, price)}
                    />
                  ) : (
                    <input
                      id="ord-sl-input"
                      type="number"
                      step={draft.targetMode === "pips" ? 1 : draft.targetMode === "pct" ? 0.1 : 10}
                      value={slInput}
                      onChange={(e) => handleTargetChange(false, Number(e.target.value))}
                    />
                  )}
                  <button type="button" onClick={() => nudgeTarget(false, 1)} aria-label="Raise stop loss">+</button>
                </div>
                {slError && <p className="order-field-error">{slError}</p>}
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          className={`order-submit-btn ${draft.side === "buy" ? "is-buy" : "is-sell"}`}
          disabled={Boolean(ticketError) || placing}
          onClick={() => {
            setPlaceError(null);
            setPlacing(true);
            void placeLiveOrder({
              symbol,
              marketType,
              tickSize: priceStep,
              bid: bidPrice,
              ask: askPrice,
              lastPrice: refPrice,
              contractSize,
            })
              .catch((error: unknown) => {
                setPlaceError(error instanceof Error ? error.message : "Could not place the exchange order");
              })
              .finally(() => setPlacing(false));
          }}
        >
          {placing ? "Placing…" : `Place ${typeLabel}`}
        </button>
        {ticketError && <p className="order-field-error">{ticketError}</p>}
        {placeError && <p className="order-field-error">{placeError}</p>}

        <div className="order-summary">
          {draft.showDetails && (
            <>
              <div className="order-summary-row">
                <span>Risk : Reward</span>
                <strong>{rrSummary.rr !== null ? `1 : ${rrSummary.rr.toFixed(2)}` : "—"}</strong>
              </div>
              <div className="order-summary-row">
                <span>Margin</span>
                <strong>{formatOrderUsd(margin)}</strong>
              </div>
              <div className="order-summary-row">
                <span>Leverage</span>
                <select
                  aria-label="Leverage"
                  value={draft.leverage}
                  onChange={(e) => updateDraft(symbol, { leverage: Number(e.target.value) }, refPrice, priceStep, contractSize)}
                >
                  {LEVERAGE_OPTIONS.map((lev) => (
                    <option key={lev} value={lev}>1:{lev}</option>
                  ))}
                </select>
              </div>
              <div className="order-summary-row">
                <span>Pip Value</span>
                <strong>{formatPipValue(pipValue)}</strong>
              </div>
              <div className="order-summary-row">
                <span>Contract Size</span>
                <strong>{contractSize.toLocaleString("en-US", { maximumFractionDigits: 4 })}</strong>
              </div>
              <div className="order-summary-row">
                <span>Volume in units</span>
                <strong>{units.toLocaleString("en-US", { maximumFractionDigits: 4 })}</strong>
              </div>
              <div className="order-summary-row">
                <span>Volume in USD</span>
                <strong>{formatOrderUsd(notional)}</strong>
              </div>
            </>
          )}
          <button
            type="button"
            className="order-details-toggle"
            onClick={() => updateDraft(symbol, { showDetails: !draft.showDetails }, refPrice, tickSize)}
          >
            {draft.showDetails ? "Less" : "More"}
          </button>
        </div>

        {symbolOrders.length > 0 && (
          <div className="order-list">
            <div className="order-list-head">
              <span>Orders ({symbolOrders.length})</span>
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    try {
                      for (const ord of symbolOrders) await closeLiveOrder(ord);
                      clearSymbolOrders(symbol);
                    } catch (error) {
                      setPlaceError(error instanceof Error ? error.message : "Could not close the exchange order");
                    }
                  })();
                }}
              >
                Clear
              </button>
            </div>
            {symbolOrders.map((ord) => {
              const rr = computeOrderRiskReward(ord.side, ord.entryPrice, ord.tpPrice, ord.slPrice, ord.qty, contractSize);
              const selected = selectedOrderId === ord.id;
              const exitQuote = ord.side === "buy" ? bidPrice : askPrice;
              const livePnl =
                isOpenPositionStatus(ord.status) && exitQuote > 0
                  ? computeOrderPnl(ord.side, ord.entryPrice, exitQuote, ord.qty, contractSize)
                  : null;
              const livePips =
                isOpenPositionStatus(ord.status) && exitQuote > 0
                  ? (ord.side === "buy" ? 1 : -1) * priceToPips(exitQuote, ord.entryPrice, pipSize)
                  : null;
              return (
                <div
                  key={ord.id}
                  className={`order-list-item ${selected ? "is-selected" : ""}`}
                  onClick={() => selectOrder(ord.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") selectOrder(ord.id);
                  }}
                >
                  <div className="order-list-main">
                    <span className={ord.side === "buy" ? "is-buy" : "is-sell"}>
                      {formatOrderQty(ord.qty)} {ord.orderTypeLabel}
                      {" · "}
                      {formatOrderStatus(ord.status)}
                    </span>
                    {livePnl !== null ? (
                      <strong className={livePnl >= 0 ? "is-buy" : "is-sell"}>
                        {pillDisplay === "pips" && livePips !== null
                          ? `${livePips > 0 ? "+" : livePips < 0 ? "−" : ""}${Math.abs(livePips)} pips`
                          : formatOrderUsd(livePnl, true)}
                      </strong>
                    ) : (
                      <strong>{formatPriceValue(ord.entryPrice, decimals)}</strong>
                    )}
                  </div>
                  <div className="order-list-sub">
                    <span>
                      @{formatPriceValue(ord.entryPrice, decimals)}
                      {" · "}
                      {rr.tpPnl !== null ? `TP ${formatOrderUsd(rr.tpPnl, true)}` : "No TP"}
                      {" · "}
                      {rr.slPnl !== null ? `SL ${formatOrderUsd(rr.slPnl, true)}` : "No SL"}
                    </span>
                    <button
                      type="button"
                      className="order-icon-btn"
                      aria-label={`Cancel ${ord.orderTypeLabel}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void (async () => {
                          try {
                            await closeLiveOrder(ord);
                            if (isOpenPositionStatus(ord.status)) {
                              closeOrder(ord.id, exitQuote, "manual", contractSize);
                            } else {
                              removeOrder(ord.id);
                            }
                          } catch (error) {
                            setPlaceError(error instanceof Error ? error.message : "Could not close the exchange order");
                          }
                        })();
                      }}
                    >
                      <Icon.Close />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
