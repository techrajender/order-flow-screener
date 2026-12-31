/**
 * @jest-environment node
 */
import {
  MAX_CHART_PANES,
  closeLeaf,
  countLeaves,
  createPairLayout,
  createSingleLayout,
  deriveTopSplitMode,
  findLeaf,
  listLeaves,
  sanitizeChartLayout,
  splitLeaf,
  updateLeaf,
  updateSplitRatio,
  type ChartLayoutNode,
} from "@/lib/engine/chartLayout";

describe("chartLayout", () => {
  it("supports recursive split and stack on any pane up to MAX_CHART_PANES", () => {
    let root: ChartLayoutNode = createSingleLayout("cluster");
    expect(countLeaves(root)).toBe(1);
    expect(deriveTopSplitMode(root)).toBe("off");

    // Split footprint -> cluster + candle side-by-side
    root = splitLeaf(root, "pane-main", "side", undefined, "pane-b");
    expect(countLeaves(root)).toBe(2);
    expect(deriveTopSplitMode(root)).toBe("side");
    expect(findLeaf(root, "pane-b")?.view).toBe("candle");

    // Stack the candle pane -> cluster | (candle / profile)
    root = splitLeaf(root, "pane-b", "stack", "profile", "pane-c");
    expect(countLeaves(root)).toBe(3);
    expect(listLeaves(root).map((l) => l.view)).toEqual(["cluster", "candle", "profile"]);

    // Update any leaf's view and timeframe independently
    root = updateLeaf(root, "pane-c", { view: "candle", timeframe: "15m" });
    expect(findLeaf(root, "pane-c")).toMatchObject({ view: "candle", timeframe: "15m" });

    // Resize any split node cleanly clamped to 0.2..0.8
    if (root.type === "split") {
      root = updateSplitRatio(root, root.id, 0.95);
      expect(root.type === "split" ? root.ratio : null).toBe(0.8);
      if (root.type === "split") {
        root = updateSplitRatio(root, root.id, 0.05);
        expect(root.type === "split" ? root.ratio : null).toBe(0.2);
      }
    }

    // Respect MAX_CHART_PANES cap
    while (countLeaves(root) < MAX_CHART_PANES) {
      root = splitLeaf(root, listLeaves(root)[0].id, "side");
    }
    expect(countLeaves(root)).toBe(MAX_CHART_PANES);
    expect(splitLeaf(root, listLeaves(root)[0].id, "stack")).toBe(root);
  });

  it("collapses parent split when closing a leaf and never deletes the last pane", () => {
    let root: ChartLayoutNode = createPairLayout("side", "cluster", "5m");
    root = splitLeaf(root, "pane-2", "stack", "profile", "pane-3");
    expect(countLeaves(root)).toBe(3);

    root = closeLeaf(root, "pane-2");
    expect(countLeaves(root)).toBe(2);
    expect(listLeaves(root).map((l) => l.id)).toEqual(["pane-main", "pane-3"]);

    root = closeLeaf(root, "pane-main");
    expect(countLeaves(root)).toBe(1);
    expect(deriveTopSplitMode(root)).toBe("off");

    // Closing the last leaf is a no-op
    expect(closeLeaf(root, "pane-3")).toBe(root);
  });

  it("sanitizes legacy splitView settings and malformed trees cleanly", () => {
    const migrated = sanitizeChartLayout(undefined, "stack", "profile", 0.62, "15m");
    expect(migrated.type).toBe("split");
    if (migrated.type === "split") {
      expect(migrated.direction).toBe("stack");
      expect(migrated.ratio).toBe(0.62);
      expect(migrated.first).toMatchObject({ type: "leaf", view: "profile" });
      expect(migrated.second).toMatchObject({ type: "leaf", view: "candle", timeframe: "15m" });
    }

    const dedup = sanitizeChartLayout({
      type: "split",
      id: "s1",
      direction: "side",
      ratio: 2,
      first: { type: "leaf", id: "dup", view: "candle", timeframe: "bad" },
      second: { type: "leaf", id: "dup", view: "unknown", timeframe: "1h" },
    });
    expect(dedup.type).toBe("split");
    if (dedup.type === "split") {
      expect(dedup.ratio).toBe(0.8);
      expect(dedup.first.id).not.toBe(dedup.second.id);
      expect(dedup.first).toMatchObject({ view: "candle", timeframe: null });
      expect(dedup.second).toMatchObject({ view: "cluster", timeframe: "1h" });
    }
  });
});
