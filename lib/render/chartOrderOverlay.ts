// ============================================================
// ON-CHART ORDER OVERLAY RENDERER & HIT TESTING
// Draws Exness / TradingView-style draggable Entry, TP, and SL
// lines with shaded risk/reward zones and compact pills on the
// Candlestick chart canvas.
// ============================================================

import { monoFont, withAlpha, type Palette } from "@/hooks/useCanvas";
import {
  computeOrderPnl,
  formatOrderPillPnl,
  formatOrderQty,
  priceToPips,
  type OrderHandleKind,
  type OrderSide,
  type PillDisplayMode,
} from "@/lib/engine/chartOrders";
import type { PriceAxisTag } from "@/lib/render/priceChart";

export interface OrderOverlayTarget {
  orderId: string;
  isDraft: boolean;
  side: OrderSide;
  label: string;
  qty: number;
  entryPrice: number;
  tpPrice: number | null;
  slPrice: number | null;
  pipSize?: number;
  contractSize?: number;
  pillDisplay?: PillDisplayMode;
  /** Optional live mark/close price for placed active orders to display live floating PnL. */
  livePrice?: number;
  focused: boolean;
  /** Draft TP/SL chips appear only after the ticket switch is on. */
  tpslEnabled?: boolean;
}

export interface OrderHit {
  orderId: string;
  isDraft: boolean;
  kind: OrderHandleKind;
  action: "drag" | "close";
  x: number;
  y: number;
  w: number;
  h: number;
  /** Y center of the horizontal line for full-width line dragging. */
  lineY: number;
}

/** Saved left/right edges of the TP/SL background, as fractions of the plot width. */
export interface OrderZoneBox {
  leftRatio: number;
  rightRatio: number;
}

export interface OrderZoneRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface OrderZoneResize {
  edge: "left" | "right";
  left: number;
  right: number;
}

const LINE_HIT_PAD = 6;
const ZONE_EDGE_PAD = 6;
const ZONE_MIN_W = 80;
const PILL_H = 22;
const INLINE_CHIP_GAP = 5;
/** Gap between order pills and the price scale, leaving room for the dotted TP/SL connector. */
export const ORDER_PILL_AXIS_GAP = 58;
const CONNECTOR_INSET = 22;
const DIAMOND_R = 4.5;
/** Buy entry lines and pills use this blue, matching the pending-order ticket look. */
export const ORDER_BUY_COLOR = "#4c8dff";
export const ORDER_SELL_COLOR = "#f4566b";
/** Default stop-loss brown, matching the theme warn colour. */
export const ORDER_SL_COLOR = "#f5a524";

function drawOrderPill(
  ctx: CanvasRenderingContext2D,
  y: number,
  qtyText: string,
  labelText: string,
  color: string,
  plotL: number,
  rightX: number,
  p: Palette,
  alpha: number,
  dashed = false,
  labelColor = color
): { pillX: number; pillY: number; pillW: number; closeX: number; closeW: number } {
  ctx.font = monoFont(10.5, 600);
  const padX = 7;
  const qtyW = ctx.measureText(qtyText).width + padX * 2;
  const labelW = ctx.measureText(labelText).width + padX * 2;
  const closeW = 22;
  const totalW = qtyW + labelW + closeW;
  // Keep a gap before the price scale so the TP/SL connector and axis tags stay readable.
  const pillX = Math.max(plotL + 6, Math.round(rightX - totalW));
  const pillY = Math.round(y - PILL_H / 2);

  ctx.save();
  ctx.globalAlpha = alpha;
  // Crisp solid backing so grid lines and candles never bleed through the pill.
  ctx.fillStyle = p.bgPanel;
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, totalW, PILL_H, 4);
  ctx.fill();

  // Quantity cell uses the same level color, with white text.
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, totalW, PILL_H, 4);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.fillRect(pillX, pillY, qtyW, PILL_H);
  ctx.restore();

  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.setLineDash(dashed ? [2, 2] : []);
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, totalW, PILL_H, 4);
  ctx.stroke();
  ctx.setLineDash([]);

  // Internal dividers between [qty | label | ×]
  ctx.strokeStyle = withAlpha(color, 0.45);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pillX + qtyW + 0.5, pillY + 2);
  ctx.lineTo(pillX + qtyW + 0.5, pillY + PILL_H - 2);
  ctx.moveTo(pillX + qtyW + labelW + 0.5, pillY + 2);
  ctx.lineTo(pillX + qtyW + labelW + 0.5, pillY + PILL_H - 2);
  ctx.stroke();

  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  const midY = pillY + PILL_H / 2 + 0.5;

  ctx.font = monoFont(10.5, 600);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(qtyText, pillX + qtyW / 2, midY);
  ctx.fillStyle = labelColor;
  ctx.fillText(labelText, pillX + qtyW + labelW / 2, midY);

  // Close (×) glyph
  const cx = pillX + qtyW + labelW + closeW / 2;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx - 3.5, midY - 3.5);
  ctx.lineTo(cx + 3.5, midY + 3.5);
  ctx.moveTo(cx + 3.5, midY - 3.5);
  ctx.lineTo(cx - 3.5, midY + 3.5);
  ctx.stroke();
  ctx.restore();

  return { pillX, pillY, pillW: totalW, closeX: pillX + qtyW + labelW, closeW };
}

