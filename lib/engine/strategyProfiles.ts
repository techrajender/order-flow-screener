import {
  DEFAULT_SMC_STRATEGY_SETTINGS,
  SMC_STRATEGY_OPTIONS,
  sanitizeSmcStrategySettings,
  type SmcStrategyId,
  type SmcStrategySettings,
  type StrategyTimeframe,
} from "@/lib/engine/smcStrategy";

export type StrategyGroup = "reversal" | "continuation";
export type StrategyExecutionMode = "signal" | "confirm" | "auto";
export type StrategySessionId = "asian" | "london" | "newYork" | "overlap";
export type StrategyManagerMode = "smc-ict";
export type StrategyManagerPreset = "custom" | "conservative" | "balanced" | "aggressive";
export type StrategySlTpMode = "pct" | "points" | "rr";

export interface StrategyCatalogItem {
  id: SmcStrategyId;
  name: string;
  group: StrategyGroup;
  description: string;
}

export interface StrategyConditions {
  primary: boolean;
  liquiditySweep: boolean;
  orderBlock: boolean;
  fairValueGap: boolean;
  structureValidation: boolean;
}

export interface StrategyStructure {
  confirmation: string;
  obType: string;
  fvgType: string;
  displacement: number;
}

export interface StrategyConfluence {
  htfAlignment: boolean;
  primaryConfirmed: boolean;
  validOrderBlock: boolean;
  activeFvg: boolean;
  liquiditySweep: boolean;
  sessionTiming: boolean;
  entryCandle: boolean;
  minScore: number;
}

export interface StrategyConfluenceWeights {
  htfAlignment: number;
  primaryConfirmed: number;
  validOrderBlock: number;
  activeFvg: number;
  liquiditySweep: number;
  sessionTiming: number;
  entryCandle: number;
}

export interface StrategyScriptRisk {
  qty: number;
  minLossPct: number;
  maxLossPct: number;
  slPct: number;
  tpPct: number;
  maxOpen: number;
  slTpMode: StrategySlTpMode;
  riskReward: number;
  tpAuto: boolean;
  slPoints: number;
  tpPoints: number;
  riskPct: number;
}

export interface StrategyProfile {
  id: string;
  baseId: SmcStrategyId;
  name: string;
  group: StrategyGroup;
  description: string;
  custom: boolean;
  enabled: boolean;
  conditions: StrategyConditions;
  structure: StrategyStructure;
  confluence: StrategyConfluence;
  confluenceWeights: StrategyConfluenceWeights;
  htfBias: StrategyTimeframe;
  setupTimeframe: StrategyTimeframe;
  entryTimeframe: StrategyTimeframe;
  sessions: Record<StrategySessionId, boolean>;
  executionMode: StrategyExecutionMode;
  scripts: string[];
  scriptRisk: Record<string, StrategyScriptRisk>;
  qty: number;
  minLossPct: number;
  maxLossPct: number;
  slPct: number;
  tpPct: number;
  cooldownSec: number;
  maxOpen: number;
  scanIntervalSec: number;
}

export const STRATEGY_CATALOG: StrategyCatalogItem[] = [
  {
    id: "chochReversal",
    name: "CHoCH Reversal",
    group: "reversal",
    description: "Trade the first structure shift against the old trend using CHoCH, liquidity sweep and OB/FVG confirmation.",
  },
  {
    id: "obReversal",
    name: "OB Reversal",
    group: "reversal",
    description: "Reverse from an unmitigated order block after a liquidity sweep or discount / premium location.",
  },
  {
    id: "sweepReversal",
    name: "Liquidity Sweep Reversal",
    group: "reversal",
    description: "Fade a sell-side or buy-side liquidity sweep once price closes back with confirmation.",
  },
  {
    id: "bosContinuation",
    name: "BOS Continuation",
    group: "continuation",
    description: "Join the prevailing trend after a break of structure and a pullback into value.",
  },
  {
    id: "fvgRetracement",
    name: "FVG Retracement",
    group: "continuation",
    description: "Continue the move when price retraces into an active fair value gap.",
  },
  {
    id: "zoneRetest",
    name: "Zone Retest",
    group: "continuation",
    description: "Retest an unmitigated order block or fair value gap in the direction of structure.",
  },
];

