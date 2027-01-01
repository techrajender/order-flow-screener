import type { OrderHandleKind } from "@/lib/engine/chartOrders";
import type { OrderOverlayTarget } from "@/lib/render/chartOrderOverlay";

/** In-progress chart drag of an entry, take profit, or stop loss line. */
export interface OrderLevelDrag {
  orderId: string;
  isDraft: boolean;
  kind: OrderHandleKind;
  startY: number;
  /** Latest price under the pointer. The order itself is unchanged until drop. */
  price: number | null;
  moved: boolean;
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
