// ============================================================
// SMC STRATEGY
// Turns causal SMC structure into entry / exit signals and
// applies the user's quantity, loss, and SL/TP percentages.
// Analysis and execution workers both call this pure logic.
// ============================================================

import {
  computeSmcStructure,
  type SmcSettings,
  type SmcStructureResult,
  type SmcZone,
} from "@/lib/engine/smc";
import { TIMEFRAME_OPTIONS, type FootprintCandle, type Timeframe } from "@/lib/types/market";

export type StrategyTimeframe = "chart" | Timeframe;
export type SmcStrategyId =
  | "sweepReversal"
  | "zoneRetest"
  | "bosContinuation"
  | "chochReversal"
  | "premiumDiscount"
  | "obReversal"
  | "fvgRetracement";

export const SMC_STRATEGY_OPTIONS: { id: SmcStrategyId; label: string; hint: string }[] = [
  { id: "chochReversal", label: "CHoCH Reversal", hint: "Trade the first structure shift against the old trend" },
  { id: "obReversal", label: "OB Reversal", hint: "Reverse from an unmitigated order block" },
  { id: "sweepReversal", label: "Liquidity Sweep Reversal", hint: "SSL or BSL sweep, then a confirming close" },
  { id: "bosContinuation", label: "BOS Continuation", hint: "Join the trend after a break of structure pullback" },
  { id: "fvgRetracement", label: "FVG Retracement", hint: "Continue after price retraces into a fair value gap" },
  { id: "zoneRetest", label: "Zone Retest", hint: "Retest an unmitigated order block or fair value gap" },
  { id: "premiumDiscount", label: "Premium / discount", hint: "Buy discount and sell premium with confirmation" },
];

const STRATEGY_IDS = new Set<string>(SMC_STRATEGY_OPTIONS.map((item) => item.id));

export interface SmcStrategyConditions {
  primary: boolean;
  liquiditySweep: boolean;
  orderBlock: boolean;
  fairValueGap: boolean;
  structureValidation: boolean;
}

export interface SmcStrategyStructure {
  confirmation: string;
  obType: string;
  fvgType: string;
  displacement: number;
}

export interface SmcStrategyConfluence {
  htfAlignment: boolean;
  primaryConfirmed: boolean;
  validOrderBlock: boolean;
  activeFvg: boolean;
  liquiditySweep: boolean;
  sessionTiming: boolean;
  entryCandle: boolean;
  minScore: number;
}

export interface SmcStrategyWeights {
  htfAlignment: number;
  primaryConfirmed: number;
  validOrderBlock: number;
  activeFvg: number;
  liquiditySweep: number;
  sessionTiming: number;
  entryCandle: number;
}

export interface SmcStrategyRules {
  conditions: SmcStrategyConditions;
  structure: SmcStrategyStructure;
  confluence: SmcStrategyConfluence;
  weights: SmcStrategyWeights;
  group: "reversal" | "continuation";
  inSession: boolean;
}

export interface SmcStrategySettings {
  enabled: boolean;
  strategies: SmcStrategyId[];
  scripts: string[];
  timeframe: StrategyTimeframe;
  scanIntervalSec: number;
  qty: number;
  minLossPct: number;
  maxLossPct: number;
  slPct: number;
  tpPct: number;
  cooldownSec: number;
  maxOpen: number;
  rules: SmcStrategyRules | null;
}

export interface SavedAlgo extends SmcStrategySettings {
  id: string;
  name: string;
}

export interface StrategyBook {
  enabled: boolean;
  algos: SavedAlgo[];
  selectedAlgoId: string | null;
}