export const STRATEGY_CONFIRMATION_OPTIONS = [
  { value: "close", label: "Close beyond structure" },
  { value: "wick", label: "Wick beyond structure" },
  { value: "body", label: "Body close" },
];

export const STRATEGY_OB_OPTIONS = [
  { value: "lastOpposite", label: "Last opposite candle" },
  { value: "engulfing", label: "Engulfing candle" },
];

export const STRATEGY_FVG_OPTIONS = [
  { value: "three", label: "3-candle imbalance" },
  { value: "displacement", label: "Displacement gap" },
];

export const GLOBAL_RISK_OPTIONS = [0.25, 0.5, 0.75, 1, 1.5, 2];

export const STRATEGY_MODE_OPTIONS: { value: StrategyManagerMode; label: string }[] = [{ value: "smc-ict", label: "SMC (ICT)" }];

export const STRATEGY_PRESET_OPTIONS: { value: StrategyManagerPreset; label: string }[] = [
  { value: "custom", label: "Custom" },
  { value: "conservative", label: "Conservative" },
  { value: "balanced", label: "Balanced" },
  { value: "aggressive", label: "Aggressive" },
];

export const DEFAULT_CONFLUENCE_WEIGHTS: StrategyConfluenceWeights = {
  htfAlignment: 2,
  primaryConfirmed: 2,
  validOrderBlock: 2,
  activeFvg: 1,
  liquiditySweep: 1,
  sessionTiming: 1,
  entryCandle: 1,
};

export function strategyConditionLabels(baseId: SmcStrategyId): Record<keyof StrategyConditions, string> {
  const primary =
    baseId === "chochReversal"
      ? "Detect CHoCH (Change of Character)"
      : baseId === "obReversal"
        ? "Detect Order Block retest"
        : baseId === "sweepReversal"
          ? "Detect Liquidity Sweep"
          : baseId === "bosContinuation"
            ? "Detect BOS (Break of Structure)"
            : baseId === "fvgRetracement"
              ? "Detect Fair Value Gap retrace"
              : "Detect zone retest";
  return {
    primary,
    liquiditySweep: "Liquidity Sweep (SSL / BSL)",
    orderBlock: "Use Order Block (OB)",
    fairValueGap: "Use Fair Value Gap (FVG)",
    structureValidation: "Market Structure Validation",
  };
}

export function strategyConfluenceLabels(baseId: SmcStrategyId): Record<keyof Omit<StrategyConfluence, "minScore">, string> {
  return {
    htfAlignment: "HTF Trend Alignment",
    primaryConfirmed: baseId === "chochReversal" ? "CHoCH Confirmed" : "Primary setup confirmed",
    validOrderBlock: "Valid Order Block",
    activeFvg: "Active FVG",
    liquiditySweep: "Liquidity Sweep",
    sessionTiming: "Session Timing",
    entryCandle: "Entry Candle Confirmation",
  };
}

const SL_TP_MODES = new Set<StrategySlTpMode>(["pct", "points", "rr"]);

function asRiskReward(value: unknown, slPct: number, tpPct: number, fallback: number): number {
  const next = Number(value);
  if (Number.isFinite(next) && next > 0) return Math.min(20, Math.max(0.1, Number(next.toFixed(2))));
  if (slPct > 0) return Math.min(20, Math.max(0.1, Number((tpPct / slPct).toFixed(2))));
  return fallback;
}

function asPoints(value: unknown, fallback: number): number {
  const next = Number(value);
  if (!Number.isFinite(next) || next < 0) return fallback;
  return Math.min(1_000_000, Number(next.toFixed(2)));
}

