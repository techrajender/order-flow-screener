// ============================================================
// SMC (Smart Money Concepts) Market Structure Engine
// Strictly causal, non-repainting detections + optional heuristic
// next-candle projection & causal historical backtest.
// Applied ONLY to the Candlestick ("candle") chart view.
// ============================================================

import type { FootprintCandle } from "@/lib/types/market";

export type SmcBreakMode = "close" | "wick";
export type SmcLineStyle = "solid" | "dashed" | "dotted";
export type SmcFvgMitigationMode = "full" | "midpoint" | "touch";
export type SmcLabelAlign = "left" | "center" | "right";
export type SmcLabelAlignOverride = "default" | SmcLabelAlign;
export type SmcTrend = "BULL" | "BEAR" | "NEUTRAL";
export type SmcDirection = "bull" | "bear";

export interface SmcSettings {
  enabled: boolean;
  // Structure
  showExternal: boolean;
  showBos: boolean;
  showChoch: boolean;
  showSwingLabels: boolean;
  showInternal: boolean;
  internalSwingLabels: boolean;
  internalOrderBlocks: boolean;
  breakMode: SmcBreakMode;
  closedBarsOnly: boolean;
  swingLength: number;
  internalLength: number;
  maxStructureBreaks: number;
  maxInternalBreaks: number;
  // Liquidity
  showLiquidityPools: boolean;
  showLiquiditySweeps: boolean;
  liquidityTolerancePct: number;
  hideSweptLiquidity: boolean;
  extendSweptLiquidity: boolean;
  maxLiquidityLevels: number;
  // Next-candle projection & history
  showPredictionCandle: boolean;
  showPredictionHistory: boolean;
  predictionHistoryCount: number;
  predictionBullColor: string;
  predictionBearColor: string;
  predictionNeutralColor: string;
  predictionOpacity: number;
  predictionBorderColor: string;
  predictionBorderStyle: SmcLineStyle;
  predictionBorderWidth: number;
  predictionBorderOpacity: number;
  // Zones
  showFvg: boolean;
  showBrokenFvg: boolean;
  minFvgPct: number;
  fvgMitigationMode: SmcFvgMitigationMode;
  showFvgMidline: boolean;
  showOrderBlocks: boolean;
  hideMitigatedZones: boolean;
  maxZones: number;
  showPremiumDiscount: boolean;
  // Styling & colours
  bullColor: string;
  bearColor: string;
  bosOpacity: number;
  bosLineWidth: number;
  bosLineStyle: SmcLineStyle;
  chochOpacity: number;
  chochLineWidth: number;
  chochLineStyle: SmcLineStyle;
  internalBullColor: string;
  internalBearColor: string;
  internalOpacity: number;
  internalLineWidth: number;
  internalLineStyle: SmcLineStyle;
  liquidityColor: string;
  liquidityOpacity: number;
  liquidityLineWidth: number;
  liquidityLineStyle: SmcLineStyle;
  sweptLiquidityColor: string;
  sweptLiquidityOpacity: number;
  obBullColor: string;
  obBearColor: string;
  obBorderColor: string;
  obOpacity: number;
  obBorderStyle: SmcLineStyle;
  obBorderWidth: number;
  obBorderOpacity: number;
  fvgBullColor: string;
  fvgBearColor: string;
  fvgBorderColor: string;
  fvgOpacity: number;
  fvgBorderStyle: SmcLineStyle;
  fvgBorderWidth: number;
  fvgBorderOpacity: number;
  brokenFvgColor: string;
  brokenFvgOpacity: number;
  brokenFvgBorderOpacity: number;
  premiumColor: string;
  discountColor: string;
  pdOpacity: number;
  eqLineColor: string;
  eqLineStyle: SmcLineStyle;
  eqLineWidth: number;
  eqLineOpacity: number;
  labelSize: number;
  // Label alignment (global default + per-feature overrides)
  labelAlign: SmcLabelAlign;
  pdLabelAlign: SmcLabelAlignOverride;
  fvgLabelAlign: SmcLabelAlignOverride;
  obLabelAlign: SmcLabelAlignOverride;
  liquidityLabelAlign: SmcLabelAlignOverride;
  structureLabelAlign: SmcLabelAlignOverride;
  // Custom labels
  labelBos: string;
  labelChoch: string;
  labelEqh: string;
  labelEql: string;
  labelBsl: string;
  labelSsl: string;
  labelFvg: string;
  labelObBull: string;
  labelObBear: string;
}

export const DEFAULT_SMC_SETTINGS: SmcSettings = {
  enabled: false,
  showExternal: true,
  showBos: true,
  showChoch: true,
  showSwingLabels: true,
  showInternal: false,
  internalSwingLabels: false,
  internalOrderBlocks: false,
  breakMode: "close",
  closedBarsOnly: true,
  swingLength: 5,
  internalLength: 2,
  maxStructureBreaks: 25,
  maxInternalBreaks: 10,
  showLiquidityPools: true,
  showLiquiditySweeps: true,
  liquidityTolerancePct: 0.12,
  hideSweptLiquidity: false,
  extendSweptLiquidity: false,
  maxLiquidityLevels: 12,
  showPredictionCandle: false,
  showPredictionHistory: false,
  predictionHistoryCount: 15,
  predictionBullColor: "#10b981",
  predictionBearColor: "#ef4444",
  predictionNeutralColor: "#94a3b8",
  predictionOpacity: 0.22,
  predictionBorderColor: "",
  predictionBorderStyle: "dotted",
  predictionBorderWidth: 1,
  predictionBorderOpacity: 0.9,
  showFvg: true,
  showBrokenFvg: true,
  minFvgPct: 0.005,
  fvgMitigationMode: "full",
  showFvgMidline: true,
  showOrderBlocks: true,
  hideMitigatedZones: true,
  maxZones: 16,
  showPremiumDiscount: false,
  bullColor: "#10b981",
  bearColor: "#ef4444",
  bosOpacity: 0.95,
  bosLineWidth: 1,
  bosLineStyle: "dashed",
  chochOpacity: 0.95,
  chochLineWidth: 2,
  chochLineStyle: "solid",
  internalBullColor: "#34d399",
  internalBearColor: "#fb7185",
  internalOpacity: 0.55,
  internalLineWidth: 1,
  internalLineStyle: "dotted",
  liquidityColor: "#f59e0b",
  liquidityOpacity: 0.92,
  liquidityLineWidth: 1,
  liquidityLineStyle: "dotted",
  sweptLiquidityColor: "",
  sweptLiquidityOpacity: 0.35,
  obBullColor: "#10b981",
  obBearColor: "#ef4444",
  obBorderColor: "",
  obOpacity: 0.16,
  obBorderStyle: "solid",
  obBorderWidth: 1,
  obBorderOpacity: 0.7,
  fvgBullColor: "#06b6d4",
  fvgBearColor: "#f97316",
  fvgBorderColor: "",
  fvgOpacity: 0.14,
  fvgBorderStyle: "solid",
  fvgBorderWidth: 1,
  fvgBorderOpacity: 0.45,
  brokenFvgColor: "",
  brokenFvgOpacity: 0.07,
  brokenFvgBorderOpacity: 0.25,
  premiumColor: "#ef4444",
  discountColor: "#10b981",
  pdOpacity: 0.06,
  eqLineColor: "#94a3b8",
  eqLineStyle: "dashed",
  eqLineWidth: 1,
  eqLineOpacity: 0.6,
  labelSize: 10,
  labelAlign: "center",
  pdLabelAlign: "default",
  fvgLabelAlign: "default",
  obLabelAlign: "default",
  liquidityLabelAlign: "default",
  structureLabelAlign: "default",
  labelBos: "BOS",
  labelChoch: "CHoCH",
  labelEqh: "EQH",
  labelEql: "EQL",
  labelBsl: "BSL×",
  labelSsl: "SSL×",
  labelFvg: "FVG",
  labelObBull: "+OB",
  labelObBear: "-OB",
};