export interface SmcStrategyBar {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SmcTradeSignal {
  action: "open" | "close" | "hold";
  side?: "buy" | "sell";
  reason: string;
  entry?: number;
  sl?: number;
  tp?: number;
  score: number;
  strategyId?: SmcStrategyId;
  algoId?: string;
  algoName?: string;
}

export interface SmcOpenTrade {
  id: string;
  symbol: string;
  side: "buy" | "sell";
  entryPrice: number;
}

export interface SmcExecutionCommand {
  action: "open" | "close" | "hold";
  symbol: string;
  side?: "buy" | "sell";
  qty?: number;
  entry?: number;
  sl?: number;
  tp?: number;
  orderId?: string;
  reason: string;
  strategyId?: SmcStrategyId;
  algoId?: string;
  algoName?: string;
}

export function smcStrategyLabel(id: string | null | undefined): string | null {
  return SMC_STRATEGY_OPTIONS.find((item) => item.id === id)?.label ?? null;
}

export const DEFAULT_SMC_STRATEGY_SETTINGS: SmcStrategySettings = {
  enabled: false,
  strategies: ["chochReversal", "obReversal", "sweepReversal", "bosContinuation", "fvgRetracement"],
  scripts: [],
  timeframe: "chart",
  scanIntervalSec: 15,
  qty: 0.01,
  minLossPct: 0.3,
  maxLossPct: 1.5,
  slPct: 0.6,
  tpPct: 1.2,
  cooldownSec: 60,
  maxOpen: 3,
  rules: null,
};

const DEFAULT_RULE_WEIGHTS: SmcStrategyWeights = {
  htfAlignment: 2,
  primaryConfirmed: 2,
  validOrderBlock: 2,
  activeFvg: 1,
  liquiditySweep: 1,
  sessionTiming: 1,
  entryCandle: 1,
};

function asBool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asWeight(value: unknown, fallback: number): number {
  return Math.round(asFinite(value, fallback, 0, 3));
}

export function sanitizeSmcStrategyRules(saved: unknown): SmcStrategyRules | null {
  if (!saved || typeof saved !== "object") return null;
  const raw = saved as Partial<SmcStrategyRules>;
  const conditions = raw.conditions && typeof raw.conditions === "object" ? raw.conditions : {};
  const structure = raw.structure && typeof raw.structure === "object" ? raw.structure : {};
  const confluence = raw.confluence && typeof raw.confluence === "object" ? raw.confluence : {};
  const weights = raw.weights && typeof raw.weights === "object" ? raw.weights : {};
  return {
    conditions: {
      primary: asBool((conditions as SmcStrategyConditions).primary, true),
      liquiditySweep: asBool((conditions as SmcStrategyConditions).liquiditySweep, true),
      orderBlock: asBool((conditions as SmcStrategyConditions).orderBlock, true),
      fairValueGap: asBool((conditions as SmcStrategyConditions).fairValueGap, true),
      structureValidation: asBool((conditions as SmcStrategyConditions).structureValidation, true),
    },
    structure: {
      confirmation: typeof (structure as SmcStrategyStructure).confirmation === "string" ? (structure as SmcStrategyStructure).confirmation : "close",
      obType: typeof (structure as SmcStrategyStructure).obType === "string" ? (structure as SmcStrategyStructure).obType : "lastOpposite",
      fvgType: typeof (structure as SmcStrategyStructure).fvgType === "string" ? (structure as SmcStrategyStructure).fvgType : "three",
      displacement: asFinite((structure as SmcStrategyStructure).displacement, 1.5, 0.5, 5),
    },
    confluence: {
      htfAlignment: asBool((confluence as SmcStrategyConfluence).htfAlignment, true),
      primaryConfirmed: asBool((confluence as SmcStrategyConfluence).primaryConfirmed, true),
      validOrderBlock: asBool((confluence as SmcStrategyConfluence).validOrderBlock, true),
      activeFvg: asBool((confluence as SmcStrategyConfluence).activeFvg, true),
      liquiditySweep: asBool((confluence as SmcStrategyConfluence).liquiditySweep, true),
      sessionTiming: asBool((confluence as SmcStrategyConfluence).sessionTiming, true),
      entryCandle: asBool((confluence as SmcStrategyConfluence).entryCandle, true),
      minScore: Math.round(asFinite((confluence as SmcStrategyConfluence).minScore, 6, 1, 10)),
    },
    weights: {
      htfAlignment: asWeight((weights as SmcStrategyWeights).htfAlignment, DEFAULT_RULE_WEIGHTS.htfAlignment),
      primaryConfirmed: asWeight((weights as SmcStrategyWeights).primaryConfirmed, DEFAULT_RULE_WEIGHTS.primaryConfirmed),
      validOrderBlock: asWeight((weights as SmcStrategyWeights).validOrderBlock, DEFAULT_RULE_WEIGHTS.validOrderBlock),
      activeFvg: asWeight((weights as SmcStrategyWeights).activeFvg, DEFAULT_RULE_WEIGHTS.activeFvg),
      liquiditySweep: asWeight((weights as SmcStrategyWeights).liquiditySweep, DEFAULT_RULE_WEIGHTS.liquiditySweep),
      sessionTiming: asWeight((weights as SmcStrategyWeights).sessionTiming, DEFAULT_RULE_WEIGHTS.sessionTiming),
      entryCandle: asWeight((weights as SmcStrategyWeights).entryCandle, DEFAULT_RULE_WEIGHTS.entryCandle),
    },
    group: raw.group === "continuation" ? "continuation" : "reversal",
    inSession: raw.inSession !== false,
  };
}

export const STRATEGY_SCAN_PRESETS = [5, 15, 30, 60] as const;
export const STRATEGY_TIMEFRAME_OPTIONS: { value: StrategyTimeframe; label: string }[] = [
  { value: "chart", label: "Chart" },
  ...TIMEFRAME_OPTIONS,
];

const TIMEFRAMES = new Set<string>(["chart", ...TIMEFRAME_OPTIONS.map((item) => item.value)]);
const MIN_BARS = 30;
const RECENT_BARS = 6;

function asFinite(value: unknown, fallback: number, min: number, max: number): number {
  const next = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(next)) return fallback;
  return Math.min(max, Math.max(min, next));
}

