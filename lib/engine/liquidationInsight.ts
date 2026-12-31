import { LEVERAGE_TIERS } from "@/lib/engine/liquidationLevels";

export type InsightTone = "buy" | "sell" | "warn" | "muted";

export interface InsightStep {
  label: string;
  text: string;
  tone?: InsightTone;
}

export interface InsightPairItem {
  title: string;
  during: string;
  after: string;
  tone: "buy" | "sell";
}

export interface LiquidationInsight {
  heading: string;
  summary: string;
  steps: InsightStep[];
  /** Side-by-side summary so both short and long liquidation mechanics are always visible. */
  bothSides?: readonly [InsightPairItem, InsightPairItem];
  footnote: string;
}

export type ClusterStrength = "Minimal" | "Low" | "Moderate" | "High";

/** Wider tooltip width so the step sequence and side-by-side long/short cards read comfortably. */
export const LIQUIDATION_TOOLTIP_WIDTH = 460;

const HEATMAP_BOTH_SIDES: readonly [InsightPairItem, InsightPairItem] = [
  {
    title: "Short liquidity (above)",
    during: "Forced market buys push price up through the band.",
    after: "Once cleared, buy fuel ends — price can drop without fresh buyers.",
    tone: "buy",
  },
  {
    title: "Long liquidity (below)",
    during: "Forced market sells push price down through the band.",
    after: "Once cleared, sell fuel ends — price can bounce without fresh sellers.",
    tone: "sell",
  },
];

const TIMELINE_BOTH_SIDES: readonly [InsightPairItem, InsightPairItem] = [
  {
    title: "Short liquidations (green)",
    during: "Forced market buys pushed price up during the squeeze.",
    after: "Once absorbed, price can drop if organic buyers don't follow.",
    tone: "buy",
  },
  {
    title: "Long liquidations (red)",
    during: "Forced market sells pushed price down during the flush.",
    after: "Once absorbed, price can bounce if organic sellers don't follow.",
    tone: "sell",
  },
];

const HEATMAP_FOOTNOTE = `Est. from Binance OI changes and taker flow across ${LEVERAGE_TIERS.map((t) => `${t.leverage}×`).join(" / ")} leverage — not exchange-published positions.`;
const TIMELINE_FOOTNOTE =
  "Realised forced closes from live venue liquidation feeds. Spikes reflect forced-order impact, not permanent direction.";

/** Classify a pooled 3-bin heatmap reading relative to the map's 99th-percentile single cell. */
export function heatmapClusterStrength(total: number, scale: number): ClusterStrength {
  if (!(total > 0)) return "Minimal";
  if (!(scale > 0)) return "Moderate";
  if (total < scale * 0.05) return "Minimal";
  if (total >= scale * 1.2) return "High";
  if (total >= scale * 0.45) return "Moderate";
  return "Low";
}

export interface HeatmapInsightInput {
  longNotional: number;
  shortNotional: number;
  /** Price level under the cursor. */
  price: number;
  /** Bar close price (reference for above/below). */
  close: number;
  /** 99th-percentile single-bin value from `LiquidationMap.scale`. */
  scale: number;
}