export type SmcPresetId = "allOn" | "minimal" | "liquidity" | "reset";

export function smcPresetPatch(preset: SmcPresetId): Partial<SmcSettings> {
  if (preset === "allOn") {
    return {
      enabled: true,
      showExternal: true,
      showBos: true,
      showChoch: true,
      showSwingLabels: true,
      showInternal: true,
      internalSwingLabels: true,
      internalOrderBlocks: true,
      showLiquidityPools: true,
      showLiquiditySweeps: true,
      hideSweptLiquidity: false,
      showFvg: true,
      showBrokenFvg: true,
      showOrderBlocks: true,
      hideMitigatedZones: false,
      showPremiumDiscount: true,
    };
  }
  if (preset === "minimal") {
    return {
      enabled: true,
      showExternal: true,
      showBos: true,
      showChoch: true,
      showSwingLabels: true,
      showInternal: false,
      internalSwingLabels: false,
      internalOrderBlocks: false,
      showLiquidityPools: true,
      showLiquiditySweeps: true,
      hideSweptLiquidity: true,
      showFvg: false,
      showOrderBlocks: true,
      hideMitigatedZones: true,
      showPremiumDiscount: false,
    };
  }
  if (preset === "liquidity") {
    return {
      enabled: true,
      showExternal: true,
      showBos: true,
      showChoch: true,
      showSwingLabels: false,
      showInternal: false,
      internalSwingLabels: false,
      internalOrderBlocks: false,
      showLiquidityPools: true,
      showLiquiditySweeps: true,
      hideSweptLiquidity: false,
      showFvg: true,
      showBrokenFvg: true,
      showOrderBlocks: false,
      hideMitigatedZones: true,
      showPremiumDiscount: true,
    };
  }
  return { ...DEFAULT_SMC_SETTINGS };
}

export const SMC_SETTING_KEYS = Object.keys(DEFAULT_SMC_SETTINGS) as (keyof SmcSettings)[];

const LINE_STYLES = new Set<string>(["solid", "dashed", "dotted"]);
const BREAK_MODES = new Set<string>(["close", "wick"]);
const FVG_MODES = new Set<string>(["full", "midpoint", "touch"]);
const LABEL_ALIGNS = new Set<string>(["left", "center", "right"]);
const LABEL_ALIGN_OVERRIDES = new Set<string>(["default", "left", "center", "right"]);

export function resolveLabelAlign(specific: SmcLabelAlignOverride, fallback: SmcLabelAlign): SmcLabelAlign {
  return specific === "default" ? fallback : specific;
}

function clamp(value: unknown, min: number, max: number, fallback: number, round = false): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const v = Math.min(max, Math.max(min, value));
  return round ? Math.round(v) : v;
}

function normHex(value: unknown, fallback: string, allowEmpty = false): string {
  if (allowEmpty && value === "") return "";
  if (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value)) return value;
  return fallback;
}

function normLabel(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim().slice(0, 14);
  return trimmed || fallback;
}

