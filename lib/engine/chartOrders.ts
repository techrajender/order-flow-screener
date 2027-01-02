// ============================================================
// MANUAL ON-CHART ORDER PLANNING (SIMULATED / PAPER)
// Pure math and types for Candlestick-only order tickets and
// draggable Entry / Take Profit / Stop Loss overlays.
// ============================================================

import { roundToTick, getTickDecimals } from "@/lib/engine/orderFlowEngine";
import type { MarketType } from "@/lib/types/market";

export type OrderKind = "market" | "pending";
export type OrderSide = "buy" | "sell";
export type LiveOrderStatus = "pending" | "filled" | "open";
export type OrderStatus = LiveOrderStatus | "closed" | "cancelled";
export type TriggerInputMode = "price" | "pips";
export type TargetInputMode = "price" | "pips" | "usd" | "pct";
export type PillDisplayMode = "usd" | "pips";
export type OrderHandleKind = "entry" | "tp" | "sl";
export type PendingOrderType = "Buy Limit" | "Buy Stop" | "Sell Limit" | "Sell Stop";

export const LEVERAGE_OPTIONS = [1, 5, 10, 20, 50, 100] as const;

/**
 * Standard pip size for order calculations:
 * - Gold (XAU*) and Silver (XAG*): 0.01
 * - Forex JPY pairs: 0.01; other forex pairs: 0.0001
 * - Crypto / stocks fallback: chart tickSize
 */
export function getPipSize(symbol: string, marketType: MarketType, tickSize: number): number {
  const clean = symbol.toUpperCase().replace(/[^A-Z]/g, "");
  if (clean.startsWith("XAU") || clean.startsWith("XAG")) return 0.01;
  if (marketType === "forex") return clean.includes("JPY") ? 0.01 : 0.0001;
  return Number.isFinite(tickSize) && tickSize > 0 ? tickSize : 0.01;
}

/**
 * Units per 1 lot for lot-based order calculations:
 * - Gold (XAU*): 100 oz per lot (0.20 lots = 20 units)
 * - Crypto / stocks / other: 1 unit per qty (direct base quantity)
 */
export function getContractSize(symbol: string, marketType: MarketType): number {
  const clean = symbol.toUpperCase().replace(/[^A-Z]/g, "");
  if (clean.startsWith("XAU")) return 100;
  if (marketType === "forex") return 100_000;
  return 1;
}

/** Total base units represented by `qty` (lots × contractSize). */
export function orderUnits(qty: number, contractSize = 1): number {
  if (!(qty > 0)) return 0;
  return qty * (contractSize > 0 ? contractSize : 1);
}

/** Quick-select volumes shown under the order quantity field. */
export const ORDER_QTY_SHORTCUTS = [0.01, 0.05, 0.1, 0.2, 0.5, 1] as const;

/** Default order quantity in lots (when contractSize > 1) or units. */
export function defaultOrderQty(_price: number, _contractSize = 1): number {
  return 0.01;
}

export function orderQtyStep(price: number, contractSize = 1): number {
  if (contractSize >= 100) return 0.01;
  return qtyStepForPrice(price);
}

/** Price step used for rounding order prices without destroying pip precision. */
export function getOrderPriceStep(symbol: string, marketType: MarketType, tickSize: number): number {
  const pip = getPipSize(symbol, marketType, tickSize);
  if (Number.isFinite(tickSize) && tickSize > 0) return Math.min(tickSize, pip);
  return pip;
}

export interface ChartOrder {
  id: string;
  symbol: string;
  side: OrderSide;
  kind: OrderKind;
  orderTypeLabel: string;
  entryPrice: number;
  qty: number;
  tpPrice: number | null;
  slPrice: number | null;
  leverage: number;
  status: LiveOrderStatus;
  createdAt: number;
  updatedAt?: number;
  filledAt?: number | null;
  contractSize?: number;
  margin?: number;
  placedBid?: number;
  placedAsk?: number;
  placedLast?: number;
  accountId?: string | null;
  remoteOrderId?: string | null;
  /** True when the SMC strategy opened the ticket. */
  algo?: boolean;
  strategyId?: string | null;
  strategyLabel?: string | null;
}

