import { STRATEGY_TIMEFRAME_OPTIONS } from "@/lib/engine/smcStrategy";
import type { SmcStrategyId } from "@/lib/engine/smcStrategy";
import {
  STRATEGY_CATALOG,
  STRATEGY_CONFIRMATION_OPTIONS,
  STRATEGY_FVG_OPTIONS,
  STRATEGY_OB_OPTIONS,
  catalogItem,
  defaultStrategyProfile,
  strategyConditionLabels,
  strategyConfluenceLabels,
  type StrategyCatalogItem,
  type StrategyExecutionMode,
  type StrategyProfile,
  type StrategySessionId,
} from "@/lib/engine/strategyProfiles";

export interface StrategyGuide {
  summary: string;
  steps: string[];
  long: string[];
  short: string[];
  skip: string[];
  exit: string;
}

export interface StrategyDefaultRow {
  label: string;
  value: string;
}

export interface StrategyDefaultSnapshot {
  enabled: boolean;
  group: string;
  rows: StrategyDefaultRow[];
  conditions: string[];
  confluence: string[];
  sessions: string[];
}

const SESSION_LABELS: Record<StrategySessionId, string> = {
  asian: "Asian",
  london: "London",
  newYork: "New York",
  overlap: "LON-NY Overlap",
};

const EXECUTION_LABELS: Record<StrategyExecutionMode, string> = {
  signal: "Signal Only",
  confirm: "Manual Confirm",
  auto: "Auto Trade",
};