function formatLivePnlLabel(value: number, pips: number | null, mode: PillDisplayMode): string {
  if (mode === "pips" && pips !== null && Number.isFinite(pips)) {
    const sign = pips > 0 ? "+" : pips < 0 ? "-" : "";
    return `${sign}${Math.abs(pips)}`;
  }
  if (!Number.isFinite(value)) return "0.00";
  const abs = Math.abs(value).toFixed(2);
  if (value > 0) return `+${abs}`;
  if (value < 0) return `-${abs}`;
  return abs;
}

function drawInlineHandle(
  ctx: CanvasRenderingContext2D,
  rightX: number,
  y: number,
  text: string,
  color: string,
  plotL: number,
  p: Palette,
  alpha: number
): { x: number; y: number; w: number; h: number } | null {
  ctx.font = monoFont(10, 700);
  const w = Math.ceil(ctx.measureText(text).width + 12);
  const x = Math.round(rightX - w);
  if (x < plotL + 4) return null;
  const top = Math.round(y - PILL_H / 2);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = p.bgPanel;
  ctx.beginPath();
  ctx.roundRect(x, top, w, PILL_H, 4);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.15;
  ctx.setLineDash([2, 2]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + w / 2, top + PILL_H / 2 + 0.5);
  ctx.restore();
  return { x, y: top, w, h: PILL_H };
}

function drawDiamond(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  fill: string,
  stroke: string
) {
  const cx = Math.round(x) + 0.5;
  const cy = Math.round(y) + 0.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy - DIAMOND_R);
  ctx.lineTo(cx + DIAMOND_R, cy);
  ctx.lineTo(cx, cy + DIAMOND_R);
  ctx.lineTo(cx - DIAMOND_R, cy);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.35;
  ctx.setLineDash([]);
  ctx.stroke();
}