export function formatOrderSource(order: Pick<ChartOrder, "algo" | "strategyLabel">): string {
  if (!order.algo) return "Manual";
  return order.strategyLabel ? `Algo · ${order.strategyLabel}` : "Algo";
}

export function chartOrderLabel(order: Pick<ChartOrder, "orderTypeLabel" | "algo" | "strategyLabel">): string {
  if (!order.algo) return order.orderTypeLabel;
  return order.strategyLabel ? `Algo · ${order.strategyLabel}` : `Algo · ${order.orderTypeLabel}`;
}

/** Older tickets used `active` for a live position. That value now reads as `open`. */
export function normalizeLiveStatus(status: string | null | undefined): LiveOrderStatus {
  if (status === "pending") return "pending";
  if (status === "filled") return "filled";
  return "open";
}

export function isPendingStatus(status: string | null | undefined): boolean {
  return status === "pending";
}

export function isOpenPositionStatus(status: string | null | undefined): boolean {
  return status === "open" || status === "filled" || status === "active";
}

export function formatOrderStatus(status: string | null | undefined): string {
  if (status === "pending") return "Pending";
  if (status === "filled") return "Filled";
  if (status === "closed") return "Closed";
  if (status === "cancelled") return "Cancelled";
  return "Open";
}

export type CloseReason = "tp" | "sl" | "manual" | "strategy";

export interface ClosedChartOrder extends Omit<ChartOrder, "status"> {
  status: "closed";
  closePrice: number;
  closeReason: CloseReason;
  closedAt: number;
  pnl: number;
}

export interface CancelledChartOrder extends Omit<ChartOrder, "status"> {
  status: "cancelled";
  cancelledAt: number;
}

export type PriceAlertDirection = "above" | "below";

export interface PriceAlert {
  id: string;
  symbol: string;
  price: number;
  createdAt: number;
  triggeredAt: number | null;
  note?: string;
  enabled?: boolean;
  direction?: PriceAlertDirection;
}

/** Paper-account starting cash used by the positions blotter. */
export const PAPER_STARTING_BALANCE = 10_000;

export interface PaperAccount {
  balance: number;
  equity: number;
  margin: number;
  freeMargin: number;
  marginLevel: number | null;
  totalPnl: number;
}

export interface OrderLedgerSnapshot {
  orders: ChartOrder[];
  history: ClosedChartOrder[];
  cancelled: CancelledChartOrder[];
  priceAlerts: PriceAlert[];
  defaultLeverage: number;
  pillDisplay: PillDisplayMode;
  showZoneFill: boolean;
  zoneBox?: { leftRatio: number; rightRatio: number } | null;
}

export interface OrderDraft {
  side: OrderSide;
  kind: OrderKind;
  triggerMode: TriggerInputMode;
  entryPrice: number;
  qty: number;
  tpslEnabled: boolean;
  targetMode: TargetInputMode;
  tpPrice: number | null;
  slPrice: number | null;
  leverage: number;
  showDetails: boolean;
}

/** Round an arbitrary price onto the chart tick grid while stripping float drift. */
export function roundOrderPrice(price: number, tickSize: number): number {
  if (!Number.isFinite(price)) return 0;
  const safeTick = Number.isFinite(tickSize) && tickSize > 0 ? tickSize : 0.01;
  const rounded = roundToTick(Math.max(safeTick, price), safeTick);
  return rounded > 0 ? rounded : safeTick;
}

/** Determine Limit vs Stop for a pending order relative to the current market price. */
export function resolvePendingOrderType(side: OrderSide, entryPrice: number, refPrice: number): PendingOrderType {
  if (side === "buy") {
    return entryPrice <= refPrice ? "Buy Limit" : "Buy Stop";
  }
  return entryPrice >= refPrice ? "Sell Limit" : "Sell Stop";
}

