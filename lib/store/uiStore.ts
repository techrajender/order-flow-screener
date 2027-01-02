import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { applyTheme, type Theme } from "@/lib/theme";
import type { HeatmapSettings, MarketType, PanelVisibility, Timeframe, ToolProfile, VenueSelection } from "@/lib/types/market";
import type { SurfaceKind } from "@/lib/engine/surfaces";
import { FACTORY_DEFAULT_EXCHANGE, sanitizeDefaultExchange, type DefaultExchange } from "@/lib/config/defaultExchange";
import {
  addWatchlistSymbol,
  DEFAULT_WATCHLIST,
  removeWatchlistSymbol,
  sanitizeWatchlist,
  type WatchlistMap,
  type WatchlistTab,
} from "@/lib/watchlist/watchlist";
import { DEFAULT_CHART_CANDLES, sanitizeHistoryCandles, setChartCandleLimit, type HistoryCandleLimit } from "@/lib/engine/ohlcHistory";
import {
  DEFAULT_CANDLE_STYLE,
  clampCandleWidthPct,
  sameCandleStyle,
  sanitizeCandleStyle,
  type CandlestickStyle,
} from "@/lib/engine/candleStyle";
import {
  createPairLayout,
  createSingleLayout,
  closeLeaf,
  deriveTopSplitMode,
  findLeaf,
  firstLeaf,
  listLeaves,
  sanitizeChartLayout,
  splitLeaf,
  updateLeaf,
  updateSplitRatio,
  type ChartLayoutNode,
  type ChartLeafNode,
  type ChartPaneView,
  type SplitDirection,
} from "@/lib/engine/chartLayout";
import {
  DEFAULT_SMC_SETTINGS,
  normalizeSmcSettings,
  sameSmcSettings,
  smcPresetPatch,
  type SmcPresetId,
  type SmcSettings,
} from "@/lib/engine/smc";
import {
  DEFAULT_ABSORPTION,
  clampAbsorptionField,
  sameAbsorptionOptions,
  sanitizeAbsorption,
  type AbsorptionOptions,
} from "@/lib/engine/microstructure";
import {
  DEFAULT_IMBALANCE,
  DEFAULT_SR_STYLE,
  ZONE_BORDER_STYLES,
  clampImbalanceMinVolume,
  clampZoneBorderWidth,
  clampZoneOpacity,
  sameImbalanceOptions,
  sameSupportResistanceStyle,
  sanitizeImbalance,
  sanitizeSupportResistanceStyle,
  type ImbalanceOptions,
  type SupportResistanceStyle,
  type ZoneBorderStyle,
} from "@/lib/engine/imbalance";
import {
  DEFAULT_CANDLE_VA,
  CANDLE_VA_BORDER_COLOR_MODES,
  CANDLE_VA_BORDER_STYLES,
  CANDLE_VA_COLOR_MODES,
  clampCandleVaBorderWidth,
  clampCandleVaOpacity,
  clampCandleVaPct,
  sameCandleVaOptions,
  sanitizeCandleVa,
  type CandleVaBorderColorMode,
  type CandleVaBorderStyle,
  type CandleVaColorMode,
  type CandleValueAreaOptions,
} from "@/lib/engine/candleValueArea";
import {
  DEFAULT_CHART_WATERMARK,
  sanitizeChartWatermark,
  type ChartWatermarkSettings,
} from "@/lib/engine/chartWatermark";

/** The terminal workspace, or the full-window 3D surfaces view. */
export type AppView = "terminal" | "surfaces";

// Workspace presets. Each profile is a starting layout; panels stay
// individually toggleable from the Panels menu.
export const PROFILE_PANELS: Record<ToolProfile, PanelVisibility> = {
  "order-flow": {
    footprint: true, volumeProfile: true, heatmap: false, watchlist: true, orderBook: true, obi: true,
    timeSales: true, cvd: true, volumeZ: true, volatility: false, depthOfMarket: false,
    liquidations: true, openInterest: true, venues: false,
  },
  liquidity: {
    footprint: true, volumeProfile: true, heatmap: true, watchlist: true, orderBook: true, obi: true,
    timeSales: false, cvd: false, volumeZ: false, volatility: false, depthOfMarket: true,
    liquidations: true, openInterest: false, venues: true,
  },
  volatility: {
    footprint: true, volumeProfile: true, heatmap: false, watchlist: true, orderBook: false, obi: false,
    timeSales: true, cvd: false, volumeZ: true, volatility: true, depthOfMarket: false,
    liquidations: false, openInterest: true, venues: false,
  },
};

export type FootprintMode = "bidask" | "delta" | "deltachange" | "volume";
/** Cluster: equal-width cells. Profile: cell width follows volume, as a histogram inside the candle. */
export type FootprintView = "cluster" | "profile" | "candle";
export type ChartSplitMode = "off" | "side" | "stack";
export type ChartTextSize = "small" | "medium" | "large";
export const TEXT_MIN_SIZES = [6, 7, 8, 9] as const;
export const TEXT_MAX_SIZES = [14, 18, 22, 28] as const;
export type ChartTextMinSize = (typeof TEXT_MIN_SIZES)[number];
export type ChartTextMaxSize = (typeof TEXT_MAX_SIZES)[number];

/** Cumulative delta: the selected market alone, or spot and perps split. */
export type CvdView = "market" | "spotPerp";
/** Liquidations: realised forced closes over time, or estimated levels by price. */
export type LiquidationView = "timeline" | "heatmap";

export interface IndicatorSettings {
  vwap: boolean;
  vwapBands: boolean; // ±1σ and ±2σ volume-weighted bands
  vwapColor: string | null; // null = theme colour
  sessionPoc: boolean;
  valueArea: boolean;
  valueAreaPct: number; // 0.6 | 0.7 | 0.8
  sessionHighLow: boolean;
  pocColor: string | null;
  imbalances: boolean;
  imbalanceRatio: number; // ask/bid (or bid/ask) multiple, 1.5–100
  stackedImbalances: boolean;
  stackedLevels: number; // 2..5
  supportResistance: boolean; // stacked-imbalance zones drawn until price breaks them
  candlePoc: boolean;
  candlePocColor: string | null; // null = dark blue default
  ohlcStrip: boolean;
  summaryRows: boolean;
  deltaChange: boolean; // candle delta minus the previous candle, under each column
  candleFooter: boolean; // Delta / Cum Δ above and Total Sell / Buy below each candle (Cluster & Profile)
  lastPrice: boolean;
  backgroundGrid: boolean; // small boxes behind the footprint
  scaleTextWithZoom: boolean; // cell and label fonts follow candle size
  textSize: ChartTextSize;
  textMinSize: ChartTextMinSize;
  textMaxSize: ChartTextMaxSize;
  liquidations: boolean; // liquidation bubbles on the footprint (perpetuals)
  liquidationMaxAgeSec: number; // legacy shared liquidation hide timer (0 = always show)
  longLiquidationMaxAgeSec: number; // seconds before long liquidation bubbles disappear (0 = always show)
  shortLiquidationMaxAgeSec: number; // seconds before short liquidation bubbles disappear (0 = always show)
  bigTrades: boolean; // big-print bubbles on the footprint
  bigTradeRatio: number; // 5 | 10 | 20 | 50 × the session average print
  bigTradeMaxAgeSec: number; // seconds before big-print bubbles disappear (0 = always show)
  venueBadges: boolean; // exchange logo on each bubble when several venues are aggregated
  absorption: boolean; // absorption markers on the footprint
  absorptionMaxAgeSec: number; // seconds before absorption markers disappear (0 = always show)
  icebergs: boolean; // iceberg markers on the footprint
  icebergMaxAgeSec: number; // seconds before iceberg markers disappear (0 = always show)
  priorDay: boolean; // previous UTC day's POC / VAH / VAL / VWAP
  nakedPocs: boolean; // untested POCs of earlier days
}

export const DEFAULT_INDICATORS: IndicatorSettings = {
  vwap: true,
  vwapBands: false,
  vwapColor: null,
  sessionPoc: true,
  valueArea: true,
  valueAreaPct: 0.7,
  sessionHighLow: false,
  pocColor: null,
  imbalances: true,
  imbalanceRatio: 3,
  stackedImbalances: true,
  stackedLevels: 3,
  supportResistance: true,
  candlePoc: true,
  candlePocColor: "#1e40af",
  ohlcStrip: true,
  summaryRows: true,
  deltaChange: true,
  candleFooter: true,
  lastPrice: true,
  backgroundGrid: true,
  scaleTextWithZoom: false,
  textSize: "medium",
  textMinSize: 7,
  textMaxSize: 22,
  liquidations: true,
  liquidationMaxAgeSec: 0,
  longLiquidationMaxAgeSec: 30,
  shortLiquidationMaxAgeSec: 30,
  bigTrades: true,
  bigTradeRatio: 10,
  bigTradeMaxAgeSec: 0,
  venueBadges: true,
  absorption: true,
  absorptionMaxAgeSec: 0,
  icebergs: true,
  icebergMaxAgeSec: 0,
  // Prior-session references are opt-in: they crowd the ladder on first load.
  priorDay: false,
  nakedPocs: false,
};

