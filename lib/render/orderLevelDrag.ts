import type { OrderHandleKind } from "@/lib/engine/chartOrders";
import { clampPriceScroll, verticalPanPad } from "@/lib/engine/priceFollow";
import type { OrderOverlayTarget } from "@/lib/render/chartOrderOverlay";

/** In-progress chart drag of an entry, take profit, or stop loss line. */
export interface OrderLevelDrag {
  orderId: string;
  isDraft: boolean;
  kind: OrderHandleKind;
  startY: number;
  /** Latest pointer Y, used while the chart scrolls under a held drag. */
  lastY?: number;
  /** Latest price under the pointer. The order itself is unchanged until drop. */
  price: number | null;
  moved: boolean;
}

export interface OrderDragLayout {
  plotT: number;
  plotB: number;
  maxPrice: number;
  tick: number;
  rows: number;
}

export interface OrderDragView {
  scrollY: number;
  rowH: number;
  followY: boolean;
}

/** Draw the dragged line at the pointer price without writing the order yet. */
export function orderTargetsWithDragPreview(
  targets: OrderOverlayTarget[],
  drag: OrderLevelDrag | null
): OrderOverlayTarget[] {
  if (!drag || !drag.moved || drag.price == null) return targets;
  const key = drag.kind === "entry" ? "entryPrice" : drag.kind === "tp" ? "tpPrice" : "slPrice";
  return targets.map((target) => (target.orderId === drag.orderId ? { ...target, [key]: drag.price } : target));
}

/** Price under a chart Y, using the current vertical scroll. */
export function priceAtChartY(
  y: number,
  plotT: number,
  scrollY: number,
  rowH: number,
  maxPrice: number,
  tick: number
): number {
  return maxPrice - ((y - plotT + scrollY) / rowH) * tick;
}

/**
 * Scroll the price ladder while a line is dragged toward the top or bottom edge.
 * Positive values move the view down so lower prices come into the plot.
 */
export function orderDragEdgeScroll(y: number, plotT: number, plotB: number, rowH: number): number {
  const edge = Math.max(28, rowH * 2.2);
  const step = Math.max(7, rowH * 0.9);
  if (y >= plotB - edge) {
    const depth = Math.min(1.4, (y - (plotB - edge)) / edge);
    return step * (0.4 + depth);
  }
  if (y <= plotT + edge) {
    const depth = Math.min(1.4, (plotT + edge - y) / edge);
    return -step * (0.4 + depth);
  }
  return 0;
}

/**
 * Keep the dragged line under the pointer. The chart stays at the scrolled
 * location, and a drag near the edge pans the ladder so the drop can land
 * above or below the prices that were on screen.
 */
export function advanceOrderLevelDrag(
  drag: OrderLevelDrag,
  y: number,
  layout: OrderDragLayout,
  view: OrderDragView,
  threshold: number
): boolean {
  drag.lastY = y;
  view.followY = false;
  if (!drag.moved && Math.abs(y - drag.startY) < threshold) return false;
  drag.moved = true;
  const plotH = layout.plotB - layout.plotT;
  const totalH = layout.rows * view.rowH;
  const delta = orderDragEdgeScroll(y, layout.plotT, layout.plotB, view.rowH);
  if (delta !== 0) {
    view.scrollY = clampPriceScroll(view.scrollY + delta, totalH, plotH, verticalPanPad(totalH, plotH, view.rowH));
  }
  drag.price = priceAtChartY(y, layout.plotT, view.scrollY, view.rowH, layout.maxPrice, layout.tick);
  return orderDragEdgeScroll(y, layout.plotT, layout.plotB, view.rowH) !== 0;
}
