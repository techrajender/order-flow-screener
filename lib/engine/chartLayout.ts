// ============================================================
// RECURSIVE CHART SPLIT / STACK LAYOUT MODEL
// Pure JSON-serializable binary tree supporting any combination
// of Cluster, Profile, and Candlestick panes (up to MAX_CHART_PANES).
// ============================================================

import { TIMEFRAME_OPTIONS, type Timeframe } from "@/lib/types/market";

export type ChartPaneView = "cluster" | "profile" | "candle";
export type SplitDirection = "side" | "stack";
export type TopSplitMode = "off" | SplitDirection;

export interface ChartLeafNode {
  type: "leaf";
  id: string;
  view: ChartPaneView;
  /** Explicit interval for this pane, or null to follow the main session timeframe. */
  timeframe: Timeframe | null;
}

export interface ChartSplitNode {
  type: "split";
  id: string;
  direction: SplitDirection;
  /** Fraction (0.2..0.8) allocated to `first`. */
  ratio: number;
  first: ChartLayoutNode;
  second: ChartLayoutNode;
}

export type ChartLayoutNode = ChartLeafNode | ChartSplitNode;

export const MAX_CHART_PANES = 6;
const VALID_VIEWS = new Set<string>(["cluster", "profile", "candle"]);
const VALID_TIMEFRAMES = new Set<string>(TIMEFRAME_OPTIONS.map((o) => o.value));

let idCounter = 0;