export function normalizeSmcSettings(saved: unknown): SmcSettings {
  const raw = (saved ?? {}) as Partial<Record<keyof SmcSettings, unknown>>;
  const d = DEFAULT_SMC_SETTINGS;
  const b = (k: keyof SmcSettings) => (typeof raw[k] === "boolean" ? (raw[k] as boolean) : (d[k] as boolean));
  const ls = (k: keyof SmcSettings): SmcLineStyle =>
    typeof raw[k] === "string" && LINE_STYLES.has(raw[k] as string) ? (raw[k] as SmcLineStyle) : (d[k] as SmcLineStyle);
  return {
    enabled: b("enabled"),
    showExternal: b("showExternal"),
    showBos: b("showBos"),
    showChoch: b("showChoch"),
    showSwingLabels: b("showSwingLabels"),
    showInternal: b("showInternal"),
    internalSwingLabels: b("internalSwingLabels"),
    internalOrderBlocks: b("internalOrderBlocks"),
    breakMode: typeof raw.breakMode === "string" && BREAK_MODES.has(raw.breakMode) ? (raw.breakMode as SmcBreakMode) : d.breakMode,
    closedBarsOnly: b("closedBarsOnly"),
    swingLength: clamp(raw.swingLength, 2, 20, d.swingLength, true),
    internalLength: clamp(raw.internalLength, 1, 10, d.internalLength, true),
    maxStructureBreaks: clamp(raw.maxStructureBreaks, 5, 100, d.maxStructureBreaks, true),
    maxInternalBreaks: clamp(raw.maxInternalBreaks, 3, 50, d.maxInternalBreaks, true),
    showLiquidityPools: b("showLiquidityPools"),
    showLiquiditySweeps: b("showLiquiditySweeps"),
    liquidityTolerancePct: Number(clamp(raw.liquidityTolerancePct, 0.02, 1.0, d.liquidityTolerancePct).toFixed(2)),
    hideSweptLiquidity: b("hideSweptLiquidity"),
    extendSweptLiquidity: b("extendSweptLiquidity"),
    maxLiquidityLevels: clamp(raw.maxLiquidityLevels, 2, 40, d.maxLiquidityLevels, true),
    showPredictionCandle: b("showPredictionCandle"),
    showPredictionHistory: b("showPredictionHistory"),
    predictionHistoryCount: clamp(raw.predictionHistoryCount, 5, 40, d.predictionHistoryCount, true),
    predictionBullColor: normHex(raw.predictionBullColor, d.predictionBullColor),
    predictionBearColor: normHex(raw.predictionBearColor, d.predictionBearColor),
    predictionNeutralColor: normHex(raw.predictionNeutralColor, d.predictionNeutralColor),
    predictionOpacity: Number(clamp(raw.predictionOpacity, 0, 1, d.predictionOpacity).toFixed(2)),
    predictionBorderColor: normHex(raw.predictionBorderColor, d.predictionBorderColor, true),
    predictionBorderStyle: ls("predictionBorderStyle"),
    predictionBorderWidth: clamp(raw.predictionBorderWidth, 1, 4, d.predictionBorderWidth, true),
    predictionBorderOpacity: Number(clamp(raw.predictionBorderOpacity, 0, 1, d.predictionBorderOpacity).toFixed(2)),
    showFvg: b("showFvg"),
    showBrokenFvg: b("showBrokenFvg"),
    minFvgPct: Number(clamp(raw.minFvgPct, 0, 1, d.minFvgPct).toFixed(3)),
    fvgMitigationMode:
      typeof raw.fvgMitigationMode === "string" && FVG_MODES.has(raw.fvgMitigationMode)
        ? (raw.fvgMitigationMode as SmcFvgMitigationMode)
        : d.fvgMitigationMode,
    showFvgMidline: b("showFvgMidline"),
    showOrderBlocks: b("showOrderBlocks"),
    hideMitigatedZones: b("hideMitigatedZones"),
    maxZones: clamp(raw.maxZones, 2, 100, d.maxZones, true),
    showPremiumDiscount: b("showPremiumDiscount"),
    bullColor: normHex(raw.bullColor, d.bullColor),
    bearColor: normHex(raw.bearColor, d.bearColor),
    bosOpacity: Number(clamp(raw.bosOpacity, 0, 1, d.bosOpacity).toFixed(2)),
    bosLineWidth: clamp(raw.bosLineWidth, 1, 4, d.bosLineWidth, true),
    bosLineStyle: ls("bosLineStyle"),
    chochOpacity: Number(clamp(raw.chochOpacity, 0, 1, d.chochOpacity).toFixed(2)),
    chochLineWidth: clamp(raw.chochLineWidth, 1, 4, d.chochLineWidth, true),
    chochLineStyle: ls("chochLineStyle"),
    internalBullColor: normHex(raw.internalBullColor, d.internalBullColor),
    internalBearColor: normHex(raw.internalBearColor, d.internalBearColor),
    internalOpacity: Number(clamp(raw.internalOpacity, 0, 1, d.internalOpacity).toFixed(2)),
    internalLineWidth: clamp(raw.internalLineWidth, 1, 4, d.internalLineWidth, true),
    internalLineStyle: ls("internalLineStyle"),
    liquidityColor: normHex(raw.liquidityColor, d.liquidityColor),
    liquidityOpacity: Number(clamp(raw.liquidityOpacity, 0, 1, d.liquidityOpacity).toFixed(2)),
    liquidityLineWidth: clamp(raw.liquidityLineWidth, 1, 4, d.liquidityLineWidth, true),
    liquidityLineStyle: ls("liquidityLineStyle"),
    sweptLiquidityColor: normHex(raw.sweptLiquidityColor, d.sweptLiquidityColor, true),
    sweptLiquidityOpacity: Number(clamp(raw.sweptLiquidityOpacity, 0, 1, d.sweptLiquidityOpacity).toFixed(2)),
    obBullColor: normHex(raw.obBullColor, d.obBullColor),
    obBearColor: normHex(raw.obBearColor, d.obBearColor),
    obBorderColor: normHex(raw.obBorderColor, d.obBorderColor, true),
    obOpacity: Number(clamp(raw.obOpacity, 0, 1, d.obOpacity).toFixed(2)),
    obBorderStyle: ls("obBorderStyle"),
    obBorderWidth: clamp(raw.obBorderWidth, 1, 4, d.obBorderWidth, true),
    obBorderOpacity: Number(clamp(raw.obBorderOpacity, 0, 1, d.obBorderOpacity).toFixed(2)),
    fvgBullColor: normHex(raw.fvgBullColor, d.fvgBullColor),
    fvgBearColor: normHex(raw.fvgBearColor, d.fvgBearColor),
    fvgBorderColor: normHex(raw.fvgBorderColor, d.fvgBorderColor, true),
    fvgOpacity: Number(clamp(raw.fvgOpacity, 0, 1, d.fvgOpacity).toFixed(2)),
    fvgBorderStyle: ls("fvgBorderStyle"),
    fvgBorderWidth: clamp(raw.fvgBorderWidth, 1, 4, d.fvgBorderWidth, true),
    fvgBorderOpacity: Number(clamp(raw.fvgBorderOpacity, 0, 1, d.fvgBorderOpacity).toFixed(2)),
    brokenFvgColor: normHex(raw.brokenFvgColor, d.brokenFvgColor, true),
    brokenFvgOpacity: Number(clamp(raw.brokenFvgOpacity, 0, 1, d.brokenFvgOpacity).toFixed(2)),
    brokenFvgBorderOpacity: Number(clamp(raw.brokenFvgBorderOpacity, 0, 1, d.brokenFvgBorderOpacity).toFixed(2)),
    premiumColor: normHex(raw.premiumColor, d.premiumColor),
    discountColor: normHex(raw.discountColor, d.discountColor),
    pdOpacity: Number(clamp(raw.pdOpacity, 0, 1, d.pdOpacity).toFixed(2)),
    eqLineColor: normHex(raw.eqLineColor, d.eqLineColor),
    eqLineStyle: ls("eqLineStyle"),
    eqLineWidth: clamp(raw.eqLineWidth, 1, 4, d.eqLineWidth, true),
    eqLineOpacity: Number(clamp(raw.eqLineOpacity, 0, 1, d.eqLineOpacity).toFixed(2)),
    labelSize: clamp(raw.labelSize, 8, 14, d.labelSize, true),
    labelAlign: typeof raw.labelAlign === "string" && LABEL_ALIGNS.has(raw.labelAlign) ? (raw.labelAlign as SmcLabelAlign) : d.labelAlign,
    pdLabelAlign: typeof raw.pdLabelAlign === "string" && LABEL_ALIGN_OVERRIDES.has(raw.pdLabelAlign) ? (raw.pdLabelAlign as SmcLabelAlignOverride) : d.pdLabelAlign,
    fvgLabelAlign: typeof raw.fvgLabelAlign === "string" && LABEL_ALIGN_OVERRIDES.has(raw.fvgLabelAlign) ? (raw.fvgLabelAlign as SmcLabelAlignOverride) : d.fvgLabelAlign,
    obLabelAlign: typeof raw.obLabelAlign === "string" && LABEL_ALIGN_OVERRIDES.has(raw.obLabelAlign) ? (raw.obLabelAlign as SmcLabelAlignOverride) : d.obLabelAlign,
    liquidityLabelAlign: typeof raw.liquidityLabelAlign === "string" && LABEL_ALIGN_OVERRIDES.has(raw.liquidityLabelAlign) ? (raw.liquidityLabelAlign as SmcLabelAlignOverride) : d.liquidityLabelAlign,
    structureLabelAlign: typeof raw.structureLabelAlign === "string" && LABEL_ALIGN_OVERRIDES.has(raw.structureLabelAlign) ? (raw.structureLabelAlign as SmcLabelAlignOverride) : d.structureLabelAlign,
    labelBos: normLabel(raw.labelBos, d.labelBos),
    labelChoch: normLabel(raw.labelChoch, d.labelChoch),
    labelEqh: normLabel(raw.labelEqh, d.labelEqh),
    labelEql: normLabel(raw.labelEql, d.labelEql),
    labelBsl: normLabel(raw.labelBsl, d.labelBsl),
    labelSsl: normLabel(raw.labelSsl, d.labelSsl),
    labelFvg: normLabel(raw.labelFvg, d.labelFvg),
    labelObBull: normLabel(raw.labelObBull, d.labelObBull),
    labelObBear: normLabel(raw.labelObBear, d.labelObBear),
  };
}

export function sameSmcSettings(a: SmcSettings, b: SmcSettings): boolean {
  return SMC_SETTING_KEYS.every((key) => a[key] === b[key]);
}

export function smcLineDash(style: SmcLineStyle): number[] {
  if (style === "dashed") return [5, 3];
  if (style === "dotted") return [1.5, 2.5];
  return [];
}

// ── Output data structures ──────────────────────────────────

export interface SmcSwingPoint {
  index: number;
  price: number;
  kind: "high" | "low";
  label: "HH" | "LH" | "HL" | "LL";
  confirmIndex: number;
  internal: boolean;
}

export interface SmcStructureBreak {
  kind: "BOS" | "CHoCH";
  direction: SmcDirection;
  startIndex: number;
  endIndex: number;
  price: number;
  internal: boolean;
}

