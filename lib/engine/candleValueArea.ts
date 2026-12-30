// Per-candle Value Area computation and settings helpers.

import type { FootprintCandle } from "@/lib/types/market";

export interface CandleValueArea {
  poc: number;
  vah: number;
  val: number;
}

export type CandleVaBorderStyle = "solid" | "dashed" | "dotted" | "none";

export interface CandleValueAreaOptions {
  enabled: boolean;
  /** Value area percentage in 10..99 (default 70). */
  pct: number;
  /** Hex colour "#rrggbb", or null to use the theme POC colour. */
  color: string | null;
  /** Fill opacity in 0..1 (default 0.18). */
  opacity: number;
  /** Border line style around each candle's VAH / VAL band. */
  borderStyle: CandleVaBorderStyle;
  /** Border stroke width in pixels (1..4). */
  borderWidth: number;
  /** Border hex colour "#rrggbb", or null to match the fill colour. */
  borderColor: string | null;
  /** Border opacity in 0..1 (default 0.55). */
  borderOpacity: number;
}

export const DEFAULT_CANDLE_VA: CandleValueAreaOptions = {
  enabled: true,
  pct: 70,
  color: "#4f8cff",
  opacity: 0.18,
  borderStyle: "solid",
  borderWidth: 1,
  borderColor: null,
  borderOpacity: 0.55,
};

export const CANDLE_VA_PCT_PRESETS = [60, 70, 80] as const;
export const CANDLE_VA_PCT_LIMITS = { min: 10, max: 99, step: 1 } as const;
export const CANDLE_VA_OPACITY_LIMITS = { min: 0, max: 1, step: 0.05 } as const;
export const CANDLE_VA_BORDER_STYLES = ["solid", "dashed", "dotted", "none"] as const;
export const CANDLE_VA_BORDER_WIDTHS = [1, 2, 3, 4] as const;
export const CANDLE_VA_KEYS = [
  "enabled",
  "pct",
  "color",
  "opacity",
  "borderStyle",
  "borderWidth",
  "borderColor",
  "borderOpacity",
] as const satisfies readonly (keyof CandleValueAreaOptions)[];

const BORDER_STYLE_SET = new Set<string>(CANDLE_VA_BORDER_STYLES);

function sanitizeHexColor(value: unknown): string | null {
  if (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value)) return value;
  return null;
}

export function clampCandleVaPct(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_CANDLE_VA.pct;
  return Math.min(CANDLE_VA_PCT_LIMITS.max, Math.max(CANDLE_VA_PCT_LIMITS.min, Math.round(value)));
}

export function clampCandleVaOpacity(value: unknown, fallback = DEFAULT_CANDLE_VA.opacity): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const snapped = Math.round(value / CANDLE_VA_OPACITY_LIMITS.step) * CANDLE_VA_OPACITY_LIMITS.step;
  return Math.min(CANDLE_VA_OPACITY_LIMITS.max, Math.max(CANDLE_VA_OPACITY_LIMITS.min, Number(snapped.toFixed(2))));
}

export function clampCandleVaBorderWidth(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_CANDLE_VA.borderWidth;
  return Math.min(4, Math.max(1, Math.round(value)));
}

export function sanitizeCandleVa(saved: unknown): CandleValueAreaOptions {
  const raw = (saved ?? {}) as Partial<Record<keyof CandleValueAreaOptions, unknown>>;
  return {
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : DEFAULT_CANDLE_VA.enabled,
    pct: clampCandleVaPct(raw.pct),
    color: raw.color === null ? null : (sanitizeHexColor(raw.color) ?? DEFAULT_CANDLE_VA.color),
    opacity: clampCandleVaOpacity(raw.opacity),
    borderStyle:
      typeof raw.borderStyle === "string" && BORDER_STYLE_SET.has(raw.borderStyle)
        ? (raw.borderStyle as CandleVaBorderStyle)
        : DEFAULT_CANDLE_VA.borderStyle,
    borderWidth: clampCandleVaBorderWidth(raw.borderWidth),
    borderColor: raw.borderColor === null ? null : sanitizeHexColor(raw.borderColor),
    borderOpacity: clampCandleVaOpacity(raw.borderOpacity, DEFAULT_CANDLE_VA.borderOpacity),
  };
}

export function sameCandleVaOptions(a: CandleValueAreaOptions, b: CandleValueAreaOptions): boolean {
  return CANDLE_VA_KEYS.every((key) => a[key] === b[key]);
}

/**
 * Compute POC, VAH, and VAL for one footprint candle by expanding outward from
 * the highest-volume price level until `pct`% of the candle's volume is covered.
 */
export function computeCandleValueArea(candle: FootprintCandle, pct = DEFAULT_CANDLE_VA.pct): CandleValueArea | null {
  if (candle.ohlcOnly) return null;
  const prices = candle.sortedPrices;
  if (!prices.length) return null;

  let totalVol = 0;
  let pocIdx = 0;
  let pocVol = -1;
  const vols = new Array<number>(prices.length);
  for (let i = 0; i < prices.length; i++) {
    const v = candle.levels.get(prices[i])?.totalVolume ?? 0;
    vols[i] = v;
    totalVol += v;
    if (v > pocVol) {
      pocVol = v;
      pocIdx = i;
    }
  }
  if (!(totalVol > 0) || !(pocVol > 0)) return null;

  const target = totalVol * (clampCandleVaPct(pct) / 100);
  let lo = pocIdx;
  let hi = pocIdx;
  let accumulated = pocVol;
  while (accumulated < target && (hi < prices.length - 1 || lo > 0)) {
    const nextHi = hi < prices.length - 1 ? vols[hi + 1] : 0;
    const nextLo = lo > 0 ? vols[lo - 1] : 0;
    if (nextHi >= nextLo && hi < prices.length - 1) {
      hi++;
      accumulated += nextHi;
    } else if (lo > 0) {
      lo--;
      accumulated += nextLo;
    } else {
      break;
    }
  }

  return {
    poc: prices[pocIdx],
    vah: prices[hi],
    val: prices[lo],
  };
}
