import type { SmcStrategyId } from "@/lib/engine/smcStrategy";
import type { StrategyConditions, StrategyConfluence, StrategySessionId } from "@/lib/engine/strategyProfiles";

export const STRATEGY_TOGGLE_HINTS = {
  autoTrade: "Master switch for new strategy trades. When it is off, enabled strategies can still scan, but they do not open tickets. Open algo trades stay until stop loss or take profit.",
  group: "Turns every strategy in this group on or off together.",
  strategy: "Turns this strategy on or off. An enabled strategy can scan its scripts and open trades when Auto Trade and the execution mode allow it.",
  script: "Includes this script in the strategy. When it is on, this card's quantity, stop, target, and max open are used for that symbol.",
  session: {
    asian: "Allows setups during the Asian session, 00:00 to 08:00 UTC.",
    london: "Allows setups during the London session, 08:00 to 16:00 UTC.",
    newYork: "Allows setups during the New York session, 13:00 to 21:00 UTC.",
    overlap: "Allows setups during the London and New York overlap, 13:00 to 16:00 UTC.",
  } satisfies Record<StrategySessionId, string>,
  execution: {
    signal: "Shows the setup and waits. No order is placed until you act.",
    confirm: "Holds the setup until you confirm it, then places the ticket.",
    auto: "Places the ticket when the setup passes, if Auto Trade is also on.",
  },
} as const;

export function strategyConditionHint(baseId: SmcStrategyId, key: keyof StrategyConditions): string {
  if (key === "primary") {
    if (baseId === "chochReversal") return "Requires a change of character before this reversal can arm.";
    if (baseId === "obReversal") return "Requires an order-block retest before this reversal can arm.";
    if (baseId === "sweepReversal") return "Requires a liquidity sweep before this reversal can arm.";
    if (baseId === "bosContinuation") return "Requires a break of structure before this continuation can arm.";
    if (baseId === "fvgRetracement") return "Requires a fair-value-gap retrace before this continuation can arm.";
    return "Requires a zone retest before this continuation can arm.";
  }
  if (key === "liquiditySweep") return "Requires a sell-side or buy-side liquidity sweep as part of the setup.";
  if (key === "orderBlock") return "Requires a valid order block in the setup.";
  if (key === "fairValueGap") return "Requires an active fair value gap in the setup.";
  return "Requires market structure to agree with the trade direction.";
}

export function strategyConfluenceHint(baseId: SmcStrategyId, key: keyof Omit<StrategyConfluence, "minScore">): string {
  if (key === "htfAlignment") return "Adds the selected score when the higher-timeframe bias agrees with the trade.";
  if (key === "primaryConfirmed") {
    return baseId === "chochReversal"
      ? "Adds the selected score when the change of character is confirmed."
      : "Adds the selected score when the primary setup is confirmed.";
  }
  if (key === "validOrderBlock") return "Adds the selected score when a valid order block is present.";
  if (key === "activeFvg") return "Adds the selected score when an active fair value gap is present.";
  if (key === "liquiditySweep") return "Adds the selected score when a liquidity sweep is present.";
  if (key === "sessionTiming") return "Adds the selected score when the setup forms inside a selected session.";
  return "Adds the selected score when the entry candle confirms the setup.";
}