export interface SmcLiquidityPool {
  kind: "EQH" | "EQL";
  price: number;
  startIndex: number;
  endIndex: number;
  confirmIndex: number;
  touches: number;
  swept: boolean;
}

export interface SmcLiquiditySweep {
  kind: "BSL" | "SSL";
  price: number;
  pivotIndex: number;
  sweepIndex: number;
}

export interface SmcZone {
  kind: "FVG" | "OB";
  direction: SmcDirection;
  top: number;
  bottom: number;
  startIndex: number;
  endIndex: number;
  confirmIndex: number;
  mitigated: boolean;
  internal?: boolean;
}

export interface SmcPremiumDiscount {
  high: number;
  low: number;
  equilibrium: number;
  startIndex: number;
}

export interface SmcPredictionCandle {
  direction: SmcTrend;
  /** Rule-based heuristic strength 50..72 (NOT a calibrated win probability). */
  confidence: number;
  score: number;
  scenario: string;
  reasons: string[];
  open: number;
  high: number;
  low: number;
  close: number;
  magnetPrice?: number;
}

export interface SmcHistoricalPrediction {
  index: number;
  direction: SmcTrend;
  confidence: number;
  open: number;
  high: number;
  low: number;
  close: number;
  hit: boolean | null; // null when NEUTRAL
}

export interface SmcPredictionStats {
  hits: number;
  total: number;
  accuracyPct: number;
}

export interface SmcStructureResult {
  externalTrend: SmcTrend;
  internalTrend: SmcTrend;
  swingPoints: SmcSwingPoint[];
  internalSwingPoints: SmcSwingPoint[];
  breaks: SmcStructureBreak[];
  internalBreaks: SmcStructureBreak[];
  liquidityPools: SmcLiquidityPool[];
  liquiditySweeps: SmcLiquiditySweep[];
  fvgs: SmcZone[];
  orderBlocks: SmcZone[];
  internalOrderBlocks: SmcZone[];
  premiumDiscount: SmcPremiumDiscount | null;
  predictionCandle: SmcPredictionCandle | null;
  historicalPredictions: SmcHistoricalPrediction[];
  predictionStats: SmcPredictionStats | null;
}

export function emptySmcResult(): SmcStructureResult {
  return {
    externalTrend: "NEUTRAL",
    internalTrend: "NEUTRAL",
    swingPoints: [],
    internalSwingPoints: [],
    breaks: [],
    internalBreaks: [],
    liquidityPools: [],
    liquiditySweeps: [],
    fvgs: [],
    orderBlocks: [],
    internalOrderBlocks: [],
    premiumDiscount: null,
    predictionCandle: null,
    historicalPredictions: [],
    predictionStats: null,
  };
}

// ── Internal helpers ────────────────────────────────────────

const IST_OFFSET_MS = 330 * 60_000;
const istDayKey = (ms: number) => Math.floor((ms + IST_OFFSET_MS) / 86_400_000);

function candleOpen(c: FootprintCandle): number {
  return c.open || c.close;
}

function isPivotHigh(candles: FootprintCandle[], p: number, len: number, end: number): boolean {
  if (p - len < 0 || p + len >= end) return false;
  const high = candles[p].high;
  for (let k = 1; k <= len; k++) {
    if (candles[p - k].high >= high) return false;
    if (candles[p + k].high > high) return false;
  }
  return true;
}

function isPivotLow(candles: FootprintCandle[], p: number, len: number, end: number): boolean {
  if (p - len < 0 || p + len >= end) return false;
  const low = candles[p].low;
  for (let k = 1; k <= len; k++) {
    if (candles[p - k].low <= low) return false;
    if (candles[p + k].low < low) return false;
  }
  return true;
}

function computeAtr(candles: FootprintCandle[], end: number, period = 14): number {
  if (end <= 1) return Math.max(0.01, (candles[0]?.high ?? 1) - (candles[0]?.low ?? 0));
  const start = Math.max(1, end - period);
  let sum = 0;
  let count = 0;
  for (let i = start; i < end; i++) {
    const c = candles[i];
    const prev = candles[i - 1].close;
    const tr = Math.max(c.high - c.low, Math.abs(c.high - prev), Math.abs(c.low - prev));
    if (Number.isFinite(tr) && tr >= 0) {
      sum += tr;
      count++;
    }
  }
  return count > 0 ? sum / count : 0.01;
}

function pickDisplacedObIndex(
  candles: FootprintCandle[],
  breakIdx: number,
  pivotIdx: number,
  direction: SmcDirection
): number {
  const from = Math.max(0, breakIdx - 1);
  const to = Math.max(0, Math.min(from, pivotIdx));
  const avgStart = Math.max(0, breakIdx - 20);
  let bodySum = 0;
  let bodyCount = 0;
  for (let k = avgStart; k < breakIdx; k++) {
    bodySum += Math.abs(candles[k].close - candleOpen(candles[k]));
    bodyCount++;
  }
  const minBody = bodyCount > 0 ? (bodySum / bodyCount) * 0.4 : 0;

  let fallback = -1;
  for (let j = from; j >= to; j--) {
    const c = candles[j];
    const op = candleOpen(c);
    const isOpposite = direction === "bull" ? c.close < op : c.close > op;
    if (!isOpposite) continue;
    if (fallback < 0) fallback = j;
    if (Math.abs(c.close - op) >= minBody) return j;
  }
  return fallback >= 0 ? fallback : from;
}

function isIntradaySeries(candles: FootprintCandle[]): boolean {
  if (candles.length < 4) return false;
  const deltas: number[] = [];
  const cap = Math.min(candles.length - 1, 60);
  for (let i = 1; i <= cap; i++) {
    const d = candles[i].openTime - candles[i - 1].openTime;
    if (d > 0) deltas.push(d);
  }
  if (!deltas.length) return false;
  deltas.sort((a, b) => a - b);
  return deltas[deltas.length >> 1] < 86_400_000;
}

interface StructurePass {
  trend: SmcTrend;
  swings: SmcSwingPoint[];
  breaks: SmcStructureBreak[];
  sweeps: SmcLiquiditySweep[];
  orderBlocks: SmcZone[];
  lastHigh: SmcSwingPoint | null;
  lastLow: SmcSwingPoint | null;
}