function asStrategies(value: unknown): SmcStrategyId[] {
  if (!Array.isArray(value)) return [...DEFAULT_SMC_STRATEGY_SETTINGS.strategies];
  const seen = new Set<SmcStrategyId>();
  const out: SmcStrategyId[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !STRATEGY_IDS.has(item) || seen.has(item as SmcStrategyId)) continue;
    seen.add(item as SmcStrategyId);
    out.push(item as SmcStrategyId);
  }
  return out;
}

function asScripts(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const symbol = item.trim().toUpperCase();
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    out.push(symbol);
    if (out.length >= 20) break;
  }
  return out;
}

export function sanitizeSmcStrategySettings(saved: unknown): SmcStrategySettings {
  const raw = saved && typeof saved === "object" ? (saved as Partial<SmcStrategySettings>) : {};
  const minLossPct = Number(asFinite(raw.minLossPct, DEFAULT_SMC_STRATEGY_SETTINGS.minLossPct, 0.05, 20).toFixed(2));
  const maxLossPct = Number(
    asFinite(raw.maxLossPct, DEFAULT_SMC_STRATEGY_SETTINGS.maxLossPct, minLossPct, 50).toFixed(2)
  );
  const slPct = Number(asFinite(raw.slPct, DEFAULT_SMC_STRATEGY_SETTINGS.slPct, minLossPct, maxLossPct).toFixed(2));
  return {
    enabled: raw.enabled === true,
    strategies: asStrategies(raw.strategies),
    scripts: asScripts(raw.scripts),
    timeframe:
      typeof raw.timeframe === "string" && TIMEFRAMES.has(raw.timeframe)
        ? (raw.timeframe as StrategyTimeframe)
        : DEFAULT_SMC_STRATEGY_SETTINGS.timeframe,
    scanIntervalSec: Math.round(asFinite(raw.scanIntervalSec, DEFAULT_SMC_STRATEGY_SETTINGS.scanIntervalSec, 5, 300)),
    qty: Number(asFinite(raw.qty, DEFAULT_SMC_STRATEGY_SETTINGS.qty, 0.001, 1000).toFixed(4)),
    minLossPct,
    maxLossPct,
    slPct,
    tpPct: Number(asFinite(raw.tpPct, DEFAULT_SMC_STRATEGY_SETTINGS.tpPct, 0.05, 50).toFixed(2)),
    cooldownSec: Math.round(asFinite(raw.cooldownSec, DEFAULT_SMC_STRATEGY_SETTINGS.cooldownSec, 5, 3600)),
    maxOpen: Math.round(asFinite(raw.maxOpen, DEFAULT_SMC_STRATEGY_SETTINGS.maxOpen, 1, 20)),
    rules: sanitizeSmcStrategyRules(raw.rules),
  };
}