export function defaultScriptRisk(
  risk: Partial<StrategyScriptRisk> & Pick<StrategyScriptRisk, "qty" | "minLossPct" | "maxLossPct" | "slPct" | "tpPct" | "maxOpen">
): StrategyScriptRisk {
  const slPct = risk.slPct;
  const tpPct = risk.tpPct;
  const riskReward = asRiskReward(risk.riskReward, slPct, tpPct, 2);
  const slTpMode = risk.slTpMode && SL_TP_MODES.has(risk.slTpMode) ? risk.slTpMode : "pct";
  const tpAuto = risk.tpAuto ?? slTpMode === "rr";
  return {
    qty: risk.qty,
    minLossPct: risk.minLossPct,
    maxLossPct: risk.maxLossPct,
    slPct,
    tpPct: tpAuto || slTpMode === "rr" ? Number(Math.min(50, Math.max(0.05, slPct * riskReward)).toFixed(2)) : tpPct,
    maxOpen: risk.maxOpen,
    slTpMode,
    riskReward,
    tpAuto,
    slPoints: asPoints(risk.slPoints, 0),
    tpPoints: asPoints(risk.tpPoints, 0),
    riskPct: Number.isFinite(Number(risk.riskPct)) ? Math.min(50, Math.max(0.05, Number(risk.riskPct))) : slPct,
  };
}

export function sanitizeScriptRisk(saved: unknown, fallback: StrategyScriptRisk): StrategyScriptRisk {
  const raw = saved && typeof saved === "object" ? (saved as Partial<StrategyScriptRisk>) : {};
  const risk = sanitizeSmcStrategySettings({
    ...DEFAULT_SMC_STRATEGY_SETTINGS,
    qty: raw.qty ?? fallback.qty,
    minLossPct: raw.minLossPct ?? fallback.minLossPct,
    maxLossPct: raw.maxLossPct ?? fallback.maxLossPct,
    slPct: raw.slPct ?? fallback.slPct,
    tpPct: raw.tpPct ?? fallback.tpPct,
    maxOpen: raw.maxOpen ?? fallback.maxOpen,
  });
  return defaultScriptRisk({
    ...risk,
    slTpMode: raw.slTpMode ?? fallback.slTpMode,
    riskReward: raw.riskReward ?? fallback.riskReward,
    tpAuto: typeof raw.tpAuto === "boolean" ? raw.tpAuto : fallback.tpAuto,
    slPoints: raw.slPoints ?? fallback.slPoints,
    tpPoints: raw.tpPoints ?? fallback.tpPoints,
    riskPct: raw.riskPct ?? fallback.riskPct,
  });
}

export function scriptRiskIsCustom(profile: StrategyProfile, symbol: string): boolean {
  const current = scriptRiskFor(profile, symbol);
  const base = defaultScriptRisk(profile);
  return (
    current.qty !== base.qty ||
    current.maxOpen !== base.maxOpen ||
    current.slPct !== base.slPct ||
    current.tpPct !== base.tpPct ||
    current.minLossPct !== base.minLossPct ||
    current.maxLossPct !== base.maxLossPct ||
    current.slTpMode !== base.slTpMode ||
    current.riskReward !== base.riskReward ||
    current.riskPct !== base.riskPct
  );
}

export function applyScriptRiskToSymbols(
  profile: StrategyProfile,
  symbols: string[],
  patch: Partial<StrategyScriptRisk>
): Record<string, StrategyScriptRisk> {
  const next = { ...profile.scriptRisk };
  for (const symbol of symbols) {
    const key = symbol.trim().toUpperCase();
    if (!key) continue;
    next[key] = sanitizeScriptRisk({ ...scriptRiskFor(profile, key), ...patch }, defaultScriptRisk(profile));
  }
  return next;
}

export function sanitizeScriptRiskMap(saved: unknown, fallback: StrategyScriptRisk, scripts: string[] = []): Record<string, StrategyScriptRisk> {
  const raw = saved && typeof saved === "object" && !Array.isArray(saved) ? (saved as Record<string, unknown>) : {};
  const next: Record<string, StrategyScriptRisk> = {};
  for (const [key, value] of Object.entries(raw)) {
    const symbol = key.trim().toUpperCase();
    if (!symbol) continue;
    next[symbol] = sanitizeScriptRisk(value, fallback);
    if (Object.keys(next).length >= 40) break;
  }
  for (const script of scripts) {
    const symbol = script.trim().toUpperCase();
    if (!symbol || next[symbol]) continue;
    next[symbol] = fallback;
  }
  return next;
}

export function scriptRiskFor(profile: StrategyProfile, symbol: string): StrategyScriptRisk {
  return profile.scriptRisk[symbol.trim().toUpperCase()] ?? defaultScriptRisk(profile);
}