export function buildHeatmapLiquidationInsight({
  longNotional,
  shortNotional,
  price,
  close,
  scale,
}: HeatmapInsightInput): LiquidationInsight {
  const total = longNotional + shortNotional;
  const strength = heatmapClusterStrength(total, scale);

  if (strength === "Minimal") {
    return {
      heading: "No major cluster here · how both sides work",
      summary: "Little estimated liquidation liquidity sits at this price band.",
      steps: [],
      bothSides: HEATMAP_BOTH_SIDES,
      footnote: HEATMAP_FOOTNOTE,
    };
  }

  const shortShare = shortNotional / total;

  if (shortShare >= 0.6) {
    return {
      heading: "Short liquidation cluster · how it works",
      summary:
        price >= close
          ? "During the sweep, forced buys push price up — afterward, price can still go down."
          : "Shorts waiting near/below this bar's price; clearing them triggers forced buys.",
      steps: [
        {
          label: "1 Approach",
          text: "Price trades up into this band where leveraged short positions hit liquidation.",
          tone: "muted",
        },
        {
          label: "2 During",
          text: "Forced market buy orders close shorts, pushing price up in a spike or squeeze.",
          tone: "buy",
        },
        {
          label: "3 Exhaustion",
          text: "Resting asks, profit-taking, and new shorts absorb those buys; once cleared, forced buy fuel ends.",
          tone: "warn",
        },
        {
          label: "4 After",
          text: "Without fresh organic buyers stepping in, price can reverse down. Continuation up needs real buying to replace forced flow.",
          tone: "sell",
        },
        {
          label: "Watch",
          text: "Rejection back below the band with weak or falling CVD favors a drop; strong spot-led buying favors continuation.",
          tone: "muted",
        },
      ],
      bothSides: HEATMAP_BOTH_SIDES,
      footnote: HEATMAP_FOOTNOTE,
    };
  }

  if (shortShare <= 0.4) {
    return {
      heading: "Long liquidation cluster · how it works",
      summary:
        price <= close
          ? "During the flush, forced sells push price down — afterward, price can still bounce up."
          : "Longs waiting near/above this bar's price; clearing them triggers forced sells.",
      steps: [
        {
          label: "1 Approach",
          text: "Price trades down into this band where leveraged long positions hit liquidation.",
          tone: "muted",
        },
        {
          label: "2 During",
          text: "Forced market sell orders close longs, pushing price down in a sharp flush.",
          tone: "sell",
        },
        {
          label: "3 Exhaustion",
          text: "Resting bids, dip buyers, and new longs absorb those sells; once cleared, forced sell fuel ends.",
          tone: "warn",
        },
        {
          label: "4 After",
          text: "Without fresh organic sellers stepping in, price can bounce up. Continuation down needs real selling to replace forced flow.",
          tone: "buy",
        },
        {
          label: "Watch",
          text: "Reclaim back above the band with stabilizing or rising CVD favors a bounce; sustained spot-led selling favors continuation.",
          tone: "muted",
        },
      ],
      bothSides: HEATMAP_BOTH_SIDES,
      footnote: HEATMAP_FOOTNOTE,
    };
  }

  return {
    heading: "Mixed long & short clusters · how it works",
    summary: "Both sides sit near this level — whichever triggers first drives the initial spike.",
    steps: [
      {
        label: "After",
        text: "Watch whether price holds past the swept extreme on sustained flow or snaps back inside once forced orders stop.",
        tone: "warn",
      },
    ],
    bothSides: HEATMAP_BOTH_SIDES,
    footnote: HEATMAP_FOOTNOTE,
  };
}

export interface TimelineInsightInput {
  longNotional: number;
  shortNotional: number;
  count: number;
  isCascade?: boolean;
}

export function buildTimelineLiquidationInsight({
  longNotional,
  shortNotional,
  count,
  isCascade = false,
}: TimelineInsightInput): LiquidationInsight {
  const total = longNotional + shortNotional;

  if (count <= 0 || !(total > 0)) {
    return {
      heading: "Quiet bucket · how both sides work",
      summary: "No forced closes recorded in this bucket.",
      steps: [],
      bothSides: TIMELINE_BOTH_SIDES,
      footnote: TIMELINE_FOOTNOTE,
    };
  }

  const shortShare = shortNotional / total;
  const tag = isCascade ? " (cascade)" : "";

  if (shortShare >= 0.6) {
    return {
      heading: `Short liquidations${tag} · how it works`,
      summary: "Forced buys pushed price up during this bucket — price can drop after once they stop.",
      steps: [
        {
          label: "During",
          text: "Shorts were force-closed via market buys, adding upward pressure inside this bucket.",
          tone: "buy",
        },
        {
          label: "After",
          text: "Once resting asks absorb that forced buying, price can pull back down unless fresh organic buyers replace it.",
          tone: "sell",
        },
        {
          label: "Watch",
          text: "Fading volume or negative CVD after the spike favors exhaustion; strong spot-led buying favors continuation.",
          tone: "muted",
        },
      ],
      bothSides: TIMELINE_BOTH_SIDES,
      footnote: TIMELINE_FOOTNOTE,
    };
  }

  if (shortShare <= 0.4) {
    return {
      heading: `Long liquidations${tag} · how it works`,
      summary: "Forced sells pushed price down during this bucket — price can bounce after once they stop.",
      steps: [
        {
          label: "During",
          text: "Longs were force-closed via market sells, adding downward pressure inside this bucket.",
          tone: "sell",
        },
        {
          label: "After",
          text: "Once resting bids absorb that forced selling, price can bounce up unless fresh organic sellers replace it.",
          tone: "buy",
        },
        {
          label: "Watch",
          text: "Fading volume or positive CVD after the flush favors exhaustion; strong spot-led selling favors continuation.",
          tone: "muted",
        },
      ],
      bothSides: TIMELINE_BOTH_SIDES,
      footnote: TIMELINE_FOOTNOTE,
    };
  }

  return {
    heading: `Both sides liquidated${tag} · how it works`,
    summary: "Two-sided forced closes often mark choppy sweeps or a range turn.",
    steps: [
      {
        label: "After",
        text: "Check which side cleared last and whether price holds beyond the swept extreme.",
        tone: "warn",
      },
    ],
    bothSides: TIMELINE_BOTH_SIDES,
    footnote: TIMELINE_FOOTNOTE,
  };
}