const MAX_SAVED_ALGOS = 20;

function asAlgoName(value: unknown, fallback: string): string {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, 40) : "";
  return name || fallback;
}

export function sanitizeSavedAlgo(saved: unknown, fallbackName = "Algo"): SavedAlgo {
  const raw = saved && typeof saved === "object" ? (saved as Partial<SavedAlgo>) : {};
  const settings = sanitizeSmcStrategySettings(raw);
  return {
    ...settings,
    id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim().slice(0, 64) : `algo-${Date.now().toString(36)}`,
    name: asAlgoName(raw.name, fallbackName),
  };
}

export function sanitizeStrategyBook(saved: unknown): StrategyBook {
  const raw = saved && typeof saved === "object" ? (saved as Record<string, unknown>) : {};
  const legacy = sanitizeSmcStrategySettings(raw.settings ?? raw);
  const incoming = Array.isArray(raw.algos) ? raw.algos : [];
  const seen = new Set<string>();
  const algos: SavedAlgo[] = [];
  for (const item of incoming) {
    const algo = sanitizeSavedAlgo(item, `Algo ${algos.length + 1}`);
    if (seen.has(algo.id)) continue;
    seen.add(algo.id);
    algos.push(algo);
    if (algos.length >= MAX_SAVED_ALGOS) break;
  }
  if (!Array.isArray(raw.algos) && !algos.length && (raw.settings || raw.strategies || raw.qty || raw.scripts)) {
    algos.push({
      ...legacy,
      id: "algo-default",
      name: "SMC algo",
      enabled: legacy.enabled,
    });
  }
  const selectedAlgoId =
    typeof raw.selectedAlgoId === "string" && algos.some((algo) => algo.id === raw.selectedAlgoId)
      ? raw.selectedAlgoId
      : algos[0]?.id ?? null;
  return {
    enabled: raw.enabled === true || (raw.enabled !== false && legacy.enabled && !Array.isArray(raw.algos)),
    algos,
    selectedAlgoId,
  };
}

export function algoOrderLabel(algoName: string | null | undefined, strategyId?: string | null): string | null {
  const setup = smcStrategyLabel(strategyId);
  if (algoName && setup) return `${algoName} · ${setup}`;
  return algoName || setup;
}

export function strategySmcSettings(): Partial<SmcSettings> {
  return {
    enabled: true,
    closedBarsOnly: true,
    showInternal: true,
    showFvg: true,
    showOrderBlocks: true,
    showLiquidityPools: true,
    showLiquiditySweeps: true,
    showPremiumDiscount: true,
    hideMitigatedZones: false,
    swingLength: 5,
    internalLength: 2,
  };
}

export function barsFromCandles(candles: FootprintCandle[]): SmcStrategyBar[] {
  return candles
    .filter((candle) => candle.close > 0 && candle.high > 0 && candle.low > 0)
    .map((candle) => ({
      openTime: candle.openTime,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      close: candle.close,
      volume: candle.volume,
    }));
}

function pctDistance(entry: number, price: number): number {
  if (!(entry > 0) || !(price > 0)) return 0;
  return (Math.abs(entry - price) / entry) * 100;
}

function nearZone(price: number, zone: SmcZone, padPct = 0.15): boolean {
  const pad = price * (padPct / 100);
  return price <= zone.top + pad && price >= zone.bottom - pad;
}

function lastClosed(candles: FootprintCandle[]): FootprintCandle | null {
  if (candles.length < 2) return candles[candles.length - 1] ?? null;
  const last = candles[candles.length - 1];
  return last.complete ? last : candles[candles.length - 2] ?? last;
}