export const ORDER_FLOW_INDICATOR_KEYS = [
  "vwap", "vwapBands", "vwapColor",
  "sessionPoc", "valueArea", "valueAreaPct", "sessionHighLow", "pocColor",
  "imbalances", "imbalanceRatio", "stackedImbalances", "stackedLevels", "supportResistance",
  "candlePoc", "candlePocColor", "deltaChange",
  "liquidations", "liquidationMaxAgeSec", "longLiquidationMaxAgeSec", "shortLiquidationMaxAgeSec", "bigTrades", "bigTradeRatio", "bigTradeMaxAgeSec", "venueBadges",
  "absorption", "absorptionMaxAgeSec", "icebergs", "icebergMaxAgeSec",
  "priorDay", "nakedPocs",
] as const satisfies readonly (keyof IndicatorSettings)[];

export const CHART_INDICATOR_KEYS = [
  "ohlcStrip", "summaryRows", "candleFooter", "lastPrice", "backgroundGrid",
  "scaleTextWithZoom", "textSize", "textMinSize", "textMaxSize",
] as const satisfies readonly (keyof IndicatorSettings)[];

const INDICATOR_BOOL_KEYS = [
  "vwap", "vwapBands", "sessionPoc", "valueArea", "sessionHighLow", "imbalances",
  "stackedImbalances", "supportResistance", "candlePoc", "ohlcStrip", "summaryRows",
  "deltaChange", "candleFooter", "lastPrice", "backgroundGrid", "scaleTextWithZoom", "liquidations", "bigTrades", "venueBadges", "absorption", "icebergs",
  "priorDay", "nakedPocs",
] as const satisfies readonly (keyof IndicatorSettings)[];

const VALUE_AREA_PCTS = new Set([0.6, 0.7, 0.8]);
export const IMBALANCE_RATIO_MIN = 1.5;
export const IMBALANCE_RATIO_MAX = 100;
export const IMBALANCE_RATIO_STEP = 0.1;
export const IMBALANCE_RATIO_PRESETS = [3, 5, 10, 15] as const;
export const DEFAULT_CANDLE_POC_COLOR = "#1e40af";
const STACKED_LEVELS = new Set([2, 3, 4, 5]);
const BIG_TRADE_RATIOS = new Set([5, 10, 20, 50]);
export const BIG_TRADE_AGE_PRESETS = [0, 5, 10, 30, 60, 300] as const; // seconds (0 = always show)
export const BIG_TRADE_AGE_MIN = 0;
export const BIG_TRADE_AGE_MAX = 3600;

export function formatBubbleAge(seconds: number): string {
  if (seconds <= 0) return "Off";
  if (seconds >= 3600 && seconds % 3600 === 0) return `${seconds / 3600}h`;
  if (seconds >= 60 && seconds % 60 === 0) return `${seconds / 60}m`;
  return `${seconds}s`;
}
const TEXT_SIZES = new Set<ChartTextSize>(["small", "medium", "large"]);
const TEXT_MIN_SET = new Set<number>(TEXT_MIN_SIZES);
const TEXT_MAX_SET = new Set<number>(TEXT_MAX_SIZES);

function sanitizeColor(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value)) return value;
  return undefined;
}

/** Round to one decimal and keep the imbalance ratio inside the allowed range. */
export function clampImbalanceRatio(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_INDICATORS.imbalanceRatio;
  const rounded = Math.round(value * 10) / 10;
  return Math.min(IMBALANCE_RATIO_MAX, Math.max(IMBALANCE_RATIO_MIN, rounded));
}

/** Keep bubble auto-hide duration inside 0..3600 whole seconds (0 = never hide). */
export function clampBigTradeMaxAgeSec(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_INDICATORS.bigTradeMaxAgeSec;
  return Math.min(BIG_TRADE_AGE_MAX, Math.max(BIG_TRADE_AGE_MIN, Math.round(value)));
}

/** Keep every saved indicator the user chose; drop unknown or mistyped values. */
export function sanitizeIndicators(saved: unknown): IndicatorSettings {
  const raw = (saved ?? {}) as Partial<Record<keyof IndicatorSettings, unknown>>;
  const next: IndicatorSettings = { ...DEFAULT_INDICATORS };
  for (const key of INDICATOR_BOOL_KEYS) {
    if (typeof raw[key] === "boolean") next[key] = raw[key];
  }
  if (typeof raw.valueAreaPct === "number" && VALUE_AREA_PCTS.has(raw.valueAreaPct)) next.valueAreaPct = raw.valueAreaPct;
  if (typeof raw.imbalanceRatio === "number" && Number.isFinite(raw.imbalanceRatio)) {
    next.imbalanceRatio = clampImbalanceRatio(raw.imbalanceRatio);
  }
  if (typeof raw.stackedLevels === "number" && STACKED_LEVELS.has(raw.stackedLevels)) next.stackedLevels = raw.stackedLevels;
  if (typeof raw.bigTradeRatio === "number" && BIG_TRADE_RATIOS.has(raw.bigTradeRatio)) next.bigTradeRatio = raw.bigTradeRatio;
  if (typeof raw.bigTradeMaxAgeSec === "number" && Number.isFinite(raw.bigTradeMaxAgeSec)) {
    next.bigTradeMaxAgeSec = clampBigTradeMaxAgeSec(raw.bigTradeMaxAgeSec);
  }
  const hasLegacyAge = typeof raw.liquidationMaxAgeSec === "number" && Number.isFinite(raw.liquidationMaxAgeSec);
  if (hasLegacyAge) {
    next.liquidationMaxAgeSec = clampBigTradeMaxAgeSec(raw.liquidationMaxAgeSec as number);
  }
  const hasLongAge = typeof raw.longLiquidationMaxAgeSec === "number" && Number.isFinite(raw.longLiquidationMaxAgeSec);
  const hasShortAge = typeof raw.shortLiquidationMaxAgeSec === "number" && Number.isFinite(raw.shortLiquidationMaxAgeSec);
  next.longLiquidationMaxAgeSec = hasLongAge
    ? clampBigTradeMaxAgeSec(raw.longLiquidationMaxAgeSec as number)
    : hasLegacyAge
      ? next.liquidationMaxAgeSec
      : DEFAULT_INDICATORS.longLiquidationMaxAgeSec;
  next.shortLiquidationMaxAgeSec = hasShortAge
    ? clampBigTradeMaxAgeSec(raw.shortLiquidationMaxAgeSec as number)
    : hasLegacyAge
      ? next.liquidationMaxAgeSec
      : DEFAULT_INDICATORS.shortLiquidationMaxAgeSec;
  if (typeof raw.absorptionMaxAgeSec === "number" && Number.isFinite(raw.absorptionMaxAgeSec)) {
    next.absorptionMaxAgeSec = clampBigTradeMaxAgeSec(raw.absorptionMaxAgeSec);
  }
  if (typeof raw.icebergMaxAgeSec === "number" && Number.isFinite(raw.icebergMaxAgeSec)) {
    next.icebergMaxAgeSec = clampBigTradeMaxAgeSec(raw.icebergMaxAgeSec);
  }
  if (typeof raw.textSize === "string" && TEXT_SIZES.has(raw.textSize as ChartTextSize)) next.textSize = raw.textSize as ChartTextSize;
  if (typeof raw.textMinSize === "number" && TEXT_MIN_SET.has(raw.textMinSize)) next.textMinSize = raw.textMinSize as ChartTextMinSize;
  if (typeof raw.textMaxSize === "number" && TEXT_MAX_SET.has(raw.textMaxSize)) next.textMaxSize = raw.textMaxSize as ChartTextMaxSize;
  if (next.textMinSize > next.textMaxSize) {
    next.textMinSize = DEFAULT_INDICATORS.textMinSize;
    next.textMaxSize = DEFAULT_INDICATORS.textMaxSize;
  }
  const vwapColor = sanitizeColor(raw.vwapColor);
  if (vwapColor !== undefined) next.vwapColor = vwapColor;
  const pocColor = sanitizeColor(raw.pocColor);
  if (pocColor !== undefined) next.pocColor = pocColor;
  const candlePocColor = sanitizeColor(raw.candlePocColor);
  if (candlePocColor !== undefined) next.candlePocColor = candlePocColor ?? DEFAULT_CANDLE_POC_COLOR;
  return next;
}

export interface ScriptSettings {
  indicators: IndicatorSettings;
  absorption: AbsorptionOptions;
  imbalance: ImbalanceOptions;
  supportResistanceStyle: SupportResistanceStyle;
  candleValueArea: CandleValueAreaOptions;
  candleStyle: CandlestickStyle;
  smc: SmcSettings;
  historyCandles: HistoryCandleLimit;
}

export const DEFAULT_SCRIPT_KEY = "BTCUSDT";
const MAX_SAVED_SCRIPTS = 100;

export function normalizeScriptKey(symbol: string | null | undefined): string {
  const cleaned = (symbol ?? "").trim().toUpperCase();
  return cleaned || DEFAULT_SCRIPT_KEY;
}

function defaultScriptSettings(): ScriptSettings {
  return {
    indicators: { ...DEFAULT_INDICATORS },
    absorption: { ...DEFAULT_ABSORPTION },
    imbalance: { ...DEFAULT_IMBALANCE },
    supportResistanceStyle: { ...DEFAULT_SR_STYLE },
    candleValueArea: { ...DEFAULT_CANDLE_VA },
    candleStyle: { ...DEFAULT_CANDLE_STYLE },
    smc: { ...DEFAULT_SMC_SETTINGS },
    historyCandles: DEFAULT_CHART_CANDLES,
  };
}