export function patchScriptRisk(profile: StrategyProfile, symbol: string, patch: Partial<StrategyScriptRisk>): Record<string, StrategyScriptRisk> {
  const key = symbol.trim().toUpperCase();
  return {
    ...profile.scriptRisk,
    [key]: sanitizeScriptRisk({ ...scriptRiskFor(profile, key), ...patch }, defaultScriptRisk(profile)),
  };
}

function withPresetScriptRisk(profile: StrategyProfile): StrategyProfile {
  const fallback = defaultScriptRisk(profile);
  return {
    ...profile,
    scriptRisk: Object.fromEntries(Object.keys(profile.scriptRisk).map((symbol) => [symbol, fallback])),
  };
}

export function applyStrategyPreset(profile: StrategyProfile, preset: StrategyManagerPreset): StrategyProfile {
  if (preset === "custom") return profile;
  if (preset === "conservative") {
    return withPresetScriptRisk(
      sanitizeStrategyProfile({
        ...profile,
        confluence: { ...profile.confluence, minScore: 8 },
        executionMode: "confirm",
        slPct: 0.4,
        tpPct: 0.8,
        minLossPct: 0.3,
        maxLossPct: 0.8,
        maxOpen: 1,
      })
    );
  }
  if (preset === "aggressive") {
    return withPresetScriptRisk(
      sanitizeStrategyProfile({
        ...profile,
        confluence: { ...profile.confluence, minScore: 4 },
        executionMode: "auto",
        slPct: 0.8,
        tpPct: 1.6,
        minLossPct: 0.3,
        maxLossPct: 2,
        maxOpen: 4,
      })
    );
  }
  return withPresetScriptRisk(
    sanitizeStrategyProfile({
      ...profile,
      confluence: { ...profile.confluence, minScore: 6 },
      executionMode: "confirm",
      slPct: 0.6,
      tpPct: 1.2,
      minLossPct: 0.3,
      maxLossPct: 1.5,
      maxOpen: 3,
    })
  );
}

const TIMEFRAMES = new Set<string>(["chart", "1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w"]);
const MODES = new Set<StrategyExecutionMode>(["signal", "confirm", "auto"]);

function asBool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asTimeframe(value: unknown, fallback: StrategyTimeframe): StrategyTimeframe {
  return typeof value === "string" && TIMEFRAMES.has(value) ? (value as StrategyTimeframe) : fallback;
}

export function catalogItem(id: string): StrategyCatalogItem | undefined {
  return STRATEGY_CATALOG.find((item) => item.id === id);
}

export function defaultStrategyProfile(item: StrategyCatalogItem, enabled = item.id !== "zoneRetest"): StrategyProfile {
  return {
    id: item.id,
    baseId: item.id,
    name: item.name,
    group: item.group,
    description: item.description,
    custom: false,
    enabled,
    conditions: {
      primary: true,
      liquiditySweep: true,
      orderBlock: true,
      fairValueGap: true,
      structureValidation: true,
    },
    structure: {
      confirmation: "close",
      obType: "lastOpposite",
      fvgType: "three",
      displacement: 1.5,
    },
    confluence: {
      htfAlignment: true,
      primaryConfirmed: true,
      validOrderBlock: true,
      activeFvg: true,
      liquiditySweep: true,
      sessionTiming: true,
      entryCandle: true,
      minScore: 6,
    },
    confluenceWeights: { ...DEFAULT_CONFLUENCE_WEIGHTS },
    htfBias: "1h",
    setupTimeframe: "15m",
    entryTimeframe: "5m",
    sessions: { asian: true, london: true, newYork: true, overlap: true },
    executionMode: "confirm",
    scripts: [],
    scriptRisk: {},
    qty: DEFAULT_SMC_STRATEGY_SETTINGS.qty,
    minLossPct: DEFAULT_SMC_STRATEGY_SETTINGS.minLossPct,
    maxLossPct: DEFAULT_SMC_STRATEGY_SETTINGS.maxLossPct,
    slPct: DEFAULT_SMC_STRATEGY_SETTINGS.slPct,
    tpPct: DEFAULT_SMC_STRATEGY_SETTINGS.tpPct,
    cooldownSec: DEFAULT_SMC_STRATEGY_SETTINGS.cooldownSec,
    maxOpen: DEFAULT_SMC_STRATEGY_SETTINGS.maxOpen,
    scanIntervalSec: DEFAULT_SMC_STRATEGY_SETTINGS.scanIntervalSec,
  };
}