function recentBreak(result: SmcStructureResult, direction: "bull" | "bear", kind: "BOS" | "CHoCH", lastIndex: number) {
  return [...result.breaks, ...result.internalBreaks].some(
    (item) => item.direction === direction && item.kind === kind && item.endIndex >= lastIndex - RECENT_BARS
  );
}

function recentSweep(result: SmcStructureResult, kind: "SSL" | "BSL", lastIndex: number) {
  return result.liquiditySweeps.find((item) => item.kind === kind && item.sweepIndex >= lastIndex - RECENT_BARS) ?? null;
}

function retestZone(result: SmcStructureResult, direction: "bull" | "bear", price: number, kind?: "OB" | "FVG"): SmcZone | null {
  const zones = [...result.orderBlocks, ...result.fvgs, ...result.internalOrderBlocks].filter(
    (zone) => zone.direction === direction && !zone.mitigated && (!kind || zone.kind === kind)
  );
  return zones.find((zone) => nearZone(price, zone)) ?? null;
}

function averageRange(candles: FootprintCandle[], length = 14): number {
  const slice = candles.slice(-length);
  if (!slice.length) return 0;
  return slice.reduce((sum, candle) => sum + Math.max(0, candle.high - candle.low), 0) / slice.length;
}

function candleConfirms(side: "buy" | "sell", last: FootprintCandle, confirmation: string): boolean {
  if (confirmation === "wick") return side === "buy" ? last.close >= last.open || last.low < last.open : last.close <= last.open || last.high > last.open;
  if (confirmation === "body") return side === "buy" ? last.close > last.open && last.close - last.open >= (last.high - last.low) * 0.45 : last.close < last.open && last.open - last.close >= (last.high - last.low) * 0.45;
  return side === "buy" ? last.close > last.open : last.close < last.open;
}

export function passesSmcConditions(
  side: "buy" | "sell",
  flags: { primary: boolean; sweep: boolean; orderBlock: boolean; fairValueGap: boolean; structure: boolean },
  rules: SmcStrategyRules | null
): boolean {
  if (!rules) return true;
  if (rules.conditions.primary && !flags.primary) return false;
  if (rules.conditions.liquiditySweep && !flags.sweep) return false;
  if (rules.conditions.orderBlock && !flags.orderBlock) return false;
  if (rules.conditions.fairValueGap && !flags.fairValueGap) return false;
  if (rules.conditions.structureValidation && !flags.structure) return false;
  return side === "buy" || side === "sell";
}

export function scoreSmcConfluence(
  flags: {
    htfAlignment: boolean;
    primaryConfirmed: boolean;
    validOrderBlock: boolean;
    activeFvg: boolean;
    liquiditySweep: boolean;
    sessionTiming: boolean;
    entryCandle: boolean;
  },
  rules: SmcStrategyRules | null
): number {
  if (!rules) return 0;
  const weights = rules.weights;
  const confluence = rules.confluence;
  let score = 0;
  if (confluence.htfAlignment && flags.htfAlignment) score += weights.htfAlignment;
  if (confluence.primaryConfirmed && flags.primaryConfirmed) score += weights.primaryConfirmed;
  if (confluence.validOrderBlock && flags.validOrderBlock) score += weights.validOrderBlock;
  if (confluence.activeFvg && flags.activeFvg) score += weights.activeFvg;
  if (confluence.liquiditySweep && flags.liquiditySweep) score += weights.liquiditySweep;
  if (confluence.sessionTiming && flags.sessionTiming) score += weights.sessionTiming;
  if (confluence.entryCandle && flags.entryCandle) score += weights.entryCandle;
  return Math.min(10, score);
}