function sanitizeScriptSettings(saved: unknown): ScriptSettings {
  const raw = (saved ?? {}) as Partial<ScriptSettings>;
  return {
    indicators: sanitizeIndicators(raw.indicators),
    absorption: sanitizeAbsorption(raw.absorption),
    imbalance: sanitizeImbalance(raw.imbalance),
    supportResistanceStyle: sanitizeSupportResistanceStyle(raw.supportResistanceStyle),
    candleValueArea: sanitizeCandleVa(raw.candleValueArea),
    candleStyle: sanitizeCandleStyle(raw.candleStyle),
    smc: normalizeSmcSettings(raw.smc),
    historyCandles: sanitizeHistoryCandles(raw.historyCandles),
  };
}

function sameScriptSettings(a: ScriptSettings, b: ScriptSettings): boolean {
  return (
    a.historyCandles === b.historyCandles &&
    sameAbsorptionOptions(a.absorption, b.absorption) &&
    sameImbalanceOptions(a.imbalance, b.imbalance) &&
    sameSupportResistanceStyle(a.supportResistanceStyle, b.supportResistanceStyle) &&
    sameCandleVaOptions(a.candleValueArea, b.candleValueArea) &&
    sameCandleStyle(a.candleStyle, b.candleStyle) &&
    sameSmcSettings(a.smc, b.smc) &&
    (Object.keys(DEFAULT_INDICATORS) as (keyof IndicatorSettings)[]).every(
      (key) => a.indicators[key] === b.indicators[key]
    )
  );
}

function sanitizePartialScriptSettings(
  saved: unknown,
  stripFactoryDefaults = false
): Partial<ScriptSettings> {
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
  const raw = saved as Partial<ScriptSettings>;
  const defaults = defaultScriptSettings();
  const out: Partial<ScriptSettings> = {};
  if (raw.indicators !== undefined && raw.indicators !== null) {
    const val = sanitizeIndicators(raw.indicators);
    if (
      !stripFactoryDefaults ||
      (Object.keys(DEFAULT_INDICATORS) as (keyof IndicatorSettings)[]).some((k) => val[k] !== defaults.indicators[k])
    ) {
      out.indicators = val;
    }
  }
  if (raw.absorption !== undefined && raw.absorption !== null) {
    const val = sanitizeAbsorption(raw.absorption);
    if (!stripFactoryDefaults || !sameAbsorptionOptions(val, defaults.absorption)) out.absorption = val;
  }
  if (raw.imbalance !== undefined && raw.imbalance !== null) {
    const val = sanitizeImbalance(raw.imbalance);
    if (!stripFactoryDefaults || !sameImbalanceOptions(val, defaults.imbalance)) out.imbalance = val;
  }
  if (raw.supportResistanceStyle !== undefined && raw.supportResistanceStyle !== null) {
    const val = sanitizeSupportResistanceStyle(raw.supportResistanceStyle);
    if (!stripFactoryDefaults || !sameSupportResistanceStyle(val, defaults.supportResistanceStyle)) {
      out.supportResistanceStyle = val;
    }
  }
  if (raw.candleValueArea !== undefined && raw.candleValueArea !== null) {
    const val = sanitizeCandleVa(raw.candleValueArea);
    if (!stripFactoryDefaults || !sameCandleVaOptions(val, defaults.candleValueArea)) out.candleValueArea = val;
  }
  if (raw.candleStyle !== undefined && raw.candleStyle !== null) {
    const val = sanitizeCandleStyle(raw.candleStyle);
    if (!stripFactoryDefaults || !sameCandleStyle(val, defaults.candleStyle)) out.candleStyle = val;
  }
  if (raw.smc !== undefined && raw.smc !== null) {
    const val = normalizeSmcSettings(raw.smc);
    if (!stripFactoryDefaults || !sameSmcSettings(val, defaults.smc)) out.smc = val;
  }
  if (raw.historyCandles !== undefined && raw.historyCandles !== null) {
    const val = sanitizeHistoryCandles(raw.historyCandles);
    if (!stripFactoryDefaults || val !== defaults.historyCandles) out.historyCandles = val;
  }
  return out;
}

function resolveScriptSettings(
  entry: Partial<ScriptSettings> | undefined,
  defaults: ScriptSettings
): ScriptSettings {
  return {
    indicators: entry?.indicators ? sanitizeIndicators(entry.indicators) : defaults.indicators,
    absorption: entry?.absorption ? sanitizeAbsorption(entry.absorption) : defaults.absorption,
    imbalance: entry?.imbalance ? sanitizeImbalance(entry.imbalance) : defaults.imbalance,
    supportResistanceStyle: entry?.supportResistanceStyle
      ? sanitizeSupportResistanceStyle(entry.supportResistanceStyle)
      : defaults.supportResistanceStyle,
    candleValueArea: entry?.candleValueArea
      ? sanitizeCandleVa(entry.candleValueArea)
      : defaults.candleValueArea,
    candleStyle: entry?.candleStyle ? sanitizeCandleStyle(entry.candleStyle) : defaults.candleStyle,
    smc: entry?.smc ? normalizeSmcSettings(entry.smc) : defaults.smc,
    historyCandles:
      entry?.historyCandles !== undefined
        ? sanitizeHistoryCandles(entry.historyCandles)
        : defaults.historyCandles,
  };
}

function sanitizeScriptSettingsMap(
  saved: unknown,
  stripFactoryDefaults = false
): Record<string, Partial<ScriptSettings>> {
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
  const entries = Object.entries(saved as Record<string, unknown>);
  const out: Record<string, Partial<ScriptSettings>> = {};
  let count = 0;
  for (const [rawKey, value] of entries) {
    if (count >= MAX_SAVED_SCRIPTS) break;
    const key = rawKey.trim().toUpperCase();
    if (!key || !value || typeof value !== "object") continue;
    const partial = sanitizePartialScriptSettings(value, stripFactoryDefaults);
    if (Object.keys(partial).length === 0) continue;
    out[key] = partial;
    count++;
  }
  return out;
}

function withScriptSnapshot(
  state: UIStore,
  patch: Partial<ScriptSettings>,
  updateDefaults = true
): Partial<UIStore> {
  const key = normalizeScriptKey(state.activeScript);
  const next: ScriptSettings = {
    indicators: patch.indicators ?? state.indicators,
    absorption: patch.absorption ?? state.absorption,
    imbalance: patch.imbalance ?? state.imbalance,
    supportResistanceStyle: patch.supportResistanceStyle ?? state.supportResistanceStyle,
    candleValueArea: patch.candleValueArea ?? state.candleValueArea,
    candleStyle: patch.candleStyle ?? state.candleStyle,
    smc: patch.smc ?? state.smc,
    historyCandles: patch.historyCandles ?? state.historyCandles,
  };
  const nextDefaults: ScriptSettings = updateDefaults
    ? { ...state.scriptDefaults, ...patch }
    : state.scriptDefaults;
  const nextMap: Record<string, Partial<ScriptSettings>> = { ...state.scriptSettings };
  // Keep only explicitly modified sections per script so enabling SMC or editing
  // another section on one script carries through to scripts that never overrode it.
  if (sameScriptSettings(next, defaultScriptSettings()) && sameScriptSettings(nextDefaults, defaultScriptSettings())) {
    delete nextMap[key];
  } else {
    if (!(key in nextMap) && Object.keys(nextMap).length >= MAX_SAVED_SCRIPTS) {
      const oldest = Object.keys(nextMap)[0];
      if (oldest) delete nextMap[oldest];
    }
    nextMap[key] = { ...(nextMap[key] ?? {}), ...patch };
  }
  return {
    ...next,
    activeScript: key,
    scriptDefaults: nextDefaults,
    scriptSettings: nextMap,
  };
}

const PANE_VIEW_LABEL: Record<ChartPaneView, string> = {
  cluster: "Cluster",
  profile: "Profile",
  candle: "Candles",
};

/** Returns the active split pane ID when in multi-pane mode and the leaf exists; else null (single-chart mode). */
export function getActivePaneId(state: Pick<UIStore, "chartLayout" | "activePaneId">): string | null {
  if (state.chartLayout.type !== "split") return null;
  if (state.activePaneId && findLeaf(state.chartLayout, state.activePaneId)) return state.activePaneId;
  return firstLeaf(state.chartLayout).id;
}

export function formatActivePaneLabel(state: Pick<UIStore, "chartLayout" | "activePaneId">): string | null {
  const paneId = getActivePaneId(state);
  if (!paneId) return null;
  const leaf = findLeaf(state.chartLayout, paneId);
  if (!leaf) return null;
  const view = PANE_VIEW_LABEL[leaf.view];
  return leaf.timeframe ? `${view} · ${leaf.timeframe}` : view;
}

export function selectPaneIndicators(state: Pick<UIStore, "indicators" | "paneSettings">, paneId?: string | null): IndicatorSettings {
  return (paneId ? state.paneSettings[paneId]?.indicators : undefined) ?? state.indicators;
}
export function selectPaneAbsorption(state: Pick<UIStore, "absorption" | "paneSettings">, paneId?: string | null): AbsorptionOptions {
  return (paneId ? state.paneSettings[paneId]?.absorption : undefined) ?? state.absorption;
}
export function selectPaneImbalance(state: Pick<UIStore, "imbalance" | "paneSettings">, paneId?: string | null): ImbalanceOptions {
  return (paneId ? state.paneSettings[paneId]?.imbalance : undefined) ?? state.imbalance;
}
export function selectPaneSrStyle(state: Pick<UIStore, "supportResistanceStyle" | "paneSettings">, paneId?: string | null): SupportResistanceStyle {
  return (paneId ? state.paneSettings[paneId]?.supportResistanceStyle : undefined) ?? state.supportResistanceStyle;
}
export function selectPaneCandleVa(state: Pick<UIStore, "candleValueArea" | "paneSettings">, paneId?: string | null): CandleValueAreaOptions {
  return (paneId ? state.paneSettings[paneId]?.candleValueArea : undefined) ?? state.candleValueArea;
}
export function selectPaneCandleStyle(state: Pick<UIStore, "candleStyle" | "paneSettings">, paneId?: string | null): CandlestickStyle {
  return (paneId ? state.paneSettings[paneId]?.candleStyle : undefined) ?? state.candleStyle;
}
export function selectPaneSmc(state: Pick<UIStore, "smc" | "paneSettings">, paneId?: string | null): SmcSettings {
  return (paneId ? state.paneSettings[paneId]?.smc : undefined) ?? state.smc;
}