export function defaultStrategyProfiles(): StrategyProfile[] {
  return STRATEGY_CATALOG.map((item) => defaultStrategyProfile(item));
}

export function sanitizeStrategyProfile(saved: unknown, fallback?: StrategyProfile): StrategyProfile {
  const raw = saved && typeof saved === "object" ? (saved as Partial<StrategyProfile>) : {};
  const catalog = catalogItem(typeof raw.baseId === "string" ? raw.baseId : typeof raw.id === "string" ? raw.id : "") ?? STRATEGY_CATALOG[0];
  const base = fallback ?? defaultStrategyProfile(catalog, raw.enabled === true);
  const risk = sanitizeSmcStrategySettings({
    ...DEFAULT_SMC_STRATEGY_SETTINGS,
    qty: raw.qty ?? base.qty,
    minLossPct: raw.minLossPct ?? base.minLossPct,
    maxLossPct: raw.maxLossPct ?? base.maxLossPct,
    slPct: raw.slPct ?? base.slPct,
    tpPct: raw.tpPct ?? base.tpPct,
    cooldownSec: raw.cooldownSec ?? base.cooldownSec,
    maxOpen: raw.maxOpen ?? base.maxOpen,
    scanIntervalSec: raw.scanIntervalSec ?? base.scanIntervalSec,
    scripts: raw.scripts ?? base.scripts,
  });
  const conditions = raw.conditions && typeof raw.conditions === "object" ? raw.conditions : base.conditions;
  const structure = raw.structure && typeof raw.structure === "object" ? raw.structure : base.structure;
  const confluence = raw.confluence && typeof raw.confluence === "object" ? raw.confluence : base.confluence;
  const weights = raw.confluenceWeights && typeof raw.confluenceWeights === "object" ? raw.confluenceWeights : base.confluenceWeights;
  const sessions = raw.sessions && typeof raw.sessions === "object" ? raw.sessions : base.sessions;
  const asWeight = (value: unknown, fallback: number) =>
    Number.isFinite(Number(value)) ? Math.min(3, Math.max(0, Math.round(Number(value)))) : fallback;
  return {
    ...base,
    id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim().slice(0, 64) : base.id,
    baseId: catalog.id,
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 40) : base.name,
    group: raw.group === "continuation" || raw.group === "reversal" ? raw.group : catalog.group,
    description: typeof raw.description === "string" && raw.description.trim() ? raw.description.trim().slice(0, 180) : catalog.description,
    custom: raw.custom === true || base.custom,
    enabled: raw.enabled === true,
    conditions: {
      primary: asBool(conditions.primary, true),
      liquiditySweep: asBool(conditions.liquiditySweep, true),
      orderBlock: asBool(conditions.orderBlock, true),
      fairValueGap: asBool(conditions.fairValueGap, true),
      structureValidation: asBool(conditions.structureValidation, true),
    },
    structure: {
      confirmation: typeof structure.confirmation === "string" ? structure.confirmation : base.structure.confirmation,
      obType: typeof structure.obType === "string" ? structure.obType : base.structure.obType,
      fvgType: typeof structure.fvgType === "string" ? structure.fvgType : base.structure.fvgType,
      displacement: Number.isFinite(Number(structure.displacement)) ? Math.min(5, Math.max(0.5, Number(structure.displacement))) : base.structure.displacement,
    },
    confluence: {
      htfAlignment: asBool(confluence.htfAlignment, true),
      primaryConfirmed: asBool(confluence.primaryConfirmed, true),
      validOrderBlock: asBool(confluence.validOrderBlock, true),
      activeFvg: asBool(confluence.activeFvg, true),
      liquiditySweep: asBool(confluence.liquiditySweep, true),
      sessionTiming: asBool(confluence.sessionTiming, true),
      entryCandle: asBool(confluence.entryCandle, true),
      minScore: Number.isFinite(Number(confluence.minScore)) ? Math.min(10, Math.max(1, Math.round(Number(confluence.minScore)))) : base.confluence.minScore,
    },
    confluenceWeights: {
      htfAlignment: asWeight(weights.htfAlignment, DEFAULT_CONFLUENCE_WEIGHTS.htfAlignment),
      primaryConfirmed: asWeight(weights.primaryConfirmed, DEFAULT_CONFLUENCE_WEIGHTS.primaryConfirmed),
      validOrderBlock: asWeight(weights.validOrderBlock, DEFAULT_CONFLUENCE_WEIGHTS.validOrderBlock),
      activeFvg: asWeight(weights.activeFvg, DEFAULT_CONFLUENCE_WEIGHTS.activeFvg),
      liquiditySweep: asWeight(weights.liquiditySweep, DEFAULT_CONFLUENCE_WEIGHTS.liquiditySweep),
      sessionTiming: asWeight(weights.sessionTiming, DEFAULT_CONFLUENCE_WEIGHTS.sessionTiming),
      entryCandle: asWeight(weights.entryCandle, DEFAULT_CONFLUENCE_WEIGHTS.entryCandle),
    },
    htfBias: asTimeframe(raw.htfBias, base.htfBias),
    setupTimeframe: asTimeframe(raw.setupTimeframe, base.setupTimeframe),
    entryTimeframe: asTimeframe(raw.entryTimeframe, base.entryTimeframe),
    sessions: {
      asian: asBool(sessions.asian, true),
      london: asBool(sessions.london, true),
      newYork: asBool(sessions.newYork, true),
      overlap: asBool(sessions.overlap, true),
    },
    executionMode: typeof raw.executionMode === "string" && MODES.has(raw.executionMode as StrategyExecutionMode)
      ? (raw.executionMode as StrategyExecutionMode)
      : base.executionMode,
    scripts: risk.scripts,
    scriptRisk: sanitizeScriptRiskMap(raw.scriptRisk ?? base.scriptRisk, defaultScriptRisk(risk), risk.scripts),
    qty: risk.qty,
    minLossPct: risk.minLossPct,
    maxLossPct: risk.maxLossPct,
    slPct: risk.slPct,
    tpPct: risk.tpPct,
    cooldownSec: risk.cooldownSec,
    maxOpen: risk.maxOpen,
    scanIntervalSec: risk.scanIntervalSec,
  };
}