export function getOrderTypeLabel(kind: OrderKind, side: OrderSide, entryPrice: number, refPrice: number): string {
  if (kind === "market") return side === "buy" ? "Market Buy" : "Market Sell";
  return resolvePendingOrderType(side, entryPrice, refPrice);
}

function marketMark(bid: number, ask: number, lastPrice: number): number {
  if (lastPrice > 0) return lastPrice;
  if (bid > 0 && ask > 0) return (bid + ask) / 2;
  return bid > 0 ? bid : ask;
}

/** True when live price has reached a pending Limit or Stop trigger. */
export function pendingOrderTriggered(
  order: Pick<ChartOrder, "side" | "entryPrice" | "orderTypeLabel">,
  bid: number,
  ask: number,
  lastPrice: number
): boolean {
  const mark = marketMark(bid, ask, lastPrice);
  if (!(mark > 0) || !(order.entryPrice > 0)) return false;
  if (order.orderTypeLabel === "Buy Limit" || (order.side === "buy" && order.orderTypeLabel !== "Buy Stop")) {
    return mark <= order.entryPrice;
  }
  if (order.orderTypeLabel === "Buy Stop") return mark >= order.entryPrice;
  if (order.orderTypeLabel === "Sell Limit" || (order.side === "sell" && order.orderTypeLabel !== "Sell Stop")) {
    return mark >= order.entryPrice;
  }
  return mark <= order.entryPrice;
}

export type OrderExitCandle = { high: number; low: number; openTime: number };

function exitMarks(
  side: OrderSide,
  bid: number,
  ask: number,
  lastPrice: number,
  candle?: OrderExitCandle | null,
  filledAt?: number | null
): number[] {
  const marks = [lastPrice, side === "buy" ? bid : ask, marketMark(bid, ask, lastPrice)].filter((price) => price > 0);
  if (candle && (filledAt == null || filledAt < candle.openTime)) {
    if (candle.low > 0) marks.push(candle.low);
    if (candle.high > 0) marks.push(candle.high);
  }
  return marks;
}

/** Which protective leg live price has reached, if any. Stop loss wins when both are touched. */
export function orderExitHit(
  order: Pick<ChartOrder, "side" | "tpPrice" | "slPrice">,
  bid: number,
  ask: number,
  lastPrice: number,
  candle?: OrderExitCandle | null,
  filledAt?: number | null
): "tp" | "sl" | null {
  const marks = exitMarks(order.side, bid, ask, lastPrice, candle, filledAt);
  if (!marks.length) return null;
  if (order.slPrice && order.slPrice > 0) {
    const slHit = marks.some((mark) => (order.side === "buy" ? mark <= order.slPrice! : mark >= order.slPrice!));
    if (slHit) return "sl";
  }
  if (order.tpPrice && order.tpPrice > 0) {
    const tpHit = marks.some((mark) => (order.side === "buy" ? mark >= order.tpPrice! : mark <= order.tpPrice!));
    if (tpHit) return "tp";
  }
  return null;
}

/** Effective execution/entry price. Market orders fill at the current last price. Pending uses the trigger. */
export function effectiveEntryPrice(
  draft: Pick<OrderDraft, "kind" | "side" | "entryPrice">,
  bid: number,
  ask: number,
  lastPrice: number
): number {
  if (draft.kind === "pending" && draft.entryPrice > 0) return draft.entryPrice;
  if (lastPrice > 0) return lastPrice;
  if (draft.side === "buy") return ask > 0 ? ask : draft.entryPrice;
  return bid > 0 ? bid : draft.entryPrice;
}

/** Signed PnL in quote currency (USD) for an exit price relative to entry. */
export function computeOrderPnl(
  side: OrderSide,
  entryPrice: number,
  exitPrice: number,
  qty: number,
  contractSize = 1
): number {
  const units = orderUnits(qty, contractSize);
  if (!(entryPrice > 0) || !(exitPrice > 0) || !(units > 0)) return 0;
  return side === "buy" ? (exitPrice - entryPrice) * units : (entryPrice - exitPrice) * units;
}