function runStructurePass(
  candles: FootprintCandle[],
  evalEnd: number,
  len: number,
  internal: boolean,
  settings: SmcSettings,
  maxBreaks: number,
  maxObs: number
): StructurePass {
  const swings: SmcSwingPoint[] = [];
  const breaks: SmcStructureBreak[] = [];
  const sweeps: SmcLiquiditySweep[] = [];
  const obs: SmcZone[] = [];

  let trendNum: -1 | 0 | 1 = 0;
  let activeHigh: { index: number; price: number; broken: boolean; swept: boolean } | null = null;
  let activeLow: { index: number; price: number; broken: boolean; swept: boolean } | null = null;
  let lastHigh: SmcSwingPoint | null = null;
  let lastLow: SmcSwingPoint | null = null;

  for (let i = 0; i < evalEnd; i++) {
    const p = i - len;
    if (p >= len) {
      if (isPivotHigh(candles, p, len, evalEnd)) {
        const price = candles[p].high;
        const label = lastHigh && price <= lastHigh.price ? "LH" : "HH";
        const sp: SmcSwingPoint = { index: p, price, kind: "high", label, confirmIndex: i, internal };
        swings.push(sp);
        lastHigh = sp;
        activeHigh = { index: p, price, broken: false, swept: false };
      }
      if (isPivotLow(candles, p, len, evalEnd)) {
        const price = candles[p].low;
        const label = lastLow && price >= lastLow.price ? "HL" : "LL";
        const sp: SmcSwingPoint = { index: p, price, kind: "low", label, confirmIndex: i, internal };
        swings.push(sp);
        lastLow = sp;
        activeLow = { index: p, price, broken: false, swept: false };
      }
    }

    const bar = candles[i];

    // Mitigate existing OBs on close past far edge.
    for (const ob of obs) {
      if (ob.mitigated) continue;
      if (ob.direction === "bull" ? bar.close < ob.bottom : bar.close > ob.top) {
        ob.mitigated = true;
        ob.endIndex = i;
      } else {
        ob.endIndex = i;
      }
    }

    // External liquidity sweeps (wick past pivot, close back inside).
    if (!internal && settings.showLiquiditySweeps) {
      if (activeHigh && !activeHigh.broken && !activeHigh.swept && bar.high > activeHigh.price && bar.close <= activeHigh.price) {
        activeHigh.swept = true;
        sweeps.push({ kind: "BSL", price: activeHigh.price, pivotIndex: activeHigh.index, sweepIndex: i });
      }
      if (activeLow && !activeLow.broken && !activeLow.swept && bar.low < activeLow.price && bar.close >= activeLow.price) {
        activeLow.swept = true;
        sweeps.push({ kind: "SSL", price: activeLow.price, pivotIndex: activeLow.index, sweepIndex: i });
      }
    }

    const bullTrigger = settings.breakMode === "wick" ? bar.high : bar.close;
    const bearTrigger = settings.breakMode === "wick" ? bar.low : bar.close;

    if (activeHigh && !activeHigh.broken && bullTrigger > activeHigh.price) {
      activeHigh.broken = true;
      const kind: "BOS" | "CHoCH" = trendNum === -1 ? "CHoCH" : "BOS";
      trendNum = 1;
      breaks.push({ kind, direction: "bull", startIndex: activeHigh.index, endIndex: i, price: activeHigh.price, internal });
      const obIdx = pickDisplacedObIndex(candles, i, activeHigh.index, "bull");
      const obBar = candles[obIdx];
      obs.push({
        kind: "OB",
        direction: "bull",
        top: Math.max(candleOpen(obBar), obBar.close),
        bottom: obBar.low,
        startIndex: obIdx,
        endIndex: evalEnd - 1,
        confirmIndex: i,
        mitigated: false,
        internal,
      });
    }

    if (activeLow && !activeLow.broken && bearTrigger < activeLow.price) {
      activeLow.broken = true;
      const kind: "BOS" | "CHoCH" = trendNum === 1 ? "CHoCH" : "BOS";
      trendNum = -1;
      breaks.push({ kind, direction: "bear", startIndex: activeLow.index, endIndex: i, price: activeLow.price, internal });
      const obIdx = pickDisplacedObIndex(candles, i, activeLow.index, "bear");
      const obBar = candles[obIdx];
      obs.push({
        kind: "OB",
        direction: "bear",
        top: obBar.high,
        bottom: Math.min(candleOpen(obBar), obBar.close),
        startIndex: obIdx,
        endIndex: evalEnd - 1,
        confirmIndex: i,
        mitigated: false,
        internal,
      });
    }
  }

  const trimmedObs = (settings.hideMitigatedZones ? obs.filter((o) => !o.mitigated) : obs).slice(-maxObs);
  return {
    trend: trendNum === 1 ? "BULL" : trendNum === -1 ? "BEAR" : "NEUTRAL",
    swings,
    breaks: breaks.slice(-maxBreaks),
    sweeps: sweeps.slice(-settings.maxLiquidityLevels),
    orderBlocks: trimmedObs,
    lastHigh,
    lastLow,
  };
}

function isDupOfExternal(
  br: SmcStructureBreak,
  extBreaks: SmcStructureBreak[],
  extKeys: Set<string>
): boolean {
  if (extKeys.has(`${br.startIndex}|${br.endIndex}|${br.direction}`)) return true;
  for (const ext of extBreaks) {
    if (ext.direction !== br.direction) continue;
    const tol = Math.max(0.05, Math.abs(ext.price) * 0.0015);
    if (Math.abs(ext.endIndex - br.endIndex) <= 1 && Math.abs(ext.price - br.price) <= tol) {
      return true;
    }
  }
  return false;
}

function detectEqualPools(
  candles: FootprintCandle[],
  swings: SmcSwingPoint[],
  evalEnd: number,
  settings: SmcSettings
): SmcLiquidityPool[] {
  const minSpacing = Math.max(2, settings.swingLength);
  const pools: SmcLiquidityPool[] = [];

  for (const side of ["high", "low"] as const) {
    const pivots = swings.filter((s) => s.kind === side);
    const used = new Set<number>();
    for (let a = 0; a < pivots.length; a++) {
      if (used.has(a)) continue;
      const anchor = pivots[a];
      const tol = Math.max(0.01, Math.abs(anchor.price) * (settings.liquidityTolerancePct / 100));
      let level = anchor.price;
      let lastIdx = anchor.index;
      let touches = 1;
      for (let b = a + 1; b < pivots.length; b++) {
        if (used.has(b)) continue;
        const cand = pivots[b];
        if (cand.index - lastIdx < minSpacing) continue;
        if (Math.abs(cand.price - level) > tol) continue;
        // Unbroken-between guard: reject if price traded beyond the pair between touches.
        let brokenBetween = false;
        const hiBound = Math.max(level, cand.price) + tol;
        const loBound = Math.min(level, cand.price) - tol;
        for (let k = lastIdx + 1; k < cand.index; k++) {
          if (side === "high" ? candles[k].high > hiBound : candles[k].low < loBound) {
            brokenBetween = true;
            break;
          }
        }
        if (brokenBetween) continue;
        used.add(b);
        level = side === "high" ? Math.max(level, cand.price) : Math.min(level, cand.price);
        lastIdx = cand.index;
        touches++;
      }
      if (touches < 2) continue;
      used.add(a);
      const confirmIndex = Math.min(evalEnd - 1, lastIdx + settings.swingLength);
      let swept = false;
      let endIndex = evalEnd - 1;
      for (let k = lastIdx + 1; k < evalEnd; k++) {
        if (side === "high" ? candles[k].high > level + tol : candles[k].low < level - tol) {
          swept = true;
          endIndex = k;
          break;
        }
      }
      pools.push({
        kind: side === "high" ? "EQH" : "EQL",
        price: level,
        startIndex: anchor.index,
        endIndex,
        confirmIndex,
        touches,
        swept,
      });
    }
  }

  const active = pools.filter((p) => !p.swept).slice(-settings.maxLiquidityLevels);
  const swept = settings.hideSweptLiquidity
    ? []
    : pools.filter((p) => p.swept).slice(-settings.maxLiquidityLevels);
  return [...active, ...swept];
}