export function sanitizeStrategyProfiles(saved: unknown, legacyStrategies?: unknown): StrategyProfile[] {
  const incoming = Array.isArray(saved) ? saved : [];
  const byId = new Map<string, StrategyProfile>();
  for (const item of defaultStrategyProfiles()) byId.set(item.id, item);
  for (const item of incoming) {
    const profile = sanitizeStrategyProfile(item);
    byId.set(profile.id, profile);
  }
  if (!incoming.length && Array.isArray(legacyStrategies)) {
    const enabled = new Set(legacyStrategies.filter((id) => typeof id === "string"));
    for (const profile of byId.values()) {
      if (!profile.custom) profile.enabled = enabled.has(profile.baseId);
    }
  }
  const builtIn = STRATEGY_CATALOG.map((item) => byId.get(item.id) ?? defaultStrategyProfile(item));
  const custom = [...byId.values()].filter((profile) => profile.custom || !catalogItem(profile.id));
  return [...builtIn, ...custom].slice(0, 20);
}

export function profileToSettings(profile: StrategyProfile, scripts: string[], symbol?: string): SmcStrategySettings {
  const risk = symbol ? scriptRiskFor(profile, symbol) : defaultScriptRisk(profile);
  return sanitizeSmcStrategySettings({
    enabled: profile.enabled,
    strategies: [profile.baseId],
    scripts: profile.scripts.length ? profile.scripts : scripts,
    timeframe: profile.entryTimeframe,
    scanIntervalSec: profile.scanIntervalSec,
    qty: risk.qty,
    minLossPct: risk.minLossPct,
    maxLossPct: risk.maxLossPct,
    slPct: risk.slPct,
    tpPct: risk.tpPct,
    cooldownSec: profile.cooldownSec,
    maxOpen: risk.maxOpen,
    rules: {
      conditions: profile.conditions,
      structure: profile.structure,
      confluence: profile.confluence,
      weights: profile.confluenceWeights,
      group: profile.group,
      inSession: true,
    },
  });
}

export function strategyLabel(id: string): string {
  return SMC_STRATEGY_OPTIONS.find((item) => item.id === id)?.label ?? id;
}
