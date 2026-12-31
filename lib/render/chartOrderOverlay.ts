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

const LINE_HIT_PAD = 6;
const PILL_H = 22;
const INLINE_CHIP_GAP = 5;

function drawOrderPill(
  ctx: CanvasRenderingContext2D,
  y: number,
  qtyText: string,
  labelText: string,
  color: string,
  plotL: number,
  plotR: number,
  p: Palette,
  alpha: number,
  dashed = false
): { pillX: number; pillY: number; pillW: number; closeX: number; closeW: number } {
  ctx.font = monoFont(10.5, 600);
  const padX = 7;
  const qtyW = ctx.measureText(qtyText).width + padX * 2;
  const labelW = ctx.measureText(labelText).width + padX * 2;
  const closeW = 22;
  const totalW = qtyW + labelW + closeW;
  // Stick pills flush against the right price bar so they stay near price tags when panning/zooming.
  const pillX = Math.max(plotL + 6, Math.round(plotR - totalW - 8));
  const pillY = Math.round(y - PILL_H / 2);

  ctx.save();
  ctx.globalAlpha = alpha;
  // Crisp solid backing so grid lines and candles never bleed through the pill.
  ctx.fillStyle = p.bgPanel;
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, totalW, PILL_H, 4);
  ctx.fill();

  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.setLineDash(dashed ? [2, 2] : []);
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

  ctx.fillStyle = color;
  ctx.font = monoFont(10.5, 600);
  ctx.fillText(qtyText, pillX + qtyW / 2, midY);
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
    showZoneFill?: boolean;
    buyColor?: string;
    sellColor?: string;
    p: Palette;
  }
): { hits: OrderHit[]; axisTags: PriceAxisTag[] } {
  const { targets, plotL, plotR, plotT, plotB, rowH, priceY, boxStartX, boxEndX, p } = opts;
  const showZoneFill = opts.showZoneFill ?? true;
  const buyColor = opts.buyColor ?? p.buy;
  const sellColor = opts.sellColor ?? p.sell;
  const hits: OrderHit[] = [];
  const axisTags: PriceAxisTag[] = [];
  if (!targets.length) return { hits, axisTags };

  const ordered = [...targets].sort((a, b) => Number(a.focused) - Number(b.focused));
  const zoneR = Math.max(plotL + 60, plotR - 2);
  const zoneL = Math.max(plotL, Math.min(zoneR - 120, boxStartX));
  const zoneW = zoneR - zoneL;
  void boxEndX;

  for (const target of ordered) {
    const alpha = target.focused ? 1 : 0.72;
    const entryY = priceY(target.entryPrice) + rowH / 2;
    const tpY = target.tpPrice && target.tpPrice > 0 ? priceY(target.tpPrice) + rowH / 2 : null;
    const slY = target.slPrice && target.slPrice > 0 ? priceY(target.slPrice) + rowH / 2 : null;
    const hasLivePnl = !target.isDraft && target.livePrice !== undefined && target.livePrice > 0;
    const livePnl = hasLivePnl
      ? computeOrderPnl(target.side, target.entryPrice, target.livePrice!, target.qty, target.contractSize ?? 1)
      : null;
    const livePips = hasLivePnl && target.pipSize && target.pipSize > 0
      ? (target.side === "buy" ? 1 : -1) * priceToPips(target.livePrice!, target.entryPrice, target.pipSize)
      : null;
    const entryColor = hasLivePnl ? (livePnl! >= 0 ? buyColor : sellColor) : target.side === "buy" ? buyColor : sellColor;
    const entryLabel = hasLivePnl
      ? formatOrderPillPnl(livePnl!, livePips, target.pillDisplay ?? "usd")
      : target.label;
    const tpColor = buyColor;
    const slColor = sellColor;
    const qtyText = formatOrderQty(target.qty);

    // 1. Optional shaded TP / SL reward & risk zones
    if (showZoneFill) {
      if (tpY !== null) {
        const top = Math.min(entryY, tpY);
        const h = Math.abs(tpY - entryY);
        if (top + h >= plotT && top <= plotB) {
          ctx.fillStyle = withAlpha(buyColor, target.focused ? 0.14 : 0.07);
          ctx.fillRect(zoneL, top, zoneW, Math.max(1, h));
        }
      }
      if (slY !== null) {
        const top = Math.min(entryY, slY);
        const h = Math.abs(slY - entryY);
        if (top + h >= plotT && top <= plotB) {
          ctx.fillStyle = withAlpha(sellColor, target.focused ? 0.14 : 0.07);
          ctx.fillRect(zoneL, top, zoneW, Math.max(1, h));
        }
      }
    }

    // 2. Horizontal lines (Entry solid/crisp; TP/SL dotted)
    const drawLine = (y: number, color: string, dashed: boolean) => {
      if (y < plotT - 2 || y > plotB + 2) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = target.focused ? 1.25 : 1;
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
    const pushPill = (kind: OrderHandleKind, y: number, labelText: string, color: string, dashed: boolean) => {
      if (y < plotT - PILL_H || y > plotB + PILL_H) return null;
      const box = drawOrderPill(ctx, y, qtyText, labelText, color, plotL, plotR, p, alpha, dashed);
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
      if (target.focused) axisTags.push([target.tpPrice, tpColor]);
    }
    if (slY !== null && target.slPrice) {
      const slPnl = computeOrderPnl(target.side, target.entryPrice, target.slPrice, target.qty, target.contractSize ?? 1);
      const slPips = target.pipSize && target.pipSize > 0
        ? (target.side === "buy" ? 1 : -1) * priceToPips(target.slPrice, target.entryPrice, target.pipSize)
        : null;
      pushPill("sl", slY, formatOrderPillPnl(slPnl, slPips, target.pillDisplay ?? "usd"), slColor, true);
      if (target.focused) axisTags.push([target.slPrice, slColor]);
    }
    const entryBox = pushPill("entry", entryY, entryLabel, entryColor, false);
    if (target.focused) axisTags.push([target.entryPrice, entryColor]);

    // 4. Compact inline [TP] [SL] drag handles on the Entry line when a leg isn't placed yet.
    if (entryBox && target.focused) {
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

  return { hits, axisTags };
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