function detectFvgs(
  candles: FootprintCandle[],
  evalEnd: number,
  settings: SmcSettings,
  forceKeepBroken = false,
  budgetOverride?: number
): SmcZone[] {
  const intraday = isIntradaySeries(candles);
  const active: SmcZone[] = [];
  const broken: SmcZone[] = [];
  const hideMit = forceKeepBroken ? false : settings.hideMitigatedZones && !settings.showBrokenFvg;
  const maxEach = budgetOverride ?? settings.maxZones;

  for (let i = 2; i < evalEnd; i++) {
    const c0 = candles[i - 2];
    const c1 = candles[i - 1];
    const c2 = candles[i];
    if (intraday) {
      const d0 = istDayKey(c0.openTime);
      if (istDayKey(c1.openTime) !== d0 || istDayKey(c2.openTime) !== d0) continue;
    }
    const ref = Math.max(0.01, Math.abs(c2.close));
    const minGap = ref * (settings.minFvgPct / 100);
    let zone: SmcZone | null = null;
    if (c2.low > c0.high && c2.low - c0.high >= minGap) {
      zone = {
        kind: "FVG",
        direction: "bull",
        top: c2.low,
        bottom: c0.high,
        startIndex: i - 1,
        endIndex: evalEnd - 1,
        confirmIndex: i,
        mitigated: false,
      };
    } else if (c0.low > c2.high && c0.low - c2.high >= minGap) {
      zone = {
        kind: "FVG",
        direction: "bear",
        top: c0.low,
        bottom: c2.high,
        startIndex: i - 1,
        endIndex: evalEnd - 1,
        confirmIndex: i,
        mitigated: false,
      };
    }
    if (!zone) continue;
    const mid = (zone.top + zone.bottom) / 2;
    for (let k = i + 1; k < evalEnd; k++) {
      const b = candles[k];
      const hit =
        settings.fvgMitigationMode === "touch"
          ? zone.direction === "bull" ? b.low <= zone.top : b.high >= zone.bottom
          : settings.fvgMitigationMode === "midpoint"
            ? zone.direction === "bull" ? b.low <= mid : b.high >= mid
            : zone.direction === "bull" ? b.low <= zone.bottom : b.high >= zone.top;
      if (hit) {
        zone.mitigated = true;
        zone.endIndex = k;
        break;
      }
    }
    if (zone.mitigated) {
      if (!hideMit) broken.push(zone);
    } else {
      active.push(zone);
    }
  }

  return [...active.slice(-maxEach), ...broken.slice(-maxEach)];
}

// ── Next-candle heuristic projection ────────────────────────