function prunePaneSettings(
  layout: ChartLayoutNode,
  paneSettings: Record<string, Partial<ScriptSettings>>
): Record<string, Partial<ScriptSettings>> {
  if (layout.type === "leaf") return {};
  const liveIds = new Set(listLeaves(layout).map((l) => l.id));
  const out: Record<string, Partial<ScriptSettings>> = {};
  for (const [id, entry] of Object.entries(paneSettings)) {
    if (liveIds.has(id) && entry && Object.keys(entry).length > 0) out[id] = entry;
  }
  return out;
}

function sanitizePaneSettingsMap(
  saved: unknown,
  layout: ChartLayoutNode
): Record<string, Partial<ScriptSettings>> {
  if (layout.type === "leaf" || !saved || typeof saved !== "object" || Array.isArray(saved)) return {};
  const liveIds = new Set(listLeaves(layout).map((l) => l.id));
  const out: Record<string, Partial<ScriptSettings>> = {};
  for (const [id, value] of Object.entries(saved as Record<string, unknown>)) {
    if (!liveIds.has(id)) continue;
    const partial = sanitizePartialScriptSettings(value, false);
    if (Object.keys(partial).length > 0) out[id] = partial;
  }
  return out;
}

function withTargetSettings(
  state: UIStore,
  patch: Partial<ScriptSettings>,
  updateDefaults = true
): Partial<UIStore> {
  const paneId = getActivePaneId(state);
  if (!paneId) return withScriptSnapshot(state, patch, updateDefaults);
  const existing = state.paneSettings[paneId] ?? {};
  return {
    paneSettings: {
      ...state.paneSettings,
      [paneId]: { ...existing, ...patch },
    },
  };
}

function readTarget<K extends keyof ScriptSettings>(state: UIStore, key: K): ScriptSettings[K] {
  const paneId = getActivePaneId(state);
  if (!paneId) return state[key];
  const val = state.paneSettings[paneId]?.[key];
  return (val !== undefined ? val : state[key]) as ScriptSettings[K];
}

export interface UIStore {
  toolProfile: ToolProfile;
  panels: PanelVisibility;
  theme: Theme;
  heatmap: HeatmapSettings;
  footprintMode: FootprintMode;
  footprintView: FootprintView;
  /** Split layout showing Footprint and plain Candlestick side-by-side or stacked. */
  splitView: ChartSplitMode;
  /** Fraction (0.2..0.8) of the container width/height allocated to the Footprint pane. */
  splitRatio: number;
  /** Sync crosshair time & price between split Footprint and Candlestick panes. */
  splitSyncCrosshair: boolean;
  /** Keep the split Candlestick pane locked to the main chart timeframe. */
  splitSyncInterval: boolean;
  /** Optional timeframe for the split Candlestick pane when splitSyncInterval is off. */
  splitCandleTimeframe: Timeframe | null;
  /** Recursive binary split/stack tree supporting Cluster, Profile, and Candles in any pane. */
  chartLayout: ChartLayoutNode;
  /** Currently focused split pane ID (used to scope SMC, Order Flow, and Chart menu edits). */
  activePaneId: string | null;
  /** Per-pane overrides when multiple panes are open; untouched sections inherit the active script settings. */
  paneSettings: Record<string, Partial<ScriptSettings>>;
  indicators: IndicatorSettings;
  /** The studies dock under the chart starts folded into a single bar. */
  studiesCollapsed: boolean;
  /** When true, the positions blotter sits above the studies dock. */
  positionsAboveStudies: boolean;
  view: AppView;
  surface: SurfaceKind;
  cvdView: CvdView;
  liquidationView: LiquidationView;
  /** Panel title currently filling the workspace, or null when every panel is in its slot. */
  maximizedPanel: string | null;
  /** Exchange the terminal opens on. */
  defaultVenue: VenueSelection;
  defaultMarketType: MarketType;
  /** Max footprint columns kept in memory, including older OHLC-only candles. */
  historyCandles: HistoryCandleLimit;
  /** Absorption detector thresholds, persisted per browser. */
  absorption: AbsorptionOptions;
  /** Imbalance calculation mode, filter, zero-side handling, and colours. */
  imbalance: ImbalanceOptions;
  /** Support / resistance zone colours, opacities, and border styles (live & completed). */
  supportResistanceStyle: SupportResistanceStyle;
  /** Per-candle Value Area toggle, percentage (default 70%), colour, and opacity. */
  candleValueArea: CandleValueAreaOptions;
  /** Candlestick colours, wicks, hollow bullish toggle, and body width. */
  candleStyle: CandlestickStyle;
  /** SMC market structure settings (Candles view only, off by default). */
  smc: SmcSettings;
  /** Shared chart watermark: enable, script / timestamp, logo branding, and colour. */
  chartWatermark: ChartWatermarkSettings;
  /** Symbol ("script") whose Order Flow, Imbalance, Absorption, and Chart settings are currently active. */
  activeScript: string;
  /** Last symbol the user viewed, restored on browser refresh when compatible with the exchange. */
  lastSymbol: string | null;
  /** Latest configured template used when visiting a symbol with no saved overrides yet. */
  scriptDefaults: ScriptSettings;
  /** Saved per-symbol overrides for Order Flow, Imbalance, Absorption, Chart, and SMC settings. */
  scriptSettings: Record<string, Partial<ScriptSettings>>;
  /** Per-user symbol lists shown in the watchlist panel. */
  watchlist: WatchlistMap;
  setActiveScript: (symbol: string, rememberSymbol?: boolean) => void;
  addWatchSymbol: (tab: WatchlistTab, symbol: string) => void;
  removeWatchSymbol: (tab: WatchlistTab, symbol: string) => void;
  setCvdView: (view: CvdView) => void;
  setLiquidationView: (view: LiquidationView) => void;
  setView: (view: AppView) => void;
  setSurface: (surface: SurfaceKind) => void;
  setMaximizedPanel: (panel: string | null) => void;
  setStudiesCollapsed: (collapsed: boolean) => void;
  setPositionsAboveStudies: (above: boolean) => void;
  setIndicator: <K extends keyof IndicatorSettings>(key: K, value: IndicatorSettings[K]) => void;
  resetIndicators: () => void;
  resetOrderFlowIndicators: () => void;
  resetChartIndicators: () => void;
  setAbsorption: <K extends keyof AbsorptionOptions>(key: K, value: AbsorptionOptions[K]) => void;
  resetAbsorption: () => void;
  setImbalance: <K extends keyof ImbalanceOptions>(key: K, value: ImbalanceOptions[K]) => void;
  resetImbalance: () => void;
  setSupportResistanceStyle: <K extends keyof SupportResistanceStyle>(key: K, value: SupportResistanceStyle[K]) => void;
  resetSupportResistanceStyle: () => void;
  setCandleValueArea: <K extends keyof CandleValueAreaOptions>(key: K, value: CandleValueAreaOptions[K]) => void;
  resetCandleValueArea: () => void;
  setCandleStyle: <K extends keyof CandlestickStyle>(key: K, value: CandlestickStyle[K]) => void;
  resetCandleStyle: () => void;
  setSmcSetting: <K extends keyof SmcSettings>(key: K, value: SmcSettings[K]) => void;
  applySmcPreset: (preset: SmcPresetId) => void;
  resetSmcSettings: () => void;
  setToolProfile: (profile: ToolProfile) => void;
  setPanelVisible: (panel: keyof PanelVisibility, visible: boolean) => void;
  setTheme: (theme: Theme) => void;
  setHeatmapVisible: (mode: keyof HeatmapSettings, visible: boolean) => void;
  setChartWatermark: <K extends keyof ChartWatermarkSettings>(key: K, value: ChartWatermarkSettings[K]) => void;
  setFootprintMode: (mode: FootprintMode) => void;
  setFootprintView: (view: FootprintView) => void;
  setSplitView: (mode: ChartSplitMode) => void;
  setSplitRatio: (ratio: number) => void;
  setSplitSyncCrosshair: (sync: boolean) => void;
  setSplitSyncInterval: (sync: boolean) => void;
  setSplitCandleTimeframe: (tf: Timeframe | null) => void;
  splitChartPane: (leafId: string, direction: SplitDirection, newView?: ChartPaneView) => void;
  closeChartPane: (leafId: string) => void;
  updateChartPane: (leafId: string, patch: Partial<Pick<ChartLeafNode, "view" | "timeframe">>) => void;
  setChartSplitRatio: (splitId: string, ratio: number) => void;
  setActivePaneId: (paneId: string | null) => void;
  applyChartSnapshot: (snapshot: unknown) => void;
  setDefaultExchange: (exchange: DefaultExchange) => void;
  setHistoryCandles: (limit: HistoryCandleLimit) => void;
}

