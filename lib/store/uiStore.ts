import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { applyTheme, type Theme } from "@/lib/theme";
import type { HeatmapSettings, MarketType, PanelVisibility, ToolProfile, VenueSelection } from "@/lib/types/market";
import type { SurfaceKind } from "@/lib/engine/surfaces";
import { FACTORY_DEFAULT_EXCHANGE, sanitizeDefaultExchange, type DefaultExchange } from "@/lib/config/defaultExchange";
import { MAX_CHART_CANDLES, sanitizeHistoryCandles, setChartCandleLimit, type HistoryCandleLimit } from "@/lib/engine/ohlcHistory";

/** The terminal workspace, or the full-window 3D surfaces view. */
export type AppView = "terminal" | "surfaces";

// Workspace presets. Each profile is a starting layout; panels stay
// individually toggleable from the Panels menu.
export const PROFILE_PANELS: Record<ToolProfile, PanelVisibility> = {
  "order-flow": {
    footprint: true, volumeProfile: true, heatmap: false, orderBook: true, obi: true,
    timeSales: true, cvd: true, volumeZ: true, volatility: false, depthOfMarket: false,
    liquidations: true, openInterest: true, venues: false,
  },
  liquidity: {
    footprint: true, volumeProfile: true, heatmap: true, orderBook: true, obi: true,
    timeSales: false, cvd: false, volumeZ: false, volatility: false, depthOfMarket: true,
    liquidations: true, openInterest: false, venues: true,
  },
  volatility: {
    footprint: true, volumeProfile: true, heatmap: false, orderBook: false, obi: false,
    timeSales: true, cvd: false, volumeZ: true, volatility: true, depthOfMarket: false,
    liquidations: false, openInterest: true, venues: false,
  },
};

export type FootprintMode = "bidask" | "delta" | "deltachange" | "volume";
/** Cluster: equal-width cells. Profile: cell width follows volume, as a histogram inside the candle. */
export type FootprintView = "cluster" | "profile";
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
  bigTrades: boolean; // big-print bubbles on the footprint
  bigTradeRatio: number; // 5 | 10 | 20 | 50 × the session average print
  venueBadges: boolean; // exchange logo on each bubble when several venues are aggregated
  absorption: boolean; // absorption markers on the footprint
  icebergs: boolean; // iceberg markers on the footprint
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
  bigTrades: true,
  bigTradeRatio: 10,
  venueBadges: true,
  absorption: true,
  icebergs: true,
  // Prior-session references are opt-in: they crowd the ladder on first load.
  priorDay: false,
  nakedPocs: false,
};