function computePredictionCandle(
  candles: FootprintCandle[],
  evalEnd: number,
  ctx: {
    extTrend: SmcTrend;
    intTrend: SmcTrend;
    breaks: SmcStructureBreak[];
    sweeps: SmcLiquiditySweep[];
    pools: SmcLiquidityPool[];
    fvgs: SmcZone[];
    orderBlocks: SmcZone[];
    pd: SmcPremiumDiscount | null;
  }
): SmcPredictionCandle | null {
  if (evalEnd < 6) return null;
  const lastIdx = evalEnd - 1;
  const last = candles[lastIdx];
  const prev = candles[lastIdx - 1];
  const open = last.close;
  const atr = Math.max(0.0001, computeAtr(candles, evalEnd, 14));
  const lastOpen = candleOpen(last);
  const lastBody = Math.abs(last.close - lastOpen);
  const lastRange = Math.max(0.0001, last.high - last.low);
  const lastBull = last.close > lastOpen;
  const lastBear = last.close < lastOpen;
  const lowerWick = Math.min(lastOpen, last.close) - last.low;
  const upperWick = last.high - Math.max(lastOpen, last.close);
  const isLowerReject =
    lowerWick >= Math.max(atr * 0.22, lastBody * 1.25) &&
    last.close >= last.low + lastRange * 0.5;
  const isUpperReject =
    upperWick >= Math.max(atr * 0.22, lastBody * 1.25) &&
    last.close <= last.high - lastRange * 0.5;

  let score = 0;
  const reasons: Array<{ w: number; tag: string }> = [];
  const add = (delta: number, tag: string) => {
    score += delta;
    reasons.push({ w: Math.abs(delta), tag });
  };

  // External & internal trends
  if (ctx.extTrend === "BULL") add(14, "EXT BULL");
  else if (ctx.extTrend === "BEAR") add(-14, "EXT BEAR");
  if (ctx.intTrend === "BULL") add(8, "INT BULL");
  else if (ctx.intTrend === "BEAR") add(-8, "INT BEAR");

  // Live streak (up to 5 bars)
  let streak = 0;
  const streakDir = lastBull ? 1 : lastBear ? -1 : 0;
  if (streakDir !== 0) {
    for (let k = lastIdx; k >= Math.max(0, lastIdx - 4); k--) {
      const op = candleOpen(candles[k]);
      const d = candles[k].close > op ? 1 : candles[k].close < op ? -1 : 0;
      if (d !== streakDir) break;
      streak++;
    }
    if (streak >= 3) add(streakDir * 24, `${streak}x ${streakDir > 0 ? "Bull" : "Bear"} Bars`);
    else if (streak === 2) add(streakDir * 14, `2x ${streakDir > 0 ? "Bull" : "Bear"} Bars`);
  }

  // Displacement
  if (lastBody >= atr * 0.85) {
    if (lastBull && last.close >= last.high - lastRange * 0.3) add(22, "Bull Displacement");
    else if (lastBear && last.close <= last.low + lastRange * 0.3) add(-22, "Bear Displacement");
  }

  // Range break
  if (last.close > prev.high) add(16, "Closed > Prev High");
  else if (last.close < prev.low) add(-16, "Closed < Prev Low");

  // 5-bar slope
  const sma5Start = Math.max(0, evalEnd - 5);
  let sma5Sum = 0;
  for (let k = sma5Start; k < evalEnd; k++) sma5Sum += candles[k].close;
  const sma5 = sma5Sum / Math.max(1, evalEnd - sma5Start);
  const momentum = evalEnd >= 4 ? open - candles[evalEnd - 4].close : 0;
  if (open > sma5 && momentum > 0) add(10, "Above 5-Bar Avg");
  else if (open < sma5 && momentum < 0) add(-10, "Below 5-Bar Avg");

  // Relative volume
  if (last.volume > 0 && last.close !== lastOpen) {
    let vSum = 0;
    let vCount = 0;
    for (let k = Math.max(0, lastIdx - 20); k < lastIdx; k++) {
      if (candles[k].volume > 0) {
        vSum += candles[k].volume;
        vCount++;
      }
    }
    if (vCount > 0 && last.volume >= (vSum / vCount) * 1.2) {
      add(lastBull ? 8 : -8, lastBull ? "High Vol Bull" : "High Vol Bear");
    }
  }

  // Recent external break
  const lastBreak = ctx.breaks[ctx.breaks.length - 1];
  let recentBreakTag: string | null = null;
  if (lastBreak && lastIdx - lastBreak.endIndex <= 8) {
    const d = lastBreak.direction === "bull" ? 1 : -1;
    add(d * (lastBreak.kind === "CHoCH" ? 16 : 10), `${lastBreak.direction.toUpperCase()} ${lastBreak.kind}`);
    if (lastIdx - lastBreak.endIndex <= 6) recentBreakTag = `${lastBreak.kind} CONT`;
  }

  // Recent liquidity sweep
  const lastSweep = ctx.sweeps[ctx.sweeps.length - 1];
  const hasRecentBsl = Boolean(lastSweep && lastSweep.kind === "BSL" && lastIdx - lastSweep.sweepIndex <= 6);
  const hasRecentSsl = Boolean(lastSweep && lastSweep.kind === "SSL" && lastIdx - lastSweep.sweepIndex <= 6);
  if (hasRecentBsl) add(-18, "BSL Sweep");
  else if (hasRecentSsl) add(18, "SSL Sweep");

  // Zone breakouts & taps
  const near = atr * 0.35;
  const allZones = [...ctx.fvgs, ...ctx.orderBlocks];
  let scenario: string | null = null;

  for (const z of allZones) {
    if (z.mitigated && z.endIndex !== lastIdx) continue;
    const prevInsideOrPast = prev.close >= z.bottom - near && prev.close <= z.top + near;
    if (prevInsideOrPast && lastBody >= atr * 0.35) {
      if (z.direction === "bear" && last.close > z.top) {
        add(18, `Broke ${z.kind} Up`);
        scenario = z.kind === "FVG" ? "IFVG BREAK" : "OB BREAK";
        break;
      }
      if (z.direction === "bull" && last.close < z.bottom) {
        add(-18, `Broke ${z.kind} Down`);
        scenario = z.kind === "FVG" ? "IFVG BREAK" : "OB BREAK";
        break;
      }
    }
  }

  const tapZone = (dir: SmcDirection) =>
    allZones.find((z) => !z.mitigated && z.direction === dir && last.high >= z.bottom - near && last.low <= z.top + near);
  const supplyTap = tapZone("bear");
  const demandTap = tapZone("bull");
  let supplyReact = false;
  let demandReact = false;

  if (supplyTap && !demandTap) {
    if (isUpperReject || lastBear) {
      add(-30, `Reject at ${supplyTap.kind}`);
      scenario = scenario ?? `${supplyTap.kind} REJECT`;
      supplyReact = true;
    } else if (momentum >= 0) {
      add(-22, "Supply Tap");
      scenario = scenario ?? `${supplyTap.kind} SUPPLY`;
    } else {
      add(-18, "In Supply");
      scenario = scenario ?? `${supplyTap.kind} SUPPLY`;
    }
    if (hasRecentBsl) {
      add(-14, "A+ BSL Sweep + Supply");
      scenario = scenario ?? "BSL+SUPPLY";
    }
  } else if (demandTap && !supplyTap) {
    if (isLowerReject || lastBull) {
      add(30, `Bounce at ${demandTap.kind}`);
      scenario = scenario ?? `${demandTap.kind} BOUNCE`;
      demandReact = true;
    } else if (momentum <= 0) {
      add(22, "Demand Tap");
      scenario = scenario ?? `${demandTap.kind} DEMAND`;
    } else {
      add(18, "In Demand");
      scenario = scenario ?? `${demandTap.kind} DEMAND`;
    }
    if (hasRecentSsl) {
      add(14, "A+ SSL Sweep + Demand");
      scenario = scenario ?? "SSL+DEMAND";
    }
  }

  // Draw on liquidity (unfilled FVG magnet)
  let zoneMagnet: number | undefined;
  if (!supplyTap && !demandTap) {
    const fvgAhead = ctx.fvgs.find((z) => {
      if (z.mitigated) return false;
      const mid = (z.top + z.bottom) / 2;
      if (momentum > 0 && lastBull && z.direction === "bear" && mid > open && mid - open <= atr * 1.6) return true;
      if (momentum < 0 && lastBear && z.direction === "bull" && mid < open && open - mid <= atr * 1.6) return true;
      return false;
    });
    if (fvgAhead) {
      const mid = (fvgAhead.top + fvgAhead.bottom) / 2;
      zoneMagnet = mid;
      add(mid > open ? 10 : -10, mid > open ? "Drawn to Bear FVG" : "Drawn to Bull FVG");
      scenario = scenario ?? "DRAW->FVG";
    }
  }

  // Premium / Discount (only when stabilizing to avoid catching falling knives)
  if (ctx.pd) {
    if (open < ctx.pd.equilibrium && (demandReact || lastBull || isLowerReject)) {
      add(demandTap ? 14 : 8, demandTap ? "Discount (+ Demand)" : "Discount");
    } else if (open > ctx.pd.equilibrium && (supplyReact || lastBear || isUpperReject)) {
      add(supplyTap ? -14 : -8, supplyTap ? "Premium (+ Supply)" : "Premium");
    }
  }

  const clampedScore = Math.max(-100, Math.min(100, Math.round(score)));
  const direction: SmcTrend = clampedScore >= 20 ? "BULL" : clampedScore <= -20 ? "BEAR" : "NEUTRAL";
  const strength = Math.min(1, Math.abs(clampedScore) / 90);
  const confidence = direction === "NEUTRAL" ? 50 : Math.min(72, Math.round(52 + strength * 20));

  if (!scenario) {
    if (direction === "NEUTRAL") scenario = "CONFLICT";
    else if (hasRecentBsl && direction === "BEAR") scenario = "BSL REVERSAL";
    else if (hasRecentSsl && direction === "BULL") scenario = "SSL REVERSAL";
    else if (streak >= 3) scenario = direction === "BULL" ? "BULL MOM" : "BEAR MOM";
    else if (recentBreakTag) scenario = recentBreakTag;
    else scenario = `${ctx.extTrend !== "NEUTRAL" ? ctx.extTrend : "BIAS"} FLOW`;
  }

  let body = atr * (0.22 + 0.48 * strength);
  let magnetPrice: number | undefined;
  if (direction !== "NEUTRAL") {
    const poolAhead = ctx.pools.find((pool) => {
      if (pool.swept) return false;
      if (direction === "BULL" && pool.kind === "EQH" && pool.price > open && pool.price - open <= atr * 1.8) return true;
      if (direction === "BEAR" && pool.kind === "EQL" && pool.price < open && open - pool.price <= atr * 1.8) return true;
      return false;
    });
    if (poolAhead) {
      magnetPrice = poolAhead.price;
      const dist = Math.abs(poolAhead.price - open);
      body = Math.min(atr * 1.15, Math.max(body, dist * 0.72));
    } else if (zoneMagnet !== undefined) {
      magnetPrice = zoneMagnet;
      const dist = Math.abs(zoneMagnet - open);
      body = Math.min(atr * 1.1, Math.max(atr * 0.25, dist * 0.85));
    }
  }

  let close = open;
  let high = open + atr * 0.35;
  let low = open - atr * 0.35;
  if (direction === "BULL") {
    close = open + body;
    high = close + atr * 0.22;
    low = open - atr * (demandReact ? 0.28 : 0.16);
  } else if (direction === "BEAR") {
    close = open - body;
    low = close - atr * 0.22;
    high = open + atr * (supplyReact ? 0.28 : 0.16);
  }

  reasons.sort((a, b) => b.w - a.w);
  return {
    direction,
    confidence,
    score: clampedScore,
    scenario,
    reasons: reasons.slice(0, 4).map((r) => r.tag),
    open,
    high,
    low,
    close,
    magnetPrice,
  };
}

// ── Main entry point ────────────────────────────────────────