const UI_PREFS_KEY = "oft-ui-preferences";
const UI_PREFS_VERSION = 5;
let uiHydrated = false;
let uiHydrating = false;

function getUIStorage() {
  if (typeof window === "undefined") return null;
  try {
    return createJSONStorage(() => window.localStorage) ?? null;
  } catch {
    return null;
  }
}

const uiPersistStorage = {
  getItem: (name: string) => {
    try {
      return getUIStorage()?.getItem(name) ?? null;
    } catch (error) {
      console.warn("[uiStore] Failed to read saved preferences:", error);
      return null;
    }
  },
  setItem: (name: string, value: { state: unknown; version?: number }) => {
    try {
      getUIStorage()?.setItem(name, value);
    } catch (error) {
      console.warn("[uiStore] Failed to save preferences:", error);
    }
  },
  removeItem: (name: string) => {
    try {
      getUIStorage()?.removeItem(name);
    } catch (error) {
      console.warn("[uiStore] Failed to clear preferences:", error);
    }
  },
};

function ensureHydrated(): void {
  if (uiHydrated || uiHydrating || typeof window === "undefined") return;
  hydrateUIPreferences();
}

function migrateUIPreferences(persisted: unknown, version: number): Partial<UIStore> {
  const saved = (persisted ?? {}) as Partial<UIStore>;
  if (version < 2) return {};
  return {
    ...saved,
    // v5: strip untouched factory-default sections stamped onto older per-script snapshots
    // (such as smc.enabled = false) so scripts inherit the user's active defaults unless overridden.
    ...(version < 5 && saved.scriptSettings
      ? { scriptSettings: sanitizeScriptSettingsMap(saved.scriptSettings, true) }
      : {}),
    indicators: {
      ...sanitizeIndicators(saved.indicators),
      // v3 (glass redesign): fold away prior-day levels that earlier versions switched on by default.
      ...(version < 3 ? { priorDay: false, nakedPocs: false } : {}),
      // v4: chart text stays at the chosen size unless the user turns zoom scaling on.
      ...(version < 4 ? { scaleTextWithZoom: false } : {}),
    },
  };
}

function mergeUIPreferences(persisted: unknown, current: UIStore): UIStore {
  const saved = (persisted ?? {}) as Partial<UIStore>;
  const defaults = sanitizeDefaultExchange({ venue: saved.defaultVenue, marketType: saved.defaultMarketType });
  const hasScriptMap =
    saved.scriptSettings !== null &&
    typeof saved.scriptSettings === "object" &&
    !Array.isArray(saved.scriptSettings);
  const scriptSettings = sanitizeScriptSettingsMap(saved.scriptSettings);
  const lastSymbol =
    typeof saved.lastSymbol === "string" && saved.lastSymbol.trim()
      ? normalizeScriptKey(saved.lastSymbol)
      : null;
  const activeScript = normalizeScriptKey(lastSymbol ?? current.activeScript);
  // Legacy preferences saved before per-script storage had top-level fields only;
  // seed the default startup script and template so existing choices carry over once.
  const hasScriptDefaults =
    saved.scriptDefaults !== null &&
    typeof saved.scriptDefaults === "object" &&
    !Array.isArray(saved.scriptDefaults);
  let scriptDefaults = hasScriptDefaults
    ? sanitizeScriptSettings(saved.scriptDefaults)
    : defaultScriptSettings();
  if (!hasScriptMap) {
    const legacy = sanitizeScriptSettings({
      indicators: saved.indicators,
      absorption: saved.absorption,
      imbalance: saved.imbalance,
      supportResistanceStyle: saved.supportResistanceStyle,
      candleValueArea: saved.candleValueArea,
      candleStyle: saved.candleStyle,
      smc: saved.smc,
      historyCandles: saved.historyCandles,
    });
    if (!sameScriptSettings(legacy, defaultScriptSettings())) {
      const legacyKey = defaults.marketType === "forex" ? "EUR/USD" : DEFAULT_SCRIPT_KEY;
      scriptSettings[legacyKey] = legacy;
      if (!hasScriptDefaults) scriptDefaults = legacy;
    }
  }
  const active = resolveScriptSettings(scriptSettings[activeScript], scriptDefaults);
    const mergedFootprintView: FootprintView =
      saved.footprintView === "profile" || saved.footprintView === "candle"
        ? saved.footprintView
        : "cluster";
    const mergedSplitView: ChartSplitMode =
      saved.splitView === "side" || saved.splitView === "stack" ? saved.splitView : "off";
    const mergedSplitRatio =
      typeof saved.splitRatio === "number" && Number.isFinite(saved.splitRatio)
        ? Math.min(0.8, Math.max(0.2, Number(saved.splitRatio.toFixed(3))))
        : 0.5;
    const mergedSplitSyncInterval =
      typeof saved.splitSyncInterval === "boolean" ? saved.splitSyncInterval : true;
    const mergedSplitCandleTimeframe =
      typeof saved.splitCandleTimeframe === "string" &&
      ["1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w"].includes(saved.splitCandleTimeframe)
        ? (saved.splitCandleTimeframe as Timeframe)
        : null;
    const mergedChartLayout = sanitizeChartLayout(
      saved.chartLayout,
      mergedSplitView,
      mergedFootprintView,
      mergedSplitRatio,
      mergedSplitSyncInterval ? null : mergedSplitCandleTimeframe
    );
    const mergedTopSplit = deriveTopSplitMode(mergedChartLayout);
    return {
    ...current,
    ...saved,
    panels: { ...current.panels, ...(saved.panels ?? {}), watchlist: saved.panels?.watchlist ?? current.panels.watchlist },
    watchlist: sanitizeWatchlist(saved.watchlist ?? current.watchlist),
    heatmap: { ...current.heatmap, ...(saved.heatmap ?? {}) },
    chartWatermark: sanitizeChartWatermark(saved.chartWatermark ?? current.chartWatermark),
    cvdView: saved.cvdView === "spotPerp" ? "spotPerp" : "market",
    liquidationView: saved.liquidationView === "heatmap" ? "heatmap" : "timeline",
    positionsAboveStudies: saved.positionsAboveStudies === true,
    footprintMode:
      saved.footprintMode === "delta" || saved.footprintMode === "deltachange" || saved.footprintMode === "volume"
        ? saved.footprintMode
        : "bidask",
    footprintView: firstLeaf(mergedChartLayout).view,
    splitView: mergedTopSplit,
    splitRatio: mergedChartLayout.type === "split" ? mergedChartLayout.ratio : mergedSplitRatio,
    splitSyncCrosshair: typeof saved.splitSyncCrosshair === "boolean" ? saved.splitSyncCrosshair : true,
    splitSyncInterval: mergedSplitSyncInterval,
    splitCandleTimeframe: mergedSplitCandleTimeframe,
    chartLayout: mergedChartLayout,
    activePaneId:
      mergedChartLayout.type === "split" &&
      typeof saved.activePaneId === "string" &&
      findLeaf(mergedChartLayout, saved.activePaneId)
        ? saved.activePaneId
        : mergedChartLayout.type === "split"
          ? firstLeaf(mergedChartLayout).id
          : null,
    paneSettings: sanitizePaneSettingsMap(saved.paneSettings, mergedChartLayout),
    defaultVenue: defaults.venue,
    defaultMarketType: defaults.marketType,
    activeScript,
    lastSymbol,
    scriptDefaults,
    scriptSettings,
    indicators: active.indicators,
    absorption: active.absorption,
    imbalance: active.imbalance,
    supportResistanceStyle: active.supportResistanceStyle,
    candleValueArea: active.candleValueArea,
    candleStyle: active.candleStyle,
    smc: active.smc,
    historyCandles: active.historyCandles,
  };
}