const GUIDES: Record<Exclude<SmcStrategyId, "premiumDiscount">, StrategyGuide> = {
  chochReversal: {
    summary:
      "Trades the first change of character against the old trend. After liquidity is taken, a confirmed CHoCH in discount or premium arms a reversal ticket.",
    steps: [
      "SMC maps swing highs and lows, then marks CHoCH when a close shifts structure against the prior trend.",
      "A sell-side or buy-side sweep, or a move into discount / premium, adds location quality.",
      "The last closed candle must confirm beyond structure, or a recent CHoCH / BOS already did.",
      "Confluence scores HTF bias, CHoCH, order block, FVG, sweep, session, and the entry candle. The setup holds until it reaches the minimum score.",
      "When Auto Trade is on and execution is Auto, the ticket is placed. Signal Only and Manual Confirm wait. The ticket stays open until stop loss or take profit.",
    ],
    long: [
      "A bullish CHoCH prints on a recent closed bar.",
      "The candle confirms to the buy side, or a recent bullish CHoCH / BOS already confirmed.",
      "Price is in discount, or a sell-side liquidity sweep just printed.",
    ],
    short: [
      "A bearish CHoCH prints on a recent closed bar.",
      "The candle confirms to the sell side, or a recent bearish CHoCH / BOS already confirmed.",
      "Price is in premium, or a buy-side liquidity sweep just printed.",
    ],
    skip: [
      "No recent CHoCH, or the confirmation candle is missing.",
      "Confluence is below the minimum score.",
      "A required condition such as order block, FVG, or session is off and missing.",
      "Auto Trade is off, or this strategy is disabled.",
    ],
    exit: "Open algo tickets stay until stop loss or take profit. A new scan does not close them early.",
  },
  obReversal: {
    summary:
      "Reverses from an unmitigated order block after a liquidity sweep or a move into discount / premium. Price must be retesting the block with a confirming close.",
    steps: [
      "SMC finds the last opposite candle as an order block, or an engulfing block if that type is selected.",
      "Price returns into that unmitigated block.",
      "A liquidity sweep or a discount / premium location supports the reversal.",
      "The last closed candle confirms, then confluence must reach the minimum score.",
      "The ticket uses this strategy's script risk and stays until stop loss or take profit.",
    ],
    long: [
      "Price is retesting a bullish order block.",
      "The candle confirms to the buy side.",
      "A sell-side sweep printed, or price is in discount.",
    ],
    short: [
      "Price is retesting a bearish order block.",
      "The candle confirms to the sell side.",
      "A buy-side sweep printed, or price is in premium.",
    ],
    skip: [
      "No unmitigated order block is being retested.",
      "Confirmation or location (sweep / discount / premium) is missing.",
      "Confluence is below the minimum score, or Auto Trade is off.",
    ],
    exit: "Open algo tickets stay until stop loss or take profit. A new scan does not close them early.",
  },
  sweepReversal: {
    summary:
      "Fades a liquidity grab. After sell-side or buy-side liquidity is swept, a confirming close in discount or premium looks for the reversal.",
    steps: [
      "SMC marks SSL under equal lows and BSL above equal highs.",
      "A recent bar sweeps that pool and then closes back with confirmation.",
      "Longs need discount. Shorts need premium.",
      "Confluence adds the sweep, HTF bias, order block, FVG, session, and entry candle.",
      "When the score clears the minimum, execution follows Signal Only, Manual Confirm, or Auto Trade.",
    ],
    long: [
      "A recent sell-side liquidity (SSL) sweep printed.",
      "The candle confirms to the buy side.",
      "Price is in discount relative to the current range.",
    ],
    short: [
      "A recent buy-side liquidity (BSL) sweep printed.",
      "The candle confirms to the sell side.",
      "Price is in premium relative to the current range.",
    ],
    skip: [
      "No recent SSL or BSL sweep.",
      "Price is not in discount for longs or premium for shorts.",
      "Confluence is below the minimum score, or Auto Trade is off.",
    ],
    exit: "Open algo tickets stay until stop loss or take profit. A new scan does not close them early.",
  },
  bosContinuation: {
    summary:
      "Joins the prevailing trend after a break of structure and a pullback into value. HTF bias must already be bullish for longs and bearish for shorts.",
    steps: [
      "SMC needs an external bull or bear trend and a recent BOS in that direction.",
      "Price pulls back into a bullish or bearish zone, or into discount / premium that still agrees with the trend.",
      "The last closed candle confirms the continuation.",
      "Confluence scores HTF alignment higher for continuation when the external trend agrees.",
      "The ticket follows script risk and stays until stop loss or take profit.",
    ],
    long: [
      "External trend is bullish and a recent bullish BOS printed.",
      "Price is pulling back into a bullish zone, or into discount.",
      "The candle confirms to the buy side.",
    ],
    short: [
      "External trend is bearish and a recent bearish BOS printed.",
      "Price is pulling back into a bearish zone, or into premium.",
      "The candle confirms to the sell side.",
    ],
    skip: [
      "No recent BOS, or HTF trend does not agree.",
      "There is no pullback into value.",
      "Confluence is below the minimum score, or Auto Trade is off.",
    ],
    exit: "Open algo tickets stay until stop loss or take profit. A new scan does not close them early.",
  },
  fvgRetracement: {
    summary:
      "Continues the move when price retraces into an active fair value gap. The gap is the 3-candle imbalance or a displacement gap, and HTF trend must not oppose the trade.",
    steps: [
      "SMC builds bullish and bearish fair value gaps from 3-candle imbalances or displacement.",
      "Price retraces into an unfilled gap that agrees with the external trend.",
      "The last closed candle confirms the continuation.",
      "Confluence adds the active FVG, HTF alignment, session, and entry candle.",
      "When the score clears the minimum, execution follows the selected mode.",
    ],
    long: [
      "Price is retracing into a bullish fair value gap.",
      "The candle confirms to the buy side.",
      "External trend is not bearish.",
    ],
    short: [
      "Price is retracing into a bearish fair value gap.",
      "The candle confirms to the sell side.",
      "External trend is not bullish.",
    ],
    skip: [
      "No active FVG is being retraced.",
      "HTF trend opposes the continuation.",
      "Confluence is below the minimum score, or Auto Trade is off.",
    ],
    exit: "Open algo tickets stay until stop loss or take profit. A new scan does not close them early.",
  },
  zoneRetest: {
    summary:
      "Retests an unmitigated order block or fair value gap in the direction of structure. It is the broadest continuation setup and stays off by default.",
    steps: [
      "SMC looks for any bullish or bearish zone still unmitigated: order block or FVG.",
      "Price returns into that zone.",
      "Confirmation and HTF bias, or a discount / premium location, must agree.",
      "Confluence must reach the minimum score before a ticket can arm.",
      "Enable this strategy in the list if you want zone retests to trade.",
    ],
    long: [
      "Price is retesting a bullish order block or fair value gap.",
      "The candle confirms to the buy side.",
      "External trend is not bearish, or price is in discount.",
    ],
    short: [
      "Price is retesting a bearish order block or fair value gap.",
      "The candle confirms to the sell side.",
      "External trend is not bullish, or price is in premium.",
    ],
    skip: [
      "This strategy starts disabled until you turn it on.",
      "No unmitigated zone is being retested.",
      "Confluence is below the minimum score, or Auto Trade is off.",
    ],
    exit: "Open algo tickets stay until stop loss or take profit. A new scan does not close them early.",
  },
};

