// Pure candlestick appearance settings and sanitization helpers (shared by UI store and canvas renderer).

export interface CandlestickStyle {
  /** Bullish candle body colour (#rrggbb), or null for theme buy colour. */
  upColor: string | null;
  /** Bearish candle body colour (#rrggbb), or null for theme sell colour. */
  downColor: string | null;
  /** Bullish wick colour (#rrggbb), or null to match bullish body colour. */
  wickUpColor: string | null;
  /** Bearish wick colour (#rrggbb), or null to match bearish body colour. */
  wickDownColor: string | null;
  /** Render bullish candles as hollow outlined bodies. */
  hollowBull: boolean;
  /** Show high/low wicks. */
  showWicks: boolean;
  /** Body width percentage of column width (20..95). */
  widthPct: number;
}

export const DEFAULT_CANDLE_STYLE: CandlestickStyle = {
  upColor: null,
  downColor: null,
  wickUpColor: null,
  wickDownColor: null,
  hollowBull: false,
  showWicks: true,
  widthPct: 64,
};

export const CANDLE_WIDTH_PRESETS = [40, 64, 80] as const;
export const CANDLE_WIDTH_LIMITS = { min: 20, max: 95 } as const;
export const CANDLE_STYLE_KEYS = [
  "upColor",
  "downColor",
  "wickUpColor",
  "wickDownColor",
  "hollowBull",
  "showWicks",
  "widthPct",
] as const satisfies readonly (keyof CandlestickStyle)[];

function sanitizeHex(value: unknown): string | null {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : null;
}

export function clampCandleWidthPct(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_CANDLE_STYLE.widthPct;
  return Math.min(CANDLE_WIDTH_LIMITS.max, Math.max(CANDLE_WIDTH_LIMITS.min, Math.round(value)));
}

export function sanitizeCandleStyle(saved: unknown): CandlestickStyle {
  const raw = (saved ?? {}) as Partial<Record<keyof CandlestickStyle, unknown>>;
  return {
    upColor: sanitizeHex(raw.upColor),
    downColor: sanitizeHex(raw.downColor),
    wickUpColor: sanitizeHex(raw.wickUpColor),
    wickDownColor: sanitizeHex(raw.wickDownColor),
    hollowBull: typeof raw.hollowBull === "boolean" ? raw.hollowBull : DEFAULT_CANDLE_STYLE.hollowBull,
    showWicks: typeof raw.showWicks === "boolean" ? raw.showWicks : DEFAULT_CANDLE_STYLE.showWicks,
    widthPct: clampCandleWidthPct(raw.widthPct),
  };
}

export function sameCandleStyle(a: CandlestickStyle, b: CandlestickStyle): boolean {
  return CANDLE_STYLE_KEYS.every((key) => a[key] === b[key]);
}