export const useUIStore = create<UIStore>()(
  persist(
    (set) => {
      // If a module reload (e.g. Fast Refresh) reset uiHydrated before a user
      // edits a control, rehydrate first so saved preferences are never dropped
      // or overwritten by defaults.
      const persistSet = ((...args: Parameters<typeof set>) => {
        ensureHydrated();
        set(...args);
      }) as typeof set;

      return {
        toolProfile: "order-flow",
        panels: PROFILE_PANELS["order-flow"],
        theme: "dark",
        heatmap: { tradedVolume: false, restingLiquidity: false },
        chartWatermark: { ...DEFAULT_CHART_WATERMARK },
        footprintMode: "bidask",
        footprintView: "cluster",
        splitView: "off",
        splitRatio: 0.5,
        splitSyncCrosshair: true,
        splitSyncInterval: true,
        splitCandleTimeframe: null,
        chartLayout: createSingleLayout("cluster"),
        activePaneId: null,
        paneSettings: {},
        indicators: DEFAULT_INDICATORS,
        studiesCollapsed: true,
        positionsAboveStudies: false,
        view: "terminal",
        surface: "liquidity",
        cvdView: "market",
        liquidationView: "timeline",
        maximizedPanel: null,
        defaultVenue: FACTORY_DEFAULT_EXCHANGE.venue,
        defaultMarketType: FACTORY_DEFAULT_EXCHANGE.marketType,
        historyCandles: DEFAULT_CHART_CANDLES,
        absorption: DEFAULT_ABSORPTION,
        imbalance: DEFAULT_IMBALANCE,
        supportResistanceStyle: DEFAULT_SR_STYLE,
        candleValueArea: DEFAULT_CANDLE_VA,
        candleStyle: DEFAULT_CANDLE_STYLE,
        smc: DEFAULT_SMC_SETTINGS,
        activeScript: DEFAULT_SCRIPT_KEY,
        lastSymbol: null,
        scriptDefaults: defaultScriptSettings(),
        scriptSettings: {},
        watchlist: { ...DEFAULT_WATCHLIST, futures: [...DEFAULT_WATCHLIST.futures], spot: [...DEFAULT_WATCHLIST.spot], forex: [...DEFAULT_WATCHLIST.forex], "us-perp": [...DEFAULT_WATCHLIST["us-perp"]] },
        setActiveScript: (symbol, rememberSymbol = true) =>
          persistSet((state) => {
            const key = normalizeScriptKey(symbol);
            const next = resolveScriptSettings(state.scriptSettings[key], state.scriptDefaults);
            const nextLastSymbol = rememberSymbol ? key : state.lastSymbol;
            setChartCandleLimit(next.historyCandles);
            if (
              key === state.activeScript &&
              nextLastSymbol === state.lastSymbol &&
              sameScriptSettings(next, {
                indicators: state.indicators,
                absorption: state.absorption,
                imbalance: state.imbalance,
                supportResistanceStyle: state.supportResistanceStyle,
                candleValueArea: state.candleValueArea,
                candleStyle: state.candleStyle,
                smc: state.smc,
                historyCandles: state.historyCandles,
              })
            ) {
              return state;
            }
            return {
              activeScript: key,
              lastSymbol: nextLastSymbol,
              ...next,
            };
          }),
        setCvdView: (cvdView) => persistSet({ cvdView }),
        setLiquidationView: (liquidationView) => persistSet({ liquidationView }),
        setView: (view) => persistSet({ view }),
        setSurface: (surface) => persistSet({ surface }),
        setMaximizedPanel: (maximizedPanel) => set({ maximizedPanel }),
        setStudiesCollapsed: (studiesCollapsed) => persistSet({ studiesCollapsed }),
        setPositionsAboveStudies: (positionsAboveStudies) => persistSet({ positionsAboveStudies }),
        setIndicator: (key, value) =>
          persistSet((state) => {
            const cur = readTarget(state, "indicators");
            return withTargetSettings(state, {
              indicators: {
                ...cur,
                [key]:
                  key === "imbalanceRatio" && typeof value === "number"
                    ? clampImbalanceRatio(value)
                    : (key === "bigTradeMaxAgeSec" ||
                        key === "liquidationMaxAgeSec" ||
                        key === "longLiquidationMaxAgeSec" ||
                        key === "shortLiquidationMaxAgeSec" ||
                        key === "absorptionMaxAgeSec" ||
                        key === "icebergMaxAgeSec") &&
                      typeof value === "number"
                      ? clampBigTradeMaxAgeSec(value)
                      : value,
              },
            });
          }),
        resetIndicators: () => {
          setChartCandleLimit(DEFAULT_CHART_CANDLES);
          persistSet((state) => withTargetSettings(state, defaultScriptSettings(), false));
        },
        resetOrderFlowIndicators: () =>
          persistSet((state) => {
            const next: IndicatorSettings = { ...readTarget(state, "indicators") };
            for (const key of ORDER_FLOW_INDICATOR_KEYS) {
              (next as Record<keyof IndicatorSettings, unknown>)[key] = DEFAULT_INDICATORS[key];
            }
            return withTargetSettings(
              state,
              {
                indicators: next,
                absorption: { ...DEFAULT_ABSORPTION },
                imbalance: { ...DEFAULT_IMBALANCE },
                supportResistanceStyle: { ...DEFAULT_SR_STYLE },
                candleValueArea: { ...DEFAULT_CANDLE_VA },
              },
              false
            );
          }),
        resetChartIndicators: () => {
          setChartCandleLimit(DEFAULT_CHART_CANDLES);
          persistSet((state) => {
            const next: IndicatorSettings = { ...readTarget(state, "indicators") };
            for (const key of CHART_INDICATOR_KEYS) {
              (next as Record<keyof IndicatorSettings, unknown>)[key] = DEFAULT_INDICATORS[key];
            }
            return withTargetSettings(
              state,
              {
                indicators: next,
                candleStyle: { ...DEFAULT_CANDLE_STYLE },
                historyCandles: DEFAULT_CHART_CANDLES,
              },
              false
            );
          });
        },
        setAbsorption: (key, value) =>
          persistSet((state) =>
            withTargetSettings(state, {
              absorption: {
                ...readTarget(state, "absorption"),
                [key]: clampAbsorptionField(key, value),
              },
            })
          ),
        resetAbsorption: () =>
          persistSet((state) =>
            withTargetSettings(state, {
              absorption: { ...DEFAULT_ABSORPTION },
              indicators: {
                ...readTarget(state, "indicators"),
                absorptionMaxAgeSec: DEFAULT_INDICATORS.absorptionMaxAgeSec,
              },
            })
          ),
        setImbalance: (key, value) =>
          persistSet((state) =>
            withTargetSettings(state, {
              imbalance: {
                ...readTarget(state, "imbalance"),
                [key]: key === "minVolume" ? clampImbalanceMinVolume(value) : value,
              },
            })
          ),
        resetImbalance: () =>
          persistSet((state) =>
            withTargetSettings(state, {
              imbalance: { ...DEFAULT_IMBALANCE },
              indicators: {
                ...readTarget(state, "indicators"),
                imbalanceRatio: DEFAULT_INDICATORS.imbalanceRatio,
                stackedLevels: DEFAULT_INDICATORS.stackedLevels,
              },
            })
          ),
        setSupportResistanceStyle: (key, value) =>
          persistSet((state) => {
            const next: SupportResistanceStyle = { ...readTarget(state, "supportResistanceStyle") };
            if (key === "liveOpacity") next.liveOpacity = clampZoneOpacity(value, DEFAULT_SR_STYLE.liveOpacity);
            else if (key === "liveBorderOpacity") next.liveBorderOpacity = clampZoneOpacity(value, DEFAULT_SR_STYLE.liveBorderOpacity);
            else if (key === "completedOpacity") next.completedOpacity = clampZoneOpacity(value, DEFAULT_SR_STYLE.completedOpacity);
            else if (key === "completedBorderOpacity") next.completedBorderOpacity = clampZoneOpacity(value, DEFAULT_SR_STYLE.completedBorderOpacity);
            else if (key === "borderWidth") next.borderWidth = clampZoneBorderWidth(value);
            else if (key === "liveBorderStyle") {
              next.liveBorderStyle =
                typeof value === "string" && (ZONE_BORDER_STYLES as readonly string[]).includes(value)
                  ? (value as ZoneBorderStyle)
                  : DEFAULT_SR_STYLE.liveBorderStyle;
            } else if (key === "completedBorderStyle") {
              next.completedBorderStyle =
                typeof value === "string" && (ZONE_BORDER_STYLES as readonly string[]).includes(value)
                  ? (value as ZoneBorderStyle)
                  : DEFAULT_SR_STYLE.completedBorderStyle;
            } else if (key === "supportColor") {
              next.supportColor = typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : null;
            } else if (key === "resistanceColor") {
              next.resistanceColor = typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : null;
            } else if (key === "completedSupportColor") {
              next.completedSupportColor = typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : null;
            } else if (key === "completedResistanceColor") {
              next.completedResistanceColor = typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : null;
            }
            return withTargetSettings(state, { supportResistanceStyle: next });
          }),
        resetSupportResistanceStyle: () =>
          persistSet((state) => withTargetSettings(state, { supportResistanceStyle: { ...DEFAULT_SR_STYLE } })),
        setCandleValueArea: (key, value) =>
          persistSet((state) => {
            const next: CandleValueAreaOptions = { ...readTarget(state, "candleValueArea") };
            if (key === "pct") next.pct = clampCandleVaPct(value);
            else if (key === "opacity") next.opacity = clampCandleVaOpacity(value);
            else if (key === "borderOpacity") next.borderOpacity = clampCandleVaOpacity(value, DEFAULT_CANDLE_VA.borderOpacity);
            else if (key === "enabled") next.enabled = Boolean(value);
            else if (key === "colorMode") {
              next.colorMode =
                typeof value === "string" && (CANDLE_VA_COLOR_MODES as readonly string[]).includes(value)
                  ? (value as CandleVaColorMode)
                  : DEFAULT_CANDLE_VA.colorMode;
              // Auto-select the matching border colour mode (Candle -> Candle, Delta -> Delta, Custom -> Custom).
              next.borderColorMode = next.colorMode;
              next.borderColor = null;
            } else if (key === "borderStyle") {
              next.borderStyle =
                typeof value === "string" && (CANDLE_VA_BORDER_STYLES as readonly string[]).includes(value)
                  ? (value as CandleVaBorderStyle)
                  : DEFAULT_CANDLE_VA.borderStyle;
            } else if (key === "borderColorMode") {
              next.borderColorMode =
                typeof value === "string" && (CANDLE_VA_BORDER_COLOR_MODES as readonly string[]).includes(value)
                  ? (value as CandleVaBorderColorMode)
                  : DEFAULT_CANDLE_VA.borderColorMode;
            } else if (key === "borderWidth") next.borderWidth = clampCandleVaBorderWidth(value);
            else if (key === "borderColor") {
              next.borderColor =
                typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : null;
            } else {
              next.color =
                value === null || (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value))
                  ? value
                  : DEFAULT_CANDLE_VA.color;
            }
            return withTargetSettings(state, { candleValueArea: next });
          }),
        resetCandleValueArea: () =>
          persistSet((state) => withTargetSettings(state, { candleValueArea: { ...DEFAULT_CANDLE_VA } })),
        setCandleStyle: (key, value) =>
          persistSet((state) => {
            const next: CandlestickStyle = { ...readTarget(state, "candleStyle") };
            const hex = (v: unknown) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null);
            if (key === "upColor") next.upColor = hex(value);
            else if (key === "downColor") next.downColor = hex(value);
            else if (key === "wickUpColor") next.wickUpColor = hex(value);
            else if (key === "wickDownColor") next.wickDownColor = hex(value);
            else if (key === "hollowBull") next.hollowBull = Boolean(value);
            else if (key === "showWicks") next.showWicks = Boolean(value);
            else if (key === "widthPct") next.widthPct = clampCandleWidthPct(value);
            return withTargetSettings(state, { candleStyle: next });
          }),
        resetCandleStyle: () =>
          persistSet((state) => withTargetSettings(state, { candleStyle: { ...DEFAULT_CANDLE_STYLE } })),
        setSmcSetting: (key, value) =>
          persistSet((state) =>
            withTargetSettings(state, {
              smc: normalizeSmcSettings({ ...readTarget(state, "smc"), [key]: value }),
            })
          ),
        applySmcPreset: (preset) =>
          persistSet((state) =>
            withTargetSettings(state, {
              smc:
                preset === "reset"
                  ? { ...DEFAULT_SMC_SETTINGS }
                  : normalizeSmcSettings({ ...readTarget(state, "smc"), ...smcPresetPatch(preset) }),
            })
          ),
        resetSmcSettings: () =>
          persistSet((state) => withTargetSettings(state, { smc: { ...DEFAULT_SMC_SETTINGS } })),
        setToolProfile: (toolProfile) => {
          const panels = PROFILE_PANELS[toolProfile];
          // The liquidity workspace shows resting depth; the others start without it.
          persistSet({ toolProfile, panels, heatmap: { tradedVolume: panels.heatmap, restingLiquidity: toolProfile === "liquidity" } });
        },
        addWatchSymbol: (tab, symbol) =>
          persistSet((state) => ({ watchlist: addWatchlistSymbol(state.watchlist, tab, symbol) })),
        removeWatchSymbol: (tab, symbol) =>
          persistSet((state) => ({ watchlist: removeWatchlistSymbol(state.watchlist, tab, symbol) })),
        setPanelVisible: (panel, visible) =>
          persistSet((state) => ({
            panels: { ...state.panels, [panel]: visible },
            heatmap: panel === "heatmap" ? { ...state.heatmap, tradedVolume: visible } : state.heatmap,
          })),
        setTheme: (theme) => {
          applyTheme(theme);
          persistSet({ theme });
        },
        setHeatmapVisible: (mode, visible) =>
          persistSet((state) => ({
            heatmap: { ...state.heatmap, [mode]: visible },
            panels: mode === "tradedVolume" ? { ...state.panels, heatmap: visible } : state.panels,
          })),
        setChartWatermark: (key, value) =>
          persistSet((state) => ({
            chartWatermark: sanitizeChartWatermark({ ...state.chartWatermark, [key]: value }),
          })),
        setFootprintMode: (footprintMode) => persistSet({ footprintMode }),
        setFootprintView: (footprintView) =>
          persistSet((state) => {
            const first = firstLeaf(state.chartLayout);
            return {
              footprintView,
              chartLayout: updateLeaf(state.chartLayout, first.id, { view: footprintView }),
            };
          }),
        setSplitView: (splitView) =>
          persistSet((state) => {
            if (splitView === "off") {
              const primary = firstLeaf(state.chartLayout);
              return {
                splitView: "off",
                footprintView: primary.view,
                chartLayout: createSingleLayout(primary.view),
                activePaneId: null,
                paneSettings: {},
              };
            }
            if (state.chartLayout.type === "leaf") {
              const tf = state.splitSyncInterval ? null : state.splitCandleTimeframe;
              const chartLayout = createPairLayout(splitView, state.chartLayout.view, tf, state.splitRatio);
              return {
                splitView,
                chartLayout,
                splitRatio: chartLayout.ratio,
                activePaneId: firstLeaf(chartLayout).id,
                paneSettings: {},
              };
            }
            const chartLayout: ChartLayoutNode = { ...state.chartLayout, direction: splitView };
            return { splitView, chartLayout };
          }),
        setSplitRatio: (ratio) =>
          persistSet((state) => {
            const clamped = Number.isFinite(ratio)
              ? Math.min(0.8, Math.max(0.2, Number(ratio.toFixed(3))))
              : 0.5;
            return {
              splitRatio: clamped,
              chartLayout:
                state.chartLayout.type === "split"
                  ? updateSplitRatio(state.chartLayout, state.chartLayout.id, clamped)
                  : state.chartLayout,
            };
          }),
        setSplitSyncCrosshair: (splitSyncCrosshair) => persistSet({ splitSyncCrosshair }),
        setSplitSyncInterval: (splitSyncInterval) =>
          persistSet((state) => {
            if (!splitSyncInterval) return { splitSyncInterval };
            const leaves = listLeaves(state.chartLayout);
            let nextLayout = state.chartLayout;
            for (const leaf of leaves) {
              if (leaf.timeframe !== null) nextLayout = updateLeaf(nextLayout, leaf.id, { timeframe: null });
            }
            return { splitSyncInterval, chartLayout: nextLayout };
          }),
        setSplitCandleTimeframe: (splitCandleTimeframe) =>
          persistSet((state) => {
            const leaves = listLeaves(state.chartLayout);
            const target = leaves.find((l, i) => i > 0 && l.view === "candle");
            return {
              splitCandleTimeframe,
              chartLayout: target ? updateLeaf(state.chartLayout, target.id, { timeframe: splitCandleTimeframe }) : state.chartLayout,
            };
          }),
        splitChartPane: (leafId, direction, newView) =>
          persistSet((state) => {
            const chartLayout = splitLeaf(state.chartLayout, leafId, direction, newView);
            if (chartLayout === state.chartLayout) return state;
            return {
              chartLayout,
              splitView: deriveTopSplitMode(chartLayout),
              splitRatio: chartLayout.type === "split" ? chartLayout.ratio : state.splitRatio,
            };
          }),
        closeChartPane: (leafId) =>
          persistSet((state) => {
            const chartLayout = closeLeaf(state.chartLayout, leafId);
            if (chartLayout === state.chartLayout) return state;
            const primary = firstLeaf(chartLayout);
            const nextActive =
              chartLayout.type === "split"
                ? state.activePaneId && state.activePaneId !== leafId && findLeaf(chartLayout, state.activePaneId)
                  ? state.activePaneId
                  : primary.id
                : null;
            return {
              chartLayout,
              splitView: deriveTopSplitMode(chartLayout),
              footprintView: primary.view,
              splitRatio: chartLayout.type === "split" ? chartLayout.ratio : state.splitRatio,
              activePaneId: nextActive,
              paneSettings: prunePaneSettings(chartLayout, state.paneSettings),
            };
          }),
        setActivePaneId: (activePaneId) => set({ activePaneId }),
        applyChartSnapshot: (raw) =>
          persistSet((state) => {
            const snap = sanitizeChartSnapshot(raw, state);
            const active = resolveScriptSettings(
              snap.scriptSettings[state.activeScript],
              snap.scriptDefaults
            );
            setChartCandleLimit(active.historyCandles);
            if (snap.theme && typeof document !== "undefined") applyTheme(snap.theme);
            return {
              ...snap,
              theme: snap.theme ?? state.theme,
              indicators: active.indicators,
              absorption: active.absorption,
              imbalance: active.imbalance,
              supportResistanceStyle: active.supportResistanceStyle,
              candleValueArea: active.candleValueArea,
              candleStyle: active.candleStyle,
              smc: active.smc,
              historyCandles: active.historyCandles,
            };
          }),
        updateChartPane: (leafId, patch) =>
          persistSet((state) => {
            const chartLayout = updateLeaf(state.chartLayout, leafId, patch);
            if (chartLayout === state.chartLayout) return state;
            const primary = firstLeaf(chartLayout);
            const leaves = listLeaves(chartLayout);
            const secondaryCandle = leaves.find((l, i) => i > 0 && l.view === "candle");
            return {
              chartLayout,
              footprintView: primary.view,
              ...(patch.timeframe !== undefined && secondaryCandle?.id === leafId
                ? {
                    splitCandleTimeframe: patch.timeframe,
                    splitSyncInterval: patch.timeframe === null,
                  }
                : {}),
            };
          }),
        setChartSplitRatio: (splitId, ratio) =>
          persistSet((state) => {
            const chartLayout = updateSplitRatio(state.chartLayout, splitId, ratio);
            if (chartLayout === state.chartLayout) return state;
            return {
              chartLayout,
              splitRatio: chartLayout.type === "split" ? chartLayout.ratio : state.splitRatio,
            };
          }),
        setDefaultExchange: (exchange) => {
          const next = sanitizeDefaultExchange(exchange);
          persistSet({ defaultVenue: next.venue, defaultMarketType: next.marketType });
        },
        setHistoryCandles: (limit) => {
          const historyCandles = setChartCandleLimit(limit);
          persistSet((state) => withScriptSnapshot(state, { historyCandles }));
        },
      };
    },
    {
      name: UI_PREFS_KEY,
      version: UI_PREFS_VERSION,
      storage: uiPersistStorage,
      // Hydrated manually after mount to keep SSR markup stable.
      skipHydration: true,
      partialize: (state) => ({
        toolProfile: state.toolProfile,
        panels: state.panels,
        theme: state.theme,
        heatmap: state.heatmap,
        chartWatermark: state.chartWatermark,
        footprintMode: state.footprintMode,
        footprintView: state.footprintView,
        splitView: state.splitView,
        splitRatio: state.splitRatio,
        splitSyncCrosshair: state.splitSyncCrosshair,
        splitSyncInterval: state.splitSyncInterval,
        splitCandleTimeframe: state.splitCandleTimeframe,
        chartLayout: state.chartLayout,
        activePaneId: state.activePaneId,
        paneSettings: state.paneSettings,
        indicators: state.indicators,
        studiesCollapsed: state.studiesCollapsed,
        positionsAboveStudies: state.positionsAboveStudies,
        view: state.view,
        surface: state.surface,
        cvdView: state.cvdView,
        liquidationView: state.liquidationView,
        defaultVenue: state.defaultVenue,
        defaultMarketType: state.defaultMarketType,
        historyCandles: state.historyCandles,
        absorption: state.absorption,
        imbalance: state.imbalance,
        supportResistanceStyle: state.supportResistanceStyle,
        candleValueArea: state.candleValueArea,
        candleStyle: state.candleStyle,
        smc: state.smc,
        activeScript: state.activeScript,
        lastSymbol: state.lastSymbol,
        scriptDefaults: state.scriptDefaults,
        scriptSettings: state.scriptSettings,
        watchlist: state.watchlist,
      }),
      migrate: migrateUIPreferences,
      merge: mergeUIPreferences,
    }
  )
);