const FALLBACK_GUIDE: StrategyGuide = {
  summary: "Uses SMC structure, confirmation, and confluence before a ticket can arm.",
  steps: [
    "SMC maps structure, liquidity, order blocks, and fair value gaps on closed candles.",
    "The selected conditions and confirmation must pass.",
    "Confluence must reach the minimum score.",
    "Execution follows Signal Only, Manual Confirm, or Auto Trade.",
  ],
  long: ["A bullish SMC setup confirms on a closed candle."],
  short: ["A bearish SMC setup confirms on a closed candle."],
  skip: ["Required conditions are missing, or confluence is below the minimum score."],
  exit: "Open algo tickets stay until stop loss or take profit.",
};

function optionLabel(options: { value: string; label: string }[], value: string): string {
  return options.find((item) => item.value === value)?.label ?? value;
}

function sessionList(profile: StrategyProfile): string[] {
  return (Object.keys(SESSION_LABELS) as StrategySessionId[]).filter((id) => profile.sessions[id]).map((id) => SESSION_LABELS[id]);
}

export function strategyGuide(baseId: SmcStrategyId): StrategyGuide {
  if (baseId === "premiumDiscount") return FALLBACK_GUIDE;
  return GUIDES[baseId] ?? FALLBACK_GUIDE;
}

export function strategyCatalogFor(baseId: SmcStrategyId): StrategyCatalogItem {
  return catalogItem(baseId) ?? STRATEGY_CATALOG[0];
}

export function strategyDefaultSnapshot(baseId: SmcStrategyId): StrategyDefaultSnapshot {
  const item = strategyCatalogFor(baseId);
  const profile = defaultStrategyProfile(item);
  const conditionLabels = strategyConditionLabels(profile.baseId);
  const confluenceLabels = strategyConfluenceLabels(profile.baseId);
  const conditions = (Object.keys(conditionLabels) as (keyof typeof conditionLabels)[])
    .filter((key) => profile.conditions[key])
    .map((key) => conditionLabels[key]);
  const confluence = (Object.keys(confluenceLabels) as (keyof typeof confluenceLabels)[])
    .filter((key) => profile.confluence[key])
    .map((key) => `${confluenceLabels[key]} +${profile.confluenceWeights[key]}`);
  return {
    enabled: profile.enabled,
    group: profile.group === "reversal" ? "Reversal" : "Continuation",
    conditions,
    confluence,
    sessions: sessionList(profile),
    rows: [
      { label: "Enabled by default", value: profile.enabled ? "On" : "Off" },
      { label: "Group", value: profile.group === "reversal" ? "Reversal" : "Continuation" },
      { label: "Confirmation", value: optionLabel(STRATEGY_CONFIRMATION_OPTIONS, profile.structure.confirmation) },
      { label: "OB type", value: optionLabel(STRATEGY_OB_OPTIONS, profile.structure.obType) },
      { label: "FVG type", value: optionLabel(STRATEGY_FVG_OPTIONS, profile.structure.fvgType) },
      { label: "Displacement", value: `${profile.structure.displacement} ATR` },
      { label: "HTF bias", value: optionLabel(STRATEGY_TIMEFRAME_OPTIONS, profile.htfBias) },
      { label: "Setup timeframe", value: optionLabel(STRATEGY_TIMEFRAME_OPTIONS, profile.setupTimeframe) },
      { label: "Entry timeframe", value: optionLabel(STRATEGY_TIMEFRAME_OPTIONS, profile.entryTimeframe) },
      { label: "Execution", value: EXECUTION_LABELS[profile.executionMode] },
      { label: "Min score", value: `${profile.confluence.minScore} / 10` },
      { label: "Quantity", value: String(profile.qty) },
      { label: "Stop loss", value: `${profile.slPct}%` },
      { label: "Take profit", value: `${profile.tpPct}%` },
      { label: "Min / max loss", value: `${profile.minLossPct}% / ${profile.maxLossPct}%` },
      { label: "Max open", value: String(profile.maxOpen) },
      { label: "Scan interval", value: `${profile.scanIntervalSec}s` },
      { label: "Cooldown", value: `${profile.cooldownSec}s` },
    ],
  };
}