function drawOrderBracket(
  ctx: CanvasRenderingContext2D,
  x: number,
  entryY: number,
  tpY: number | null,
  slY: number | null,
  entryColor: string,
  tpColor: string,
  slColor: string,
  alpha: number,
  plotT: number,
  plotB: number,
  bg: string
) {
  const ys = [entryY, tpY, slY].filter((y): y is number => y !== null);
  if (ys.length < 2) return;
  const top = Math.min(...ys);
  const bot = Math.max(...ys);
  if (bot < plotT - 2 || top > plotB + 2) return;
  const y0 = Math.max(plotT, Math.min(plotB, top));
  const y1 = Math.max(plotT, Math.min(plotB, bot));
  const cx = Math.round(x) + 0.5;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = entryColor;
  ctx.lineWidth = 1.35;
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  ctx.moveTo(cx, Math.round(y0) + 0.5);
  ctx.lineTo(cx, Math.round(y1) + 0.5);
  ctx.stroke();
  ctx.setLineDash([]);

  if (tpY !== null && tpY >= plotT - 4 && tpY <= plotB + 4) {
    drawDiamond(ctx, x, tpY, bg, tpColor);
  }
  if (entryY >= plotT - 4 && entryY <= plotB + 4) {
    drawDiamond(ctx, x, entryY, entryColor, entryColor);
  }
  if (slY !== null && slY >= plotT - 4 && slY <= plotB + 4) {
    drawDiamond(ctx, x, slY, bg, slColor);
  }
  ctx.restore();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Right edge the TP/SL background may reach: before the order pills and price scale. */
export function orderZoneMaxRight(plotR: number): number {
  return plotR - ORDER_PILL_AXIS_GAP - 6;
}

/**
 * Default background runs from the recent candles to `boxEndX`.
 * A saved box keeps the user's width. Neither may run into the price scale.
 */
export function resolveOrderZoneBox(opts: {
  plotL: number;
  plotR: number;
  boxStartX: number;
  boxEndX: number;
  saved?: OrderZoneBox | null;
  preview?: { left: number; right: number } | null;
}): { left: number; right: number } {
  const maxRight = Math.max(opts.plotL + ZONE_MIN_W, orderZoneMaxRight(opts.plotR));
  const plotW = Math.max(1, opts.plotR - opts.plotL);
  let left: number;
  let right: number;
  if (opts.preview) {
    left = opts.preview.left;
    right = opts.preview.right;
  } else if (opts.saved) {
    left = opts.plotL + opts.saved.leftRatio * plotW;
    right = opts.plotL + opts.saved.rightRatio * plotW;
  } else {
    left = opts.boxStartX;
    right = opts.boxEndX;
  }
  left = clamp(left, opts.plotL, maxRight - ZONE_MIN_W);
  right = clamp(right, left + ZONE_MIN_W, maxRight);
  return { left, right };
}

export function orderZoneBoxFromPixels(
  plotL: number,
  plotR: number,
  left: number,
  right: number
): OrderZoneBox {
  const plotW = Math.max(1, plotR - plotL);
  return {
    leftRatio: clamp((left - plotL) / plotW, 0, 1),
    rightRatio: clamp((right - plotL) / plotW, 0, 1),
  };
}

export function hitTestOrderZoneEdge(
  box: OrderZoneRect | null,
  x: number,
  y: number
): "left" | "right" | null {
  if (!box) return null;
  if (y < box.top - ZONE_EDGE_PAD || y > box.bottom + ZONE_EDGE_PAD) return null;
  if (Math.abs(x - box.right) <= ZONE_EDGE_PAD) return "right";
  if (Math.abs(x - box.left) <= ZONE_EDGE_PAD) return "left";
  return null;
}

export function orderHitIsHandle(hit: OrderHit, x: number, y: number): boolean {
  return x >= hit.x && x <= hit.x + hit.w && y >= hit.y && y <= hit.y + hit.h;
}

export function drawChartOrderOverlays(
  ctx: CanvasRenderingContext2D,
  opts: {
    targets: OrderOverlayTarget[];
    plotL: number;
    plotR: number;
    plotT: number;
    plotB: number;
    rowH: number;
    priceY: (price: number) => number;
    /** Horizontal anchor for the shaded reward/risk box (typically near the live candles). */
    boxStartX: number;
    boxEndX: number;
    zoneBox?: OrderZoneBox | null;
    zonePreview?: { left: number; right: number } | null;
    showZoneFill?: boolean;
    buyColor?: string;
    sellColor?: string;
    selectedOrderId?: string | null;
    draggingOrderId?: string | null;
    p: Palette;
  }
): { hits: OrderHit[]; axisTags: PriceAxisTag[]; zone: OrderZoneRect | null } {
  const { targets, plotL, plotR, plotT, plotB, rowH, priceY, boxStartX, boxEndX, p } = opts;
  const selectedOrderId = opts.selectedOrderId ?? null;
  const draggingOrderId = opts.draggingOrderId ?? null;
  const showZoneFill = opts.showZoneFill ?? true;
  const buyColor = opts.buyColor ?? ORDER_BUY_COLOR;
  const sellColor = opts.sellColor ?? ORDER_SELL_COLOR;
  const hits: OrderHit[] = [];
  const axisTags: PriceAxisTag[] = [];
  if (!targets.length) return { hits, axisTags, zone: null };

  const ordered = [...targets].sort((a, b) => Number(a.focused) - Number(b.focused));
  const zoneBox = resolveOrderZoneBox({
    plotL,
    plotR,
    boxStartX,
    boxEndX,
    saved: opts.zoneBox,
    preview: opts.zonePreview,
  });
  const zoneL = zoneBox.left;
  const zoneR = zoneBox.right;
  const zoneW = zoneR - zoneL;
  const pillRight = plotR - ORDER_PILL_AXIS_GAP;
  const connectorX = Math.min(plotR - 10, Math.max(pillRight + 16, plotR - CONNECTOR_INSET));
  let zoneTop = Number.POSITIVE_INFINITY;
  let zoneBottom = Number.NEGATIVE_INFINITY;

  for (const target of ordered) {
    const alpha = target.focused ? 1 : 0.58;
    const entryY = priceY(target.entryPrice) + rowH / 2;
    // Every order keeps its TP and SL on the canvas. Unselected levels stay visible and only dim.
    const tpY = target.tpPrice && target.tpPrice > 0 ? priceY(target.tpPrice) + rowH / 2 : null;
    const slY = target.slPrice && target.slPrice > 0 ? priceY(target.slPrice) + rowH / 2 : null;
    const hasLivePnl = !target.isDraft && target.livePrice !== undefined && target.livePrice > 0;
    const livePnl = hasLivePnl
      ? computeOrderPnl(target.side, target.entryPrice, target.livePrice!, target.qty, target.contractSize ?? 1)
      : null;
    const livePips = hasLivePnl && target.pipSize && target.pipSize > 0
      ? (target.side === "buy" ? 1 : -1) * priceToPips(target.livePrice!, target.entryPrice, target.pipSize)
      : null;
    const entryColor = target.side === "buy" ? buyColor : sellColor;
    const entryLabel = hasLivePnl
      ? formatLivePnlLabel(livePnl!, livePips, target.pillDisplay ?? "usd")
      : target.label;
    const tpColor = p.buy;
    const slColor = p.warn || ORDER_SL_COLOR;
    const qtyText = formatOrderQty(target.qty);

    // 1. Shaded TP / SL zones stay with every placed order that has those legs.
    if (showZoneFill) {
      if (tpY !== null) {
        const top = Math.min(entryY, tpY);
        const h = Math.abs(tpY - entryY);
        if (top + h >= plotT && top <= plotB) {
          ctx.fillStyle = withAlpha(tpColor, target.focused ? 0.16 : 0.08);
          ctx.fillRect(zoneL, top, zoneW, Math.max(1, h));
          zoneTop = Math.min(zoneTop, top);
          zoneBottom = Math.max(zoneBottom, top + h);
        }
      }
      if (slY !== null) {
        const top = Math.min(entryY, slY);
        const h = Math.abs(slY - entryY);
        if (top + h >= plotT && top <= plotB) {
          ctx.fillStyle = withAlpha(slColor, target.focused ? 0.16 : 0.08);
          ctx.fillRect(zoneL, top, zoneW, Math.max(1, h));
          zoneTop = Math.min(zoneTop, top);
          zoneBottom = Math.max(zoneBottom, top + h);
        }
      }
    }

    // 2. Horizontal lines (Entry solid/crisp; selected TP/SL dotted)
    const drawLine = (y: number, color: string, dashed: boolean) => {
      if (y < plotT - 2 || y > plotB + 2) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = target.focused ? 1 : 0.75;
      ctx.setLineDash(dashed ? [2, 3] : []);
      ctx.beginPath();
      ctx.moveTo(plotL, Math.round(y) + 0.5);
      ctx.lineTo(plotR, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.restore();
    };

    if (tpY !== null) drawLine(tpY, tpColor, true);
    if (slY !== null) drawLine(slY, slColor, true);
    drawLine(entryY, entryColor, false);

    // 3. Pills anchored cleanly against the right price bar.
    const pushPill = (kind: OrderHandleKind, y: number, labelText: string, color: string, dashed: boolean, labelColor = color) => {
      if (y < plotT - PILL_H || y > plotB + PILL_H) return null;
      const box = drawOrderPill(ctx, y, qtyText, labelText, color, plotL, pillRight, p, alpha, dashed, labelColor);
      hits.push({
        orderId: target.orderId,
        isDraft: target.isDraft,
        kind,
        action: "close",
        x: box.closeX,
        y: box.pillY,
        w: box.closeW,
        h: PILL_H,
        lineY: y,
      });
      hits.push({
        orderId: target.orderId,
        isDraft: target.isDraft,
        kind,
        action: "drag",
        x: box.pillX,
        y: box.pillY,
        w: box.pillW - box.closeW,
        h: PILL_H,
        lineY: y,
      });
      return box;
    };

    if (tpY !== null && target.tpPrice) {
      const tpPnl = computeOrderPnl(target.side, target.entryPrice, target.tpPrice, target.qty, target.contractSize ?? 1);
      const tpPips = target.pipSize && target.pipSize > 0
        ? (target.side === "buy" ? 1 : -1) * priceToPips(target.tpPrice, target.entryPrice, target.pipSize)
        : null;
      pushPill("tp", tpY, formatOrderPillPnl(tpPnl, tpPips, target.pillDisplay ?? "usd"), tpColor, true);
      axisTags.push([target.tpPrice, target.focused ? tpColor : withAlpha(tpColor, 0.58)]);
    }
    if (slY !== null && target.slPrice) {
      const slPnl = computeOrderPnl(target.side, target.entryPrice, target.slPrice, target.qty, target.contractSize ?? 1);
      const slPips = target.pipSize && target.pipSize > 0
        ? (target.side === "buy" ? 1 : -1) * priceToPips(target.slPrice, target.entryPrice, target.pipSize)
        : null;
      pushPill("sl", slY, formatOrderPillPnl(slPnl, slPips, target.pillDisplay ?? "usd"), slColor, true);
      axisTags.push([target.slPrice, target.focused ? slColor : withAlpha(slColor, 0.58)]);
    }
    const pnlColor = hasLivePnl ? (livePnl! >= 0 ? p.buy : p.sell) : entryColor;
    const entryBox = pushPill("entry", entryY, entryLabel, entryColor, hasLivePnl, pnlColor);
    axisTags.push([target.entryPrice, target.focused ? entryColor : withAlpha(entryColor, 0.58)]);

    // Right-side bracket from entry to TP / SL: shown while dragging those legs, or after clicking the order.
    const showConnection =
      (selectedOrderId !== null && selectedOrderId === target.orderId) || draggingOrderId === target.orderId;
    if (showConnection && (tpY !== null || slY !== null)) {
      drawOrderBracket(ctx, connectorX, entryY, tpY, slY, entryColor, tpColor, slColor, alpha, plotT, plotB, p.bgPanel);
    }

    // 4. Compact inline [TP] [SL] drag handles on the Entry line when a leg isn't placed yet.
    // A draft keeps those chips hidden until Take Profit / Stop Loss is switched on.
    const showInlineLegs = target.focused && (!target.isDraft || target.tpslEnabled === true);
    if (entryBox && showInlineLegs) {
      let cursorRight = entryBox.pillX - INLINE_CHIP_GAP;
      if (slY === null) {
        const box = drawInlineHandle(ctx, cursorRight, entryY, "SL", slColor, plotL, p, alpha);
        if (box) {
          hits.push({
            orderId: target.orderId,
            isDraft: target.isDraft,
            kind: "sl",
            action: "drag",
            x: box.x,
            y: box.y,
            w: box.w,
            h: box.h,
            lineY: -9999,
          });
          cursorRight = box.x - INLINE_CHIP_GAP;
        }
      }
      if (tpY === null) {
        const box = drawInlineHandle(ctx, cursorRight, entryY, "TP", tpColor, plotL, p, alpha);
        if (box) {
          hits.push({
            orderId: target.orderId,
            isDraft: target.isDraft,
            kind: "tp",
            action: "drag",
            x: box.x,
            y: box.y,
            w: box.w,
            h: box.h,
            lineY: -9999,
          });
        }
      }
    }
  }

  const zone =
    showZoneFill && Number.isFinite(zoneTop) && zoneBottom > zoneTop
      ? { left: zoneL, right: zoneR, top: zoneTop, bottom: zoneBottom }
      : null;
  if (zone) {
    ctx.save();
    ctx.strokeStyle = withAlpha(p.buy, 0.7);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(Math.round(zone.left) + 0.5, zone.top);
    ctx.lineTo(Math.round(zone.left) + 0.5, zone.bottom);
    ctx.moveTo(Math.round(zone.right) + 0.5, zone.top);
    ctx.lineTo(Math.round(zone.right) + 0.5, zone.bottom);
    ctx.stroke();
    ctx.restore();
  }

  return { hits, axisTags, zone };
}

/** Hit-test pill close buttons first, then pill bodies, then the horizontal lines themselves. */
export function hitTestOrderOverlay(
  hits: readonly OrderHit[],
  x: number,
  y: number,
  plotL: number,
  plotR: number
): OrderHit | null {
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    if (h.action !== "close") continue;
    if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
  }
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    if (h.action !== "drag") continue;
    if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
  }
  if (x >= plotL && x <= plotR) {
    let best: OrderHit | null = null;
    let bestDist = LINE_HIT_PAD;
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i];
      if (h.action !== "drag") continue;
      const dist = Math.abs(y - h.lineY);
      if (dist <= bestDist) {
        best = h;
        bestDist = dist;
      }
    }
    return best;
  }
  return null;
}