export function snapshotUIPreferences(state: UIStore = useUIStore.getState()): Record<string, unknown> {
  return {
    toolProfile: state.toolProfile,
    panels: state.panels,
    theme: state.theme,
    heatmap: state.heatmap,
    chartWatermark: state.chartWatermark,
    footprintMode: state.footprintMode,
    footprintView: state.footprintView,
    splitView: state.splitView,
    splitRatio: state.splitRatio,
    splitSyncCrosshair: state.splitSyncCrosshair,
    splitSyncInterval: state.splitSyncInterval,
    splitCandleTimeframe: state.splitCandleTimeframe,
    chartLayout: state.chartLayout,
    activePaneId: state.activePaneId,
    paneSettings: state.paneSettings,
    indicators: state.indicators,
    studiesCollapsed: state.studiesCollapsed,
    positionsAboveStudies: state.positionsAboveStudies,
    view: state.view,
    surface: state.surface,
    cvdView: state.cvdView,
    liquidationView: state.liquidationView,
    defaultVenue: state.defaultVenue,
    defaultMarketType: state.defaultMarketType,
    historyCandles: state.historyCandles,
    absorption: state.absorption,
    imbalance: state.imbalance,
    supportResistanceStyle: state.supportResistanceStyle,
    candleValueArea: state.candleValueArea,
    candleStyle: state.candleStyle,
    smc: state.smc,
    activeScript: state.activeScript,
    lastSymbol: state.lastSymbol,
    scriptDefaults: state.scriptDefaults,
    scriptSettings: state.scriptSettings,
    watchlist: state.watchlist,
  };
}