function structureStop(
  side: "buy" | "sell",
  candles: FootprintCandle[],
  result: SmcStructureResult,
  zone: SmcZone | null,
  sweepPrice: number | null
): number | null {
  const last = lastClosed(candles);
  if (!last) return null;
  if (side === "buy") {
    const swing = [...result.swingPoints].reverse().find((item) => item.kind === "low");
    const candidates = [sweepPrice, zone?.bottom, swing?.price, last.low].filter((value): value is number => !!value && value > 0);
    return candidates.length ? Math.min(...candidates) : null;
  }
  const swing = [...result.swingPoints].reverse().find((item) => item.kind === "high");
  const candidates = [sweepPrice, zone?.top, swing?.price, last.high].filter((value): value is number => !!value && value > 0);
  return candidates.length ? Math.max(...candidates) : null;
}

export function applyRiskLevels(
  side: "buy" | "sell",
  entry: number,
  structureSl: number | null,
  settings: SmcStrategySettings
): { sl: number; tp: number } | null {
  if (!(entry > 0)) return null;
  const fallbackSl = side === "buy" ? entry * (1 - settings.slPct / 100) : entry * (1 + settings.slPct / 100);
  let sl = structureSl && ((side === "buy" && structureSl < entry) || (side === "sell" && structureSl > entry)) ? structureSl : fallbackSl;
  let risk = pctDistance(entry, sl);
  if (risk < settings.minLossPct) {
    sl = side === "buy" ? entry * (1 - settings.minLossPct / 100) : entry * (1 + settings.minLossPct / 100);
    risk = settings.minLossPct;
  }
  if (risk > settings.maxLossPct) return null;
  const tp = side === "buy" ? entry * (1 + settings.tpPct / 100) : entry * (1 - settings.tpPct / 100);
  return { sl, tp };
}