export interface RiskRewardSummary {
  tpPnl: number | null;
  slPnl: number | null;
  rr: number | null;
}

export function computeOrderRiskReward(
  side: OrderSide,
  entryPrice: number,
  tpPrice: number | null,
  slPrice: number | null,
  qty: number,
  contractSize = 1
): RiskRewardSummary {
  const tpPnl = tpPrice && tpPrice > 0 ? computeOrderPnl(side, entryPrice, tpPrice, qty, contractSize) : null;
  const slPnl = slPrice && slPrice > 0 ? computeOrderPnl(side, entryPrice, slPrice, qty, contractSize) : null;
  let rr: number | null = null;
  if (tpPnl !== null && slPnl !== null && tpPnl > 0 && slPnl < 0) {
    rr = tpPnl / Math.abs(slPnl);
  }
  return { tpPnl, slPnl, rr };
}

/** Sum SL USD, target USD, and combined R:R across open trades. Missing legs are skipped. */
export function sumOpenPositionRisk(
  orders: Array<Pick<ChartOrder, "symbol" | "side" | "entryPrice" | "tpPrice" | "slPrice" | "qty">>,
  contractSizeFor: (symbol: string) => number
): RiskRewardSummary {
  let slPnl = 0;
  let tpPnl = 0;
  let hasSl = false;
  let hasTp = false;
  for (const order of orders) {
    const row = computeOrderRiskReward(
      order.side,
      order.entryPrice,
      order.tpPrice,
      order.slPrice,
      order.qty,
      contractSizeFor(order.symbol)
    );
    if (row.slPnl !== null) {
      slPnl += row.slPnl;
      hasSl = true;
    }
    if (row.tpPnl !== null) {
      tpPnl += row.tpPnl;
      hasTp = true;
    }
  }
  const totalSl = hasSl ? slPnl : null;
  const totalTp = hasTp ? tpPnl : null;
  let rr: number | null = null;
  if (totalTp !== null && totalSl !== null && totalTp > 0 && totalSl < 0) {
    rr = totalTp / Math.abs(totalSl);
  }
  return { tpPnl: totalTp, slPnl: totalSl, rr };
}

export function computeOrderMargin(entryPrice: number, qty: number, leverage: number, contractSize = 1): number {
  const units = orderUnits(qty, contractSize);
  if (!(entryPrice > 0) || !(units > 0)) return 0;
  return (entryPrice * units) / Math.max(1, leverage);
}

/** Bid for a buy exit, ask for a sell exit, falling back to last. */
export function exitMarkPrice(side: OrderSide, bid: number, ask: number, lastPrice: number): number {
  if (side === "buy") return bid > 0 ? bid : lastPrice;
  return ask > 0 ? ask : lastPrice;
}

/** Close a filled trade at the protective level that was touched. */
export function protectiveClosePrice(order: Pick<ChartOrder, "tpPrice" | "slPrice">, reason: "tp" | "sl"): number {
  const price = reason === "tp" ? order.tpPrice : order.slPrice;
  return price && price > 0 ? price : 0;
}

export function closeChartOrder(
  order: ChartOrder,
  closePrice: number,
  reason: CloseReason,
  contractSize = 1,
  closedAt = Date.now()
): ClosedChartOrder {
  return {
    ...order,
    status: "closed",
    closePrice,
    closeReason: reason,
    closedAt,
    pnl: computeOrderPnl(order.side, order.entryPrice, closePrice, order.qty, contractSize),
  };
}

export function computePaperAccount(
  realizedPnl: number,
  unrealizedPnl: number,
  margin: number,
  startingBalance = PAPER_STARTING_BALANCE
): PaperAccount {
  const balance = startingBalance + realizedPnl;
  const equity = balance + unrealizedPnl;
  const freeMargin = equity - margin;
  return {
    balance,
    equity,
    margin,
    freeMargin,
    marginLevel: margin > 0 ? (equity / margin) * 100 : null,
    totalPnl: unrealizedPnl,
  };
}

