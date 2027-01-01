"use client";

import { listLeaves } from "@/lib/engine/chartLayout";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";
import { useLayoutStore } from "@/lib/store/layoutStore";
import { useUIStore } from "@/lib/store/uiStore";

/**
 * Where the order window renders.
 * Classic layout docks it beside the workspace at full height. A maximized chart
 * and the grid layout keep it inside the chart panel so it stays reachable.
 */
export function useOrderPanelPlacement() {
  const open = useChartOrderStore((s) => s.panelOpen);
  const classic = useLayoutStore((s) => s.mode === "classic");
  const chartMaximized = useUIStore((s) => s.maximizedPanel === "Footprint");
  const available = useUIStore((s) => {
    const leaves = listLeaves(s.chartLayout);
    return leaves.length === 1 ? s.footprintView === "candle" : leaves.some((leaf) => leaf.view === "candle");
  });

  const visible = open && available;
  const docked = visible && classic && !chartMaximized;
  return { available, docked, inline: visible && !docked };
}