export function applyUIPreferences(saved: unknown): void {
  const merged = mergeUIPreferences(saved, useUIStore.getState());
  useUIStore.setState(merged);
  if (typeof document !== "undefined") applyTheme(merged.theme);
  setChartCandleLimit(merged.historyCandles);
}

export function resetUIPreferences(): void {
  applyUIPreferences(snapshotUIPreferences(useUIStore.getInitialState()));
}

/** Apply saved UI prefs, including every indicator and absorption config, before the first paint. */
export function hydrateUIPreferences(): void {
  if (typeof window === "undefined" || uiHydrating) return;
  uiHydrating = true;
  try {
    void useUIStore.persist.rehydrate();
    setChartCandleLimit(useUIStore.getState().historyCandles);
  } catch {
    // Keep factory defaults when the saved JSON cannot be read.
  } finally {
    uiHydrated = true;
    uiHydrating = false;
  }
}

/** Portable JSON-serializable snapshot of chart layout, per-pane settings, and script defaults. */
export interface ChartSnapshot {
  chartLayout: ChartLayoutNode;
  activePaneId: string | null;
  paneSettings: Record<string, Partial<ScriptSettings>>;
  footprintMode: FootprintMode;
  footprintView: FootprintView;
  splitView: ChartSplitMode;
  splitRatio: number;
  splitSyncCrosshair: boolean;
  splitSyncInterval: boolean;
  splitCandleTimeframe: Timeframe | null;
  panels: PanelVisibility;
  heatmap: HeatmapSettings;
  scriptDefaults: ScriptSettings;
  scriptSettings: Record<string, Partial<ScriptSettings>>;
  theme?: Theme;
}

const VALID_TFS = new Set<string>(["1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w"]);
const VALID_THEMES = new Set<string>(["dark", "dark-dull", "light", "light-dull"]);

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function captureChartSnapshot(state: UIStore = useUIStore.getState()): ChartSnapshot {
  return deepClone({
    chartLayout: state.chartLayout,
    activePaneId: getActivePaneId(state),
    paneSettings: prunePaneSettings(state.chartLayout, state.paneSettings),
    footprintMode: state.footprintMode,
    footprintView: state.footprintView,
    splitView: state.splitView,
    splitRatio: state.splitRatio,
    splitSyncCrosshair: state.splitSyncCrosshair,
    splitSyncInterval: state.splitSyncInterval,
    splitCandleTimeframe: state.splitCandleTimeframe,
    panels: state.panels,
    heatmap: state.heatmap,
    scriptDefaults: state.scriptDefaults,
    scriptSettings: state.scriptSettings,
    theme: state.theme,
  });
}

export function sanitizeChartSnapshot(raw: unknown, fallback: UIStore = useUIStore.getState()): ChartSnapshot {
  const s = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Partial<ChartSnapshot>;
  const fbView: FootprintView =
    s.footprintView === "profile" || s.footprintView === "candle"
      ? s.footprintView
      : s.footprintView === "cluster"
        ? "cluster"
        : fallback.footprintView;
  const fbSplit: ChartSplitMode =
    s.splitView === "side" || s.splitView === "stack"
      ? s.splitView
      : s.splitView === "off"
        ? "off"
        : fallback.splitView;
  const fbRatio =
    typeof s.splitRatio === "number" && Number.isFinite(s.splitRatio)
      ? Math.min(0.8, Math.max(0.2, Number(s.splitRatio.toFixed(3))))
      : fallback.splitRatio;
  const fbSyncInterval =
    typeof s.splitSyncInterval === "boolean" ? s.splitSyncInterval : fallback.splitSyncInterval;
  const fbCandleTf =
    typeof s.splitCandleTimeframe === "string" && VALID_TFS.has(s.splitCandleTimeframe)
      ? (s.splitCandleTimeframe as Timeframe)
      : null;

  const chartLayout = sanitizeChartLayout(
    s.chartLayout,
    fbSplit,
    fbView,
    fbRatio,
    fbSyncInterval ? null : fbCandleTf
  );
  const activePaneId =
    chartLayout.type === "split"
      ? typeof s.activePaneId === "string" && findLeaf(chartLayout, s.activePaneId)
        ? s.activePaneId
        : firstLeaf(chartLayout).id
      : null;
  const scriptDefaults =
    s.scriptDefaults && typeof s.scriptDefaults === "object" && !Array.isArray(s.scriptDefaults)
      ? sanitizeScriptSettings(s.scriptDefaults)
      : deepClone(fallback.scriptDefaults);
  const scriptSettings =
    s.scriptSettings && typeof s.scriptSettings === "object" && !Array.isArray(s.scriptSettings)
      ? sanitizeScriptSettingsMap(s.scriptSettings)
      : deepClone(fallback.scriptSettings);

  return {
    chartLayout,
    activePaneId,
    paneSettings: sanitizePaneSettingsMap(s.paneSettings, chartLayout),
    footprintMode:
      s.footprintMode === "delta" || s.footprintMode === "deltachange" || s.footprintMode === "volume"
        ? s.footprintMode
        : s.footprintMode === "bidask"
          ? "bidask"
          : fallback.footprintMode,
    footprintView: firstLeaf(chartLayout).view,
    splitView: deriveTopSplitMode(chartLayout),
    splitRatio: chartLayout.type === "split" ? chartLayout.ratio : fbRatio,
    splitSyncCrosshair:
      typeof s.splitSyncCrosshair === "boolean" ? s.splitSyncCrosshair : fallback.splitSyncCrosshair,
    splitSyncInterval: fbSyncInterval,
    splitCandleTimeframe: fbCandleTf,
    panels:
      s.panels && typeof s.panels === "object"
        ? { ...fallback.panels, ...s.panels }
        : { ...fallback.panels },
    heatmap:
      s.heatmap && typeof s.heatmap === "object"
        ? { ...fallback.heatmap, ...s.heatmap }
        : { ...fallback.heatmap },
    scriptDefaults,
    scriptSettings,
    theme: typeof s.theme === "string" && VALID_THEMES.has(s.theme) ? (s.theme as Theme) : undefined,
  };
}