export function computeSmcStructure(
  candles: FootprintCandle[],
  rawSettings?: Partial<SmcSettings>
): SmcStructureResult {
  const settings = normalizeSmcSettings(rawSettings);
  if (!settings.enabled || candles.length < 6) return emptySmcResult();

  const evalEnd = settings.closedBarsOnly && candles.length >= 7 ? candles.length - 1 : candles.length;
  const ext = runStructurePass(candles, evalEnd, settings.swingLength, false, settings, settings.maxStructureBreaks, settings.maxZones);

  const intLen = Math.min(settings.internalLength, Math.max(1, settings.swingLength - 1));
  const needInternal = settings.showInternal || settings.showPredictionCandle || settings.internalSwingLabels || settings.internalOrderBlocks;
  const internal = needInternal
    ? runStructurePass(candles, evalEnd, intLen, true, settings, settings.maxInternalBreaks, Math.min(settings.maxZones, 6))
    : null;

  const extKeys = new Set(ext.breaks.map((b) => `${b.startIndex}|${b.endIndex}|${b.direction}`));
  const internalBreaks = internal
    ? internal.breaks.filter((b) => !isDupOfExternal(b, ext.breaks, extKeys))
    : [];
  const extSwingKeys = new Set(ext.swings.map((s) => `${s.index}|${s.kind}`));
  const internalSwingPoints = internal && settings.internalSwingLabels
    ? internal.swings.filter((s) => !extSwingKeys.has(`${s.index}|${s.kind}`)).slice(-24)
    : [];
  const extObKeys = new Set(ext.orderBlocks.map((o) => `${o.startIndex}|${o.direction}`));
  const internalOrderBlocks = internal && settings.internalOrderBlocks
    ? internal.orderBlocks.filter((o) => !extObKeys.has(`${o.startIndex}|${o.direction}`))
    : [];

  const liquidityPools = detectEqualPools(candles, ext.swings, evalEnd, settings);
  const fvgs = detectFvgs(candles, evalEnd, settings);
  const allFvgsForPred = settings.showPredictionCandle
    ? detectFvgs(candles, evalEnd, settings, true, Math.max(settings.maxZones, 40))
    : fvgs;

  // Premium / Discount / EQ 50% range
  let pd: SmcPremiumDiscount | null = null;
  if (ext.lastHigh && ext.lastLow && ext.lastHigh.price > ext.lastLow.price) {
    pd = {
      high: ext.lastHigh.price,
      low: ext.lastLow.price,
      equilibrium: (ext.lastHigh.price + ext.lastLow.price) / 2,
      startIndex: Math.min(ext.lastHigh.index, ext.lastLow.index),
    };
  } else {
    const start = Math.max(0, evalEnd - 60);
    let hi = -Infinity;
    let lo = Infinity;
    for (let i = start; i < evalEnd; i++) {
      if (candles[i].high > hi) hi = candles[i].high;
      if (candles[i].low < lo) lo = candles[i].low;
    }
    if (hi > lo && Number.isFinite(hi) && Number.isFinite(lo)) {
      pd = { high: hi, low: lo, equilibrium: (hi + lo) / 2, startIndex: start };
    }
  }

  const predictionCandle = settings.showPredictionCandle
    ? computePredictionCandle(candles, evalEnd, {
        extTrend: ext.trend,
        intTrend: internal?.trend ?? "NEUTRAL",
        breaks: ext.breaks,
        sweeps: ext.sweeps,
        pools: liquidityPools,
        fvgs: allFvgsForPred,
        orderBlocks: ext.orderBlocks,
        pd,
      })
    : null;

  // Strictly causal historical projection backtest
  const historicalPredictions: SmcHistoricalPrediction[] = [];
  let predictionStats: SmcPredictionStats | null = null;
  if (settings.showPredictionCandle && settings.showPredictionHistory && candles.length >= 12) {
    const startBar = Math.max(10, evalEnd - settings.predictionHistoryCount);
    let hits = 0;
    let total = 0;
    for (let t = startBar; t < evalEnd; t++) {
      const priorSlice = candles.slice(0, t);
      const priorMainBreaks = ext.breaks.filter((b) => b.endIndex < t);
      const priorIntBreaks = internal ? internal.breaks.filter((b) => b.endIndex < t) : [];
      const priorExtTrend: SmcTrend = priorMainBreaks.length
        ? priorMainBreaks[priorMainBreaks.length - 1].direction === "bull" ? "BULL" : "BEAR"
        : "NEUTRAL";
      const priorIntTrend: SmcTrend = priorIntBreaks.length
        ? priorIntBreaks[priorIntBreaks.length - 1].direction === "bull" ? "BULL" : "BEAR"
        : "NEUTRAL";
      const priorSweeps = ext.sweeps.filter((s) => s.sweepIndex < t);
      const priorPools = liquidityPools
        .filter((p) => p.confirmIndex < t)
        .map((p) => (p.swept && p.endIndex >= t ? { ...p, swept: false, endIndex: t - 1 } : p));
      const priorObs = ext.orderBlocks
        .filter((o) => o.confirmIndex < t)
        .map((o) => (o.mitigated && o.endIndex >= t ? { ...o, mitigated: false, endIndex: t - 1 } : o));
      const priorFvgs = allFvgsForPred
        .filter((f) => f.startIndex < t - 1)
        .map((f) => (f.mitigated && f.endIndex >= t ? { ...f, mitigated: false, endIndex: t - 1 } : f));
      const priorHigh = [...ext.swings].reverse().find((s) => s.kind === "high" && s.index + settings.swingLength < t);
      const priorLow = [...ext.swings].reverse().find((s) => s.kind === "low" && s.index + settings.swingLength < t);
      const priorPd =
        priorHigh && priorLow && priorHigh.price > priorLow.price
          ? {
              high: priorHigh.price,
              low: priorLow.price,
              equilibrium: (priorHigh.price + priorLow.price) / 2,
              startIndex: Math.min(priorHigh.index, priorLow.index),
            }
          : null;
      const pred = computePredictionCandle(priorSlice, t, {
        extTrend: priorExtTrend,
        intTrend: priorIntTrend,
        breaks: priorMainBreaks,
        sweeps: priorSweeps,
        pools: priorPools,
        fvgs: priorFvgs,
        orderBlocks: priorObs,
        pd: priorPd,
      });
      if (!pred) continue;
      const actual = candles[t];
      const actualDir: SmcTrend =
        actual.close > candleOpen(actual) ? "BULL" : actual.close < candleOpen(actual) ? "BEAR" : "NEUTRAL";
      let hit: boolean | null = null;
      if (pred.direction !== "NEUTRAL") {
        hit = actualDir === pred.direction;
        total++;
        if (hit) hits++;
      }
      historicalPredictions.push({
        index: t,
        direction: pred.direction,
        confidence: pred.confidence,
        open: pred.open,
        high: pred.high,
        low: pred.low,
        close: pred.close,
        hit,
      });
    }
    predictionStats = {
      hits,
      total,
      accuracyPct: total > 0 ? Math.round((hits / total) * 100) : 0,
    };
  }

  return {
    externalTrend: ext.trend,
    internalTrend: internal?.trend ?? "NEUTRAL",
    swingPoints: settings.showExternal ? ext.swings : [],
    internalSwingPoints,
    breaks: settings.showExternal ? ext.breaks : [],
    internalBreaks: settings.showInternal ? internalBreaks : [],
    liquidityPools: settings.showLiquidityPools ? liquidityPools : [],
    liquiditySweeps: settings.showLiquiditySweeps ? ext.sweeps : [],
    fvgs: settings.showFvg ? fvgs : [],
    orderBlocks: settings.showExternal && settings.showOrderBlocks ? ext.orderBlocks : [],
    internalOrderBlocks,
    premiumDiscount: pd,
    predictionCandle,
    historicalPredictions,
    predictionStats,
  };
}