export function buildSmcTradeSignal(
  result: SmcStructureResult,
  candles: FootprintCandle[],
  settings: SmcStrategySettings,
  price: number,
  openSide?: "buy" | "sell" | null
): SmcTradeSignal {
  const last = lastClosed(candles);
  if (!last || !(price > 0) || candles.length < MIN_BARS) {
    return { action: "hold", reason: "Waiting for enough closed candles", score: 0 };
  }
  const lastIndex = candles.indexOf(last);
  const ssl = recentSweep(result, "SSL", lastIndex);
  const bsl = recentSweep(result, "BSL", lastIndex);
  const bullZone = retestZone(result, "bull", price);
  const bearZone = retestZone(result, "bear", price);
  const bullOb = retestZone(result, "bull", price, "OB");
  const bearOb = retestZone(result, "bear", price, "OB");
  const bullFvg = retestZone(result, "bull", price, "FVG");
  const bearFvg = retestZone(result, "bear", price, "FVG");
  const discount = !result.premiumDiscount || price <= result.premiumDiscount.equilibrium;
  const premium = !result.premiumDiscount || price >= result.premiumDiscount.equilibrium;
  const rules = settings.rules;
  const confirmation = rules?.structure.confirmation ?? "close";
  const atr = averageRange(candles);
  const displaced = !rules || atr <= 0 || last.high - last.low >= atr * Math.max(0.35, rules.structure.displacement * 0.25);
  const bullConfirm =
    candleConfirms("buy", last, confirmation) || recentBreak(result, "bull", "CHoCH", lastIndex) || recentBreak(result, "bull", "BOS", lastIndex);
  const bearConfirm =
    candleConfirms("sell", last, confirmation) || recentBreak(result, "bear", "CHoCH", lastIndex) || recentBreak(result, "bear", "BOS", lastIndex);

  if (openSide) return { action: "hold", reason: "Waiting for stop loss or take profit", score: 1 };
  if (!settings.strategies.length) return { action: "hold", reason: "Select a strategy", score: 0 };

  const candidates: SmcTradeSignal[] = [];
  const consider = (
    side: "buy" | "sell",
    strategyId: SmcStrategyId,
    reason: string,
    fallbackScore: number,
    zone: SmcZone | null,
    sweepPrice: number | null,
    flags: { primary: boolean; sweep: boolean; orderBlock: boolean; fairValueGap: boolean; structure: boolean }
  ) => {
    if (!passesSmcConditions(side, flags, rules)) return;
    if (rules?.conditions.structureValidation && !displaced) return;
    const htfAlignment =
      rules?.group === "continuation"
        ? side === "buy"
          ? result.externalTrend !== "BEAR"
          : result.externalTrend !== "BULL"
        : side === "buy"
          ? result.externalTrend !== "BULL"
          : result.externalTrend !== "BEAR";
    const score = rules
      ? scoreSmcConfluence(
          {
            htfAlignment,
            primaryConfirmed: flags.primary,
            validOrderBlock: flags.orderBlock,
            activeFvg: flags.fairValueGap,
            liquiditySweep: flags.sweep,
            sessionTiming: rules.inSession,
            entryCandle: flags.structure,
          },
          rules
        )
      : fallbackScore;
    if (rules && score < rules.confluence.minScore) return;
    const levels = applyRiskLevels(side, price, structureStop(side, candles, result, zone, sweepPrice), settings);
    if (!levels) return;
    candidates.push({ action: "open", side, reason, entry: price, sl: levels.sl, tp: levels.tp, score, strategyId });
  };
  const openLong = (strategyId: SmcStrategyId, reason: string, score: number, zone: SmcZone | null, sweepLow: number | null, primary: boolean) => {
    consider("buy", strategyId, reason, score, zone, sweepLow, {
      primary,
      sweep: !!ssl,
      orderBlock: !!bullOb,
      fairValueGap: !!bullFvg,
      structure: bullConfirm,
    });
  };
  const openShort = (strategyId: SmcStrategyId, reason: string, score: number, zone: SmcZone | null, sweepHigh: number | null, primary: boolean) => {
    consider("sell", strategyId, reason, score, zone, sweepHigh, {
      primary,
      sweep: !!bsl,
      orderBlock: !!bearOb,
      fairValueGap: !!bearFvg,
      structure: bearConfirm,
    });
  };

  if (settings.strategies.includes("sweepReversal")) {
    if (ssl && bullConfirm && discount) openLong("sweepReversal", "Sweep reversal · SSL sweep in discount", 4, bullZone, last.low, true);
    if (bsl && bearConfirm && premium) openShort("sweepReversal", "Sweep reversal · BSL sweep in premium", 4, bearZone, last.high, true);
  }
  if (settings.strategies.includes("obReversal")) {
    if (bullOb && bullConfirm && (ssl || discount)) {
      openLong("obReversal", "OB reversal · bullish order block", 3, bullOb, ssl ? last.low : null, true);
    }
    if (bearOb && bearConfirm && (bsl || premium)) {
      openShort("obReversal", "OB reversal · bearish order block", 3, bearOb, bsl ? last.high : null, true);
    }
  }
  if (settings.strategies.includes("fvgRetracement")) {
    if (bullFvg && bullConfirm && result.externalTrend !== "BEAR") {
      openLong("fvgRetracement", "FVG retracement · bullish fair value gap", 3, bullFvg, null, true);
    }
    if (bearFvg && bearConfirm && result.externalTrend !== "BULL") {
      openShort("fvgRetracement", "FVG retracement · bearish fair value gap", 3, bearFvg, null, true);
    }
  }
  if (settings.strategies.includes("zoneRetest")) {
    if (bullZone && bullConfirm && (result.externalTrend !== "BEAR" || discount)) {
      openLong("zoneRetest", "Zone retest · bullish order block or fair value gap", 3, bullZone, null, true);
    }
    if (bearZone && bearConfirm && (result.externalTrend !== "BULL" || premium)) {
      openShort("zoneRetest", "Zone retest · bearish order block or fair value gap", 3, bearZone, null, true);
    }
  }
  if (settings.strategies.includes("bosContinuation")) {
    if (result.externalTrend === "BULL" && recentBreak(result, "bull", "BOS", lastIndex) && (bullZone || discount) && bullConfirm) {
      openLong("bosContinuation", "BOS continuation · bullish pullback", 3, bullZone, ssl ? last.low : null, true);
    }
    if (result.externalTrend === "BEAR" && recentBreak(result, "bear", "BOS", lastIndex) && (bearZone || premium) && bearConfirm) {
      openShort("bosContinuation", "BOS continuation · bearish pullback", 3, bearZone, bsl ? last.high : null, true);
    }
  }
  if (settings.strategies.includes("chochReversal")) {
    if (recentBreak(result, "bull", "CHoCH", lastIndex) && bullConfirm && (ssl || discount)) {
      openLong("chochReversal", "CHoCH reversal · bullish structure shift", 4, bullZone, ssl ? last.low : null, true);
    }
    if (recentBreak(result, "bear", "CHoCH", lastIndex) && bearConfirm && (bsl || premium)) {
      openShort("chochReversal", "CHoCH reversal · bearish structure shift", 4, bearZone, bsl ? last.high : null, true);
    }
  }
  if (settings.strategies.includes("premiumDiscount")) {
    if (discount && bullConfirm && result.externalTrend !== "BEAR") {
      openLong("premiumDiscount", "Premium / discount · buy discount", 2, bullZone, ssl ? last.low : null, true);
    }
    if (premium && bearConfirm && result.externalTrend !== "BULL") {
      openShort("premiumDiscount", "Premium / discount · sell premium", 2, bearZone, bsl ? last.high : null, true);
    }
  }

  const best = candidates.sort((a, b) => b.score - a.score)[0];
  if (best) return best;
  return { action: "hold", reason: "No selected strategy has a setup", score: 0 };
}