export const ORDER_FLOW_INDICATOR_KEYS = [
  "vwap", "vwapBands", "vwapColor",
  "sessionPoc", "valueArea", "valueAreaPct", "sessionHighLow", "pocColor",
  "imbalances", "imbalanceRatio", "stackedImbalances", "stackedLevels", "supportResistance",
  "candlePoc", "candlePocColor", "deltaChange",
  "liquidations", "bigTrades", "bigTradeRatio", "venueBadges",
  "absorption", "icebergs",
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

export interface UIStore {
  toolProfile: ToolProfile;
  panels: PanelVisibility;
  theme: Theme;
  heatmap: HeatmapSettings;
  footprintMode: FootprintMode;
  footprintView: FootprintView;
  indicators: IndicatorSettings;
  /** The studies dock under the chart starts folded into a single bar. */
  studiesCollapsed: boolean;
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
  setCvdView: (view: CvdView) => void;
  setLiquidationView: (view: LiquidationView) => void;
  setView: (view: AppView) => void;
  setSurface: (surface: SurfaceKind) => void;
  setMaximizedPanel: (panel: string | null) => void;
  setStudiesCollapsed: (collapsed: boolean) => void;
  setIndicator: <K extends keyof IndicatorSettings>(key: K, value: IndicatorSettings[K]) => void;
  resetIndicators: () => void;
  resetOrderFlowIndicators: () => void;
  resetChartIndicators: () => void;
  setToolProfile: (profile: ToolProfile) => void;
  setPanelVisible: (panel: keyof PanelVisibility, visible: boolean) => void;
  setTheme: (theme: Theme) => void;
  setHeatmapVisible: (mode: keyof HeatmapSettings, visible: boolean) => void;
  setFootprintMode: (mode: FootprintMode) => void;
  setFootprintView: (view: FootprintView) => void;
  setDefaultExchange: (exchange: DefaultExchange) => void;
  setHistoryCandles: (limit: HistoryCandleLimit) => void;
}

const UI_PREFS_KEY = "oft-ui-preferences";
const UI_PREFS_VERSION = 4;
let uiPersistWrites = false;

const jsonUIStorage = createJSONStorage(() => localStorage);

const uiPersistStorage = {
  getItem: (name: string) => jsonUIStorage?.getItem(name) ?? null,
  setItem: (name: string, value: { state: unknown; version?: number }) => {
    // Factory defaults must not overwrite the saved indicators before rehydrate.
    if (!uiPersistWrites) return;
    jsonUIStorage?.setItem(name, value);
  },
  removeItem: (name: string) => jsonUIStorage?.removeItem(name),
};

function migrateUIPreferences(persisted: unknown, version: number): Partial<UIStore> {
  const saved = (persisted ?? {}) as Partial<UIStore>;
  if (version < 2) return {};
  return {
    ...saved,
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
  return {
    ...current,
    ...saved,
    panels: { ...current.panels, ...(saved.panels ?? {}) },
    indicators: sanitizeIndicators(saved.indicators),
    heatmap: { ...current.heatmap, ...(saved.heatmap ?? {}) },
    cvdView: saved.cvdView === "spotPerp" ? "spotPerp" : "market",
    liquidationView: saved.liquidationView === "heatmap" ? "heatmap" : "timeline",
    footprintMode:
      saved.footprintMode === "delta" || saved.footprintMode === "deltachange" || saved.footprintMode === "volume"
        ? saved.footprintMode
        : "bidask",
    footprintView: saved.footprintView === "profile" ? "profile" : "cluster",
    defaultVenue: defaults.venue,
    defaultMarketType: defaults.marketType,
    historyCandles: sanitizeHistoryCandles(saved.historyCandles),
  };
}

export const useUIStore = create<UIStore>()(
  persist(
    (set) => ({
      toolProfile: "order-flow",
      panels: PROFILE_PANELS["order-flow"],
      theme: "dark",
      heatmap: { tradedVolume: false, restingLiquidity: false },
      footprintMode: "bidask",
      footprintView: "cluster",
      indicators: DEFAULT_INDICATORS,
      studiesCollapsed: true,
      view: "terminal",
      surface: "liquidity",
      cvdView: "market",
      liquidationView: "timeline",
      maximizedPanel: null,
      defaultVenue: FACTORY_DEFAULT_EXCHANGE.venue,
      defaultMarketType: FACTORY_DEFAULT_EXCHANGE.marketType,
      historyCandles: MAX_CHART_CANDLES,
      setCvdView: (cvdView) => set({ cvdView }),
      setLiquidationView: (liquidationView) => set({ liquidationView }),
      setView: (view) => set({ view }),
      setSurface: (surface) => set({ surface }),
      setMaximizedPanel: (maximizedPanel) => set({ maximizedPanel }),
      setStudiesCollapsed: (studiesCollapsed) => set({ studiesCollapsed }),
      setIndicator: (key, value) => set((state) => ({
        indicators: {
          ...state.indicators,
          [key]: key === "imbalanceRatio" && typeof value === "number" ? clampImbalanceRatio(value) : value,
        },
      })),
      resetIndicators: () => {
        setChartCandleLimit(MAX_CHART_CANDLES);
        set({ indicators: DEFAULT_INDICATORS, historyCandles: MAX_CHART_CANDLES });
      },
      resetOrderFlowIndicators: () =>
        set((state) => {
          const next: IndicatorSettings = { ...state.indicators };
          for (const key of ORDER_FLOW_INDICATOR_KEYS) {
            (next as Record<keyof IndicatorSettings, unknown>)[key] = DEFAULT_INDICATORS[key];
          }
          return { indicators: next };
        }),
      resetChartIndicators: () => {
        setChartCandleLimit(MAX_CHART_CANDLES);
        set((state) => {
          const next: IndicatorSettings = { ...state.indicators };
          for (const key of CHART_INDICATOR_KEYS) {
            (next as Record<keyof IndicatorSettings, unknown>)[key] = DEFAULT_INDICATORS[key];
          }
          return { indicators: next, historyCandles: MAX_CHART_CANDLES };
        });
      },
      setToolProfile: (toolProfile) => {
        const panels = PROFILE_PANELS[toolProfile];
        // The liquidity workspace shows resting depth; the others start without it.
        set({ toolProfile, panels, heatmap: { tradedVolume: panels.heatmap, restingLiquidity: toolProfile === "liquidity" } });
      },
      setPanelVisible: (panel, visible) =>
        set((state) => ({
          panels: { ...state.panels, [panel]: visible },
          heatmap: panel === "heatmap" ? { ...state.heatmap, tradedVolume: visible } : state.heatmap,
        })),
      setTheme: (theme) => {
        applyTheme(theme);
        set({ theme });
      },
      setHeatmapVisible: (mode, visible) =>
        set((state) => ({
          heatmap: { ...state.heatmap, [mode]: visible },
          panels: mode === "tradedVolume" ? { ...state.panels, heatmap: visible } : state.panels,
        })),
      setFootprintMode: (footprintMode) => set({ footprintMode }),
      setFootprintView: (footprintView) => set({ footprintView }),
      setDefaultExchange: (exchange) => {
        const next = sanitizeDefaultExchange(exchange);
        set({ defaultVenue: next.venue, defaultMarketType: next.marketType });
      },
      setHistoryCandles: (limit) => {
        const historyCandles = setChartCandleLimit(limit);
        set({ historyCandles });
      },
    }),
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
        footprintMode: state.footprintMode,
        footprintView: state.footprintView,
        indicators: state.indicators,
        studiesCollapsed: state.studiesCollapsed,
        view: state.view,
        surface: state.surface,
        cvdView: state.cvdView,
        liquidationView: state.liquidationView,
        defaultVenue: state.defaultVenue,
        defaultMarketType: state.defaultMarketType,
        historyCandles: state.historyCandles,
      }),
      migrate: migrateUIPreferences,
      merge: mergeUIPreferences,
    }
  )
);

/** Apply saved UI prefs, including every indicator, before the first paint. */
export function hydrateUIPreferences(): void {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(UI_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { state?: unknown; version?: number };
      const version = typeof parsed.version === "number" ? parsed.version : UI_PREFS_VERSION;
      const saved = version !== UI_PREFS_VERSION ? migrateUIPreferences(parsed.state, version) : parsed.state;
      useUIStore.setState(mergeUIPreferences(saved, useUIStore.getState()), true);
    }
    setChartCandleLimit(useUIStore.getState().historyCandles);
  } catch {
    // Keep factory defaults when the saved JSON cannot be read.
  } finally {
    uiPersistWrites = true;
  }
}
