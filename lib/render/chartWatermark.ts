// Centre-plot watermark: optional rapoX lockup, script, interval, and timestamp.

import { brandLockupSrc } from "@/lib/brandMark";
import {
  formatWatermarkHeadline,
  formatWatermarkTimestamp,
  type ChartWatermarkSettings,
} from "@/lib/engine/chartWatermark";
import { uiFontFamily, type Palette } from "@/hooks/useCanvas";

const lockupImages = new Map<string, HTMLImageElement>();

function lockupImage(src: string): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  let img = lockupImages.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    lockupImages.set(src, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

function currentTheme(): string | null {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.getAttribute("data-theme");
}

export function drawChartWatermark(
  ctx: CanvasRenderingContext2D,
  opts: {
    plotL: number;
    plotR: number;
    plotT: number;
    plotB: number;
    settings: ChartWatermarkSettings;
    script: string;
    interval: string;
    timestamp: number;
    p: Palette;
  }
) {
  const { plotL, plotR, plotT, plotB, settings, script, interval, timestamp, p } = opts;
  if (!settings.enabled) return;

  const headline = formatWatermarkHeadline(script, interval, settings.script, settings.interval);
  const timeLabel = settings.timestamp ? formatWatermarkTimestamp(timestamp) : "";
  if (!settings.logo && !headline && !timeLabel) return;

  const plotW = plotR - plotL;
  const plotH = plotB - plotT;
  if (plotW < 80 || plotH < 60) return;

  const ink = settings.color ?? p.text;
  const mark = Math.max(22, Math.min(40, Math.round(Math.min(plotW, plotH) * 0.08)));
  const headlineSize = Math.max(18, Math.min(42, Math.round(Math.min(plotW * 0.07, plotH * 0.09))));
  const timeSize = Math.max(11, Math.min(16, Math.round(headlineSize * 0.42)));
  const gap = Math.max(6, Math.round(mark * 0.22));
  const lockup = settings.logo ? lockupImage(brandLockupSrc(currentTheme())) : null;
  const lockupH = mark;
  const lockupW = lockup ? Math.round(lockupH * (lockup.naturalWidth / lockup.naturalHeight)) : 0;

  let blockH = 0;
  if (settings.logo) blockH += mark;
  if (headline) blockH += (settings.logo ? gap : 0) + headlineSize;
  if (timeLabel) blockH += (settings.logo || headline ? gap * 0.7 : 0) + timeSize;

  const cx = (plotL + plotR) / 2;
  let y = (plotT + plotB) / 2 - blockH / 2;

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  if (settings.logo) {
    if (lockup) {
      ctx.globalAlpha = 0.28;
      ctx.drawImage(lockup, cx - lockupW / 2, y, lockupW, lockupH);
    }
    y += mark;
  }

  if (headline) {
    if (settings.logo) y += gap;
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = ink;
    ctx.font = `700 ${headlineSize}px ${uiFontFamily()}`;
    ctx.fillText(headline, cx, y);
    y += headlineSize;
  }

  if (timeLabel) {
    if (settings.logo || headline) y += gap * 0.7;
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = ink;
    ctx.font = `500 ${timeSize}px ${uiFontFamily()}`;
    ctx.fillText(timeLabel, cx, y);
  }

  ctx.restore();
}