export function evaluateSmcStrategy(
  candles: FootprintCandle[],
  settings: SmcStrategySettings,
  price: number,
  openSide?: "buy" | "sell" | null
): SmcTradeSignal {
  if (candles.length < MIN_BARS) return { action: "hold", reason: "Waiting for enough closed candles", score: 0 };
  const result = computeSmcStructure(candles, strategySmcSettings());
  return buildSmcTradeSignal(result, candles, settings, price, openSide);
}

export function unrealizedLossPct(side: "buy" | "sell", entry: number, price: number): number {
  if (!(entry > 0) || !(price > 0)) return 0;
  const move = side === "buy" ? (entry - price) / entry : (price - entry) / entry;
  return Math.max(0, move * 100);
}

export function decideSmcExecution(input: {
  settings: SmcStrategySettings;
  symbol: string;
  signal: SmcTradeSignal;
  price: number;
  openTrades: SmcOpenTrade[];
  lastEntryAt?: number;
  now?: number;
}): SmcExecutionCommand {
  const settings = sanitizeSmcStrategySettings(input.settings);
  const symbol = input.symbol.trim().toUpperCase();
  const now = input.now ?? Date.now();
  if (!settings.enabled) return { action: "hold", symbol, reason: "Strategy is off" };
  if (!settings.strategies.length) return { action: "hold", symbol, reason: "Select a strategy" };
  if (settings.scripts.length && !settings.scripts.includes(symbol)) {
    return { action: "hold", symbol, reason: "Script is not selected" };
  }

  const open = input.openTrades.find((trade) => trade.symbol.toUpperCase() === symbol);
  if (open) {
    return { action: "hold", symbol, orderId: open.id, side: open.side, reason: "Waiting for stop loss or take profit" };
  }

  if (input.signal.action !== "open" || !input.signal.side || !(input.signal.entry && input.signal.sl && input.signal.tp)) {
    return { action: "hold", symbol, reason: input.signal.reason };
  }
  if (input.openTrades.length >= settings.maxOpen) {
    return { action: "hold", symbol, reason: "Max open strategy trades reached" };
  }
  if (input.lastEntryAt && now - input.lastEntryAt < settings.cooldownSec * 1000) {
    return { action: "hold", symbol, reason: "Cooldown after the last strategy trade" };
  }
  return {
    action: "open",
    symbol,
    side: input.signal.side,
    qty: settings.qty,
    entry: input.signal.entry,
    sl: input.signal.sl,
    tp: input.signal.tp,
    reason: input.signal.reason,
    strategyId: input.signal.strategyId,
    algoId: input.signal.algoId,
    algoName: input.signal.algoName,
  };
}