/** True when last price crosses a resting price alert in the requested direction. */
export function priceAlertTriggered(
  alertPrice: number,
  lastPrice: number,
  previousPrice: number,
  direction?: PriceAlertDirection
): boolean {
  if (!(alertPrice > 0) || !(lastPrice > 0) || !(previousPrice > 0)) return false;
  const crossedUp = previousPrice < alertPrice && lastPrice >= alertPrice;
  const crossedDown = previousPrice > alertPrice && lastPrice <= alertPrice;
  if (direction === "above") return crossedUp;
  if (direction === "below") return crossedDown;
  return crossedUp || crossedDown;
}

/** Signed pip distance from `entryPrice` to `targetPrice`. */
export function priceToPips(targetPrice: number, entryPrice: number, pipSize: number): number {
  if (!(pipSize > 0)) return 0;
  return Math.round((targetPrice - entryPrice) / pipSize);
}

/** Value of a 1-pip move for `qty` lots/units (`qty × contractSize × pipSize`). */
export function computePipValue(qty: number, pipSize: number, contractSize = 1): number {
  const units = orderUnits(qty, contractSize);
  if (!(units > 0) || !(pipSize > 0)) return 0;
  return units * pipSize;
}

export function formatPipValue(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "$0.00";
  const digits = value < 0.01 ? 4 : value < 0.1 ? 3 : 2;
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** Step size for quantity controls scaled neatly to the asset's price magnitude. */
export function defaultQtyForPrice(price: number): number {
  if (!(price > 0)) return 0.1;
  if (price >= 10_000) return 0.1;
  if (price >= 1_000) return 0.2;
  if (price >= 100) return 1;
  if (price >= 10) return 10;
  if (price >= 1) return 50;
  return 100;
}

export function qtyStepForPrice(price: number): number {
  if (!(price > 0)) return 0.01;
  if (price >= 10_000) return 0.01;
  if (price >= 1_000) return 0.05;
  if (price >= 100) return 0.1;
  if (price >= 10) return 1;
  if (price >= 1) return 5;
  return 10;
}

export function qtyDecimals(qty: number): number {
  if (!Number.isFinite(qty)) return 2;
  if (qty >= 10) return 2;
  if (qty >= 1) return 2;
  if (qty >= 0.01) return 3;
  return 4;
}

export function formatOrderQty(qty: number): string {
  if (!Number.isFinite(qty) || qty <= 0) return "0";
  const text = qty.toFixed(qtyDecimals(qty));
  return text.replace(/\.?0+$/, "");
}

/** Volume shown in the positions blotter, always two decimals like 0.50. */
export function formatBlotterVolume(qty: number): string {
  if (!Number.isFinite(qty) || qty <= 0) return "0.00";
  return qty.toFixed(2);
}

/** Order-window price text. A whole number such as 49600 becomes 49600.00. */
export function formatOrderPriceInput(price: number, decimals: number): string {
  if (!Number.isFinite(price)) return "";
  const places = Math.max(2, Number.isFinite(decimals) ? Math.trunc(decimals) : 2);
  return price.toFixed(places);
}

export function formatBlotterMoney(value: number): string {
  if (!Number.isFinite(value)) return "$0.00";
  const abs = Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return value < 0 ? `-$${abs}` : `$${abs}`;
}

export function formatBlotterPnl(value: number): string {
  if (!Number.isFinite(value)) return "$0.00";
  const abs = Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (value < 0) return `-$${abs}`;
  if (value > 0) return `+$${abs}`;
  return `$${abs}`;
}

export function formatMarginLevel(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${Math.round(value).toLocaleString("en-US")}%`;
}

export function orderQuantityError(qty: number): string | null {
  if (!Number.isFinite(qty) || !(qty > 0)) return "Quantity must be greater than 0";
  return null;
}

export function orderTriggerError(price: number): string | null {
  if (!Number.isFinite(price) || !(price > 0)) return "Trigger price must be greater than 0";
  return null;
}

/** Empty take profit is allowed. A set price must sit on the profit side of entry. */
export function takeProfitError(side: OrderSide, entryPrice: number, tpPrice: number | null | undefined): string | null {
  if (tpPrice == null || tpPrice === 0) return null;
  if (!Number.isFinite(tpPrice) || !(tpPrice > 0)) return "Take profit must be greater than 0";
  if (!(entryPrice > 0)) return null;
  if (side === "buy" && !(tpPrice > entryPrice)) return "Buy take profit must be above the entry price";
  if (side === "sell" && !(tpPrice < entryPrice)) return "Sell take profit must be below the entry price";
  return null;
}

/** Empty stop loss is allowed. A set price must sit on the loss side of entry. */
export function stopLossError(side: OrderSide, entryPrice: number, slPrice: number | null | undefined): string | null {
  if (slPrice == null || slPrice === 0) return null;
  if (!Number.isFinite(slPrice) || !(slPrice > 0)) return "Stop loss must be greater than 0";
  if (!(entryPrice > 0)) return null;
  if (side === "buy" && !(slPrice < entryPrice)) return "Buy stop loss must be below the entry price";
  if (side === "sell" && !(slPrice > entryPrice)) return "Sell stop loss must be above the entry price";
  return null;
}

export function orderLevelsError(
  side: OrderSide,
  entryPrice: number,
  tpPrice: number | null | undefined,
  slPrice: number | null | undefined
): string | null {
  return takeProfitError(side, entryPrice, tpPrice) ?? stopLossError(side, entryPrice, slPrice);
}

/** First problem on the order ticket, or null when it can be placed. */
export function orderTicketError(input: {
  side: OrderSide;
  kind: OrderKind;
  entryPrice: number;
  qty: number;
  tpPrice: number | null;
  slPrice: number | null;
  tpslEnabled: boolean;
}): string | null {
  return (
    orderQuantityError(input.qty) ??
    (input.kind === "pending" ? orderTriggerError(input.entryPrice) : input.entryPrice > 0 ? null : "No live price") ??
    (input.tpslEnabled ? orderLevelsError(input.side, input.entryPrice, input.tpPrice, input.slPrice) : null)
  );
}

/**
 * Parse a blotter price field.
 * Empty input clears the leg. Grouped prices such as "49,000.0" stay numbers.
 * A non-empty value that is not a price returns undefined so the existing leg is kept.
 */
export function parseBlotterPrice(value: string): number | null | undefined {
  const trimmed = value.trim().replace(/[$,\s]/g, "");
  if (!trimmed) return null;
  const next = Number(trimmed);
  return Number.isFinite(next) && next > 0 ? next : undefined;
}

export function formatOrderUsd(value: number, signed = false): string {
  if (!Number.isFinite(value)) return "$0.00";
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (!signed) return `$${formatted}`;
  return value > 0 ? `+$${formatted}` : value < 0 ? `−$${formatted}` : `$${formatted}`;
}

export function formatOrderPillPnl(value: number, pips?: number | null, mode: PillDisplayMode = "usd"): string {
  if (mode === "pips" && pips !== undefined && pips !== null && Number.isFinite(pips)) {
    const pipSign = pips > 0 ? "+" : pips < 0 ? "−" : "";
    return `${pipSign}${Math.abs(pips)} pips`;
  }
  if (!Number.isFinite(value)) return "0.00 USD";
  const abs = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${abs} USD`;
}

/** Convert a TP/SL field value in `mode` to a pip-rounded target price. */
export function convertTargetInputToPrice(
  mode: TargetInputMode,
  rawValue: number,
  isTp: boolean,
  side: OrderSide,
  entryPrice: number,
  qty: number,
  pipSize: number,
  contractSize = 1
): number {
  if (!(entryPrice > 0) || !Number.isFinite(rawValue)) return entryPrice;
  const dir = side === "buy" ? (isTp ? 1 : -1) : isTp ? -1 : 1;
  const mag = Math.abs(rawValue);
  const units = orderUnits(qty, contractSize);
  let target = entryPrice;
  if (mode === "price") {
    target = rawValue;
  } else if (mode === "pips") {
    target = entryPrice + dir * mag * pipSize;
  } else if (mode === "usd") {
    if (units > 0) target = entryPrice + (dir * mag) / units;
  } else if (mode === "pct") {
    target = entryPrice * (1 + (dir * mag) / 100);
  }
  return roundOrderPrice(target, pipSize);
}

/** Display value for the TP/SL input box in the selected unit mode. */
export function convertPriceToTargetInput(
  mode: TargetInputMode,
  targetPrice: number,
  side: OrderSide,
  entryPrice: number,
  qty: number,
  pipSize: number,
  contractSize = 1
): number {
  if (!(entryPrice > 0) || !(targetPrice > 0)) return 0;
  if (mode === "price") return Number(targetPrice.toFixed(getTickDecimals(pipSize)));
  if (mode === "pips") return Math.abs(priceToPips(targetPrice, entryPrice, pipSize));
  if (mode === "usd") return Number(Math.abs(computeOrderPnl(side, entryPrice, targetPrice, qty, contractSize)).toFixed(2));
  const pct = (Math.abs(targetPrice - entryPrice) / entryPrice) * 100;
  return Number(pct.toFixed(2));
}

/** Create a clean default draft around the live price for immediate on-chart dragging. */
export function createDefaultDraft(
  refPrice: number,
  tickSize: number,
  side: OrderSide = "buy",
  leverage = 100,
  contractSize = 1
): OrderDraft {
  const safeTick = Number.isFinite(tickSize) && tickSize > 0 ? tickSize : 0.01;
  const safePrice = Number.isFinite(refPrice) && refPrice > 0 ? refPrice : safeTick * 100;
  const sign = side === "buy" ? 1 : -1;
  const entryOffsetTicks = Math.max(2, Math.round((safePrice * 0.002) / safeTick));
  const entryPrice = roundOrderPrice(safePrice - sign * entryOffsetTicks * safeTick, safeTick);
  return {
    side,
    kind: "pending",
    triggerMode: "price",
    entryPrice,
    qty: defaultOrderQty(safePrice, contractSize),
    tpslEnabled: true,
    targetMode: "price",
    tpPrice: null,
    slPrice: null,
    leverage,
    showDetails: true,
  };
}

/** Flip TP/SL cleanly to the opposite side of entry when the user switches Buy <-> Sell. */
export function flipDraftTargets(draft: OrderDraft, refPrice: number, tickSize: number, nextSide: OrderSide): OrderDraft {
  if (draft.side === nextSide) return draft;
  const sign = nextSide === "buy" ? 1 : -1;
  const safeTick = Number.isFinite(tickSize) && tickSize > 0 ? tickSize : 0.01;
  const entryRef = draft.kind === "pending" ? draft.entryPrice : refPrice;
  const tpDist = draft.tpPrice ? Math.max(safeTick * 4, Math.abs(draft.tpPrice - entryRef)) : Math.max(safeTick * 6, entryRef * 0.008);
  const slDist = draft.slPrice ? Math.max(safeTick * 2, Math.abs(draft.slPrice - entryRef)) : Math.max(safeTick * 3, entryRef * 0.003);
  const nextEntry =
    draft.kind === "pending"
      ? roundOrderPrice(refPrice - sign * Math.max(safeTick * 2, Math.abs(refPrice - draft.entryPrice)), safeTick)
      : draft.entryPrice;
  const base = draft.kind === "pending" ? nextEntry : refPrice;
  return {
    ...draft,
    side: nextSide,
    entryPrice: nextEntry,
    tpPrice: draft.tpPrice ? roundOrderPrice(base + sign * tpDist, safeTick) : null,
    slPrice: draft.slPrice ? roundOrderPrice(base - sign * slDist, safeTick) : null,
  };
}
