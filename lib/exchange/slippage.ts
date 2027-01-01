import type { OrderSide } from "@/lib/engine/chartOrders";

export type SlippageUnit = "pips" | "points";

export function parseSlippageUnit(value: unknown): SlippageUnit {
  return value === "points" ? "points" : "pips";
}

/** Pips use the symbol pip size. Points are one tenth of a pip. */
export function getSlippageUnitSize(unit: SlippageUnit, pipSize: number): number {
  const pip = pipSize > 0 ? pipSize : 0.01;
  return unit === "points" ? pip / 10 : pip;
}

/** Shift a price by signed slippage. Buy adds, sell subtracts. +10 and -1 are both valid. */
export function slipPrice(
  price: number | null | undefined,
  side: OrderSide,
  slippagePips: number,
  pipSize: number
): number | null {
  if (price == null || !(price > 0)) return price ?? null;
  if (!Number.isFinite(slippagePips) || slippagePips === 0) return price;
  if (!(pipSize > 0)) return price;
  const delta = slippagePips * pipSize;
  return side === "buy" ? price + delta : price - delta;
}

export function slipQuote(
  side: OrderSide,
  bid: number,
  ask: number,
  lastPrice: number,
  slippagePips: number,
  pipSize: number
): { bid: number; ask: number; lastPrice: number } {
  return {
    bid: slipPrice(bid, side, slippagePips, pipSize) ?? bid,
    ask: slipPrice(ask, side, slippagePips, pipSize) ?? ask,
    lastPrice: slipPrice(lastPrice, side, slippagePips, pipSize) ?? lastPrice,
  };
}

export function formatSlippagePips(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "0";
  const abs = Math.abs(value);
  const text = Number.isInteger(abs) ? String(abs) : String(abs);
  return value > 0 ? `+${text}` : `−${text}`;
}

export function formatSlippageSelection(value: number, unit: SlippageUnit): string {
  const amount = Number.isFinite(value) ? value : 0;
  const unitLabel = unit === "points" ? "Points" : "Pips";
  return `${unitLabel} selected ${formatSlippagePips(amount)}`;
}