function nextId(prefix: string): string {
  idCounter = (idCounter + 1) % 1_000_000;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

export function clampSplitRatio(ratio: unknown, fallback = 0.5): number {
  if (typeof ratio !== "number" || !Number.isFinite(ratio)) return fallback;
  return Math.min(0.8, Math.max(0.2, Number(ratio.toFixed(3))));
}

function sanitizeView(value: unknown, fallback: ChartPaneView = "cluster"): ChartPaneView {
  return typeof value === "string" && VALID_VIEWS.has(value) ? (value as ChartPaneView) : fallback;
}

function sanitizeTf(value: unknown): Timeframe | null {
  return typeof value === "string" && VALID_TIMEFRAMES.has(value) ? (value as Timeframe) : null;
}

export function createLeaf(
  view: ChartPaneView = "cluster",
  timeframe: Timeframe | null = null,
  id = nextId("pane")
): ChartLeafNode {
  return { type: "leaf", id, view, timeframe };
}

export function createSingleLayout(view: ChartPaneView = "cluster"): ChartLeafNode {
  return createLeaf(view, null, "pane-main");
}

export function createPairLayout(
  direction: SplitDirection,
  primaryView: ChartPaneView = "cluster",
  secondaryTf: Timeframe | null = null,
  ratio = 0.5
): ChartSplitNode {
  const firstView: ChartPaneView = primaryView;
  const secondView: ChartPaneView = primaryView === "candle" ? "cluster" : "candle";
  return {
    type: "split",
    id: "split-root",
    direction,
    ratio: clampSplitRatio(ratio),
    first: createLeaf(firstView, null, "pane-main"),
    second: createLeaf(secondView, secondaryTf, "pane-2"),
  };
}

export function countLeaves(node: ChartLayoutNode): number {
  if (node.type === "leaf") return 1;
  return countLeaves(node.first) + countLeaves(node.second);
}

export function listLeaves(node: ChartLayoutNode): ChartLeafNode[] {
  if (node.type === "leaf") return [node];
  return [...listLeaves(node.first), ...listLeaves(node.second)];
}

export function findLeaf(node: ChartLayoutNode, id: string): ChartLeafNode | null {
  if (node.type === "leaf") return node.id === id ? node : null;
  return findLeaf(node.first, id) ?? findLeaf(node.second, id);
}

export function firstLeaf(node: ChartLayoutNode): ChartLeafNode {
  return node.type === "leaf" ? node : firstLeaf(node.first);
}

export function deriveTopSplitMode(root: ChartLayoutNode): TopSplitMode {
  return root.type === "split" ? root.direction : "off";
}

export function defaultSplitChildView(parentView: ChartPaneView): ChartPaneView {
  return parentView === "candle" ? "cluster" : "candle";
}

export function splitLeaf(
  root: ChartLayoutNode,
  leafId: string,
  direction: SplitDirection,
  newView?: ChartPaneView,
  newId?: string
): ChartLayoutNode {
  if (countLeaves(root) >= MAX_CHART_PANES) return root;
  const recurse = (node: ChartLayoutNode): ChartLayoutNode => {
    if (node.type === "leaf") {
      if (node.id !== leafId) return node;
      const childView = newView ?? defaultSplitChildView(node.view);
      return {
        type: "split",
        id: nextId("split"),
        direction,
        ratio: 0.5,
        first: node,
        second: createLeaf(childView, node.timeframe, newId ?? nextId("pane")),
      };
    }
    const nextFirst = recurse(node.first);
    if (nextFirst !== node.first) return { ...node, first: nextFirst };
    const nextSecond = recurse(node.second);
    if (nextSecond !== node.second) return { ...node, second: nextSecond };
    return node;
  };
  return recurse(root);
}

export function closeLeaf(root: ChartLayoutNode, leafId: string): ChartLayoutNode {
  if (root.type === "leaf") return root;
  const recurse = (node: ChartLayoutNode): ChartLayoutNode | null => {
    if (node.type === "leaf") return node.id === leafId ? null : node;
    const nextFirst = recurse(node.first);
    if (nextFirst === null) return node.second;
    const nextSecond = recurse(node.second);
    if (nextSecond === null) return node.first;
    if (nextFirst === node.first && nextSecond === node.second) return node;
    return { ...node, first: nextFirst, second: nextSecond };
  };
  return recurse(root) ?? root;
}

export function updateLeaf(
  root: ChartLayoutNode,
  leafId: string,
  patch: Partial<Pick<ChartLeafNode, "view" | "timeframe">>
): ChartLayoutNode {
  const recurse = (node: ChartLayoutNode): ChartLayoutNode => {
    if (node.type === "leaf") {
      if (node.id !== leafId) return node;
      const nextView = patch.view ?? node.view;
      const nextTf = patch.timeframe === undefined ? node.timeframe : patch.timeframe;
      if (nextView === node.view && nextTf === node.timeframe) return node;
      return { ...node, view: nextView, timeframe: nextTf };
    }
    const nextFirst = recurse(node.first);
    if (nextFirst !== node.first) return { ...node, first: nextFirst };
    const nextSecond = recurse(node.second);
    if (nextSecond !== node.second) return { ...node, second: nextSecond };
    return node;
  };
  return recurse(root);
}

export function updateSplitRatio(root: ChartLayoutNode, splitId: string, ratio: number): ChartLayoutNode {
  const clamped = clampSplitRatio(ratio);
  const recurse = (node: ChartLayoutNode): ChartLayoutNode => {
    if (node.type === "leaf") return node;
    if (node.id === splitId) return node.ratio === clamped ? node : { ...node, ratio: clamped };
    const nextFirst = recurse(node.first);
    if (nextFirst !== node.first) return { ...node, first: nextFirst };
    const nextSecond = recurse(node.second);
    if (nextSecond !== node.second) return { ...node, second: nextSecond };
    return node;
  };
  return recurse(root);
}

export function sanitizeChartLayout(
  saved: unknown,
  fallbackSplitView: TopSplitMode = "off",
  fallbackView: ChartPaneView = "cluster",
  fallbackRatio = 0.5,
  fallbackCandleTf: Timeframe | null = null
): ChartLayoutNode {
  const usedIds = new Set<string>();
  const uniqueId = (rawId: unknown, prefix: string): string => {
    const cleaned = typeof rawId === "string" && rawId.trim() ? rawId.trim().slice(0, 48) : nextId(prefix);
    if (!usedIds.has(cleaned)) {
      usedIds.add(cleaned);
      return cleaned;
    }
    let idx = 2;
    while (usedIds.has(`${cleaned}-${idx}`)) idx++;
    const next = `${cleaned}-${idx}`;
    usedIds.add(next);
    return next;
  };

  let leafCount = 0;
  const parse = (raw: unknown): ChartLayoutNode | null => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    if (obj.type === "leaf") {
      if (leafCount >= MAX_CHART_PANES) return null;
      leafCount++;
      return {
        type: "leaf",
        id: uniqueId(obj.id, "pane"),
        view: sanitizeView(obj.view, fallbackView),
        timeframe: sanitizeTf(obj.timeframe),
      };
    }
    if (obj.type === "split") {
      const first = parse(obj.first);
      const second = parse(obj.second);
      if (first && second) {
        return {
          type: "split",
          id: uniqueId(obj.id, "split"),
          direction: obj.direction === "stack" ? "stack" : "side",
          ratio: clampSplitRatio(obj.ratio),
          first,
          second,
        };
      }
      return first ?? second;
    }
    return null;
  };

  const parsed = parse(saved);
  if (parsed) return parsed;
  if (fallbackSplitView === "side" || fallbackSplitView === "stack") {
    return createPairLayout(fallbackSplitView, fallbackView, fallbackCandleTf, fallbackRatio);
  }
  return createSingleLayout(fallbackView);
}
