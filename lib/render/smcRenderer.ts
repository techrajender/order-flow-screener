// ============================================================
// SMC MARKET STRUCTURE CANVAS2D RENDERER
// Renders causal SMC structure, liquidity, FVGs, Order Blocks,
// Premium/Discount, historical prediction ghosts, and next-candle
// projection ONLY over the Candlestick ("candle") chart view.
// ============================================================

import { monoFont, withAlpha, type Palette } from "@/hooks/useCanvas";
import {
  resolveLabelAlign,
  smcLineDash,
  type SmcLabelAlign,
  type SmcLabelAlignOverride,
  type SmcSettings,
  type SmcStructureResult,
} from "@/lib/engine/smc";

interface PlacedLabel {
  x: number;
  y: number;
  halfW: number;
}

function mixHex(hex: string, target: string, amount: number): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex) || !/^#[0-9a-fA-F]{6}$/.test(target)) return hex;
  const p = (h: string, o: number) => parseInt(h.slice(o, o + 2), 16);
  const m = (a: number, b: number) => Math.round(a + (b - a) * amount);
  const r = m(p(hex, 1), p(target, 1)).toString(16).padStart(2, "0");
  const g = m(p(hex, 3), p(target, 3)).toString(16).padStart(2, "0");
  const b = m(p(hex, 5), p(target, 5)).toString(16).padStart(2, "0");
  return `#${r}${g}${b}`;
}

export function drawSmcStructure(
  ctx: CanvasRenderingContext2D,
  result: SmcStructureResult,
  settings: SmcSettings,
  opts: {
    candleCount: number;
    colX: (index: number) => number;
    colW: number;
    rowH: number;
    priceY: (price: number) => number;
    plotL: number;
    plotR: number;
    plotT: number;
    plotB: number;
    p: Palette;
  }
): void {
  if (!settings.enabled) return;
  const { candleCount, colX, colW, rowH, priceY, plotL, plotR, plotT, plotB, p } = opts;
  const fs = settings.labelSize;
  const placed: PlacedLabel[] = [];
  const labelH = fs + 4;
  // Extend active drawings 5 candles past the last candle (clamped inside the plot).
  const lastCandleRight = candleCount > 0 ? Math.min(plotR, colX(candleCount - 1) + colW * 6) : plotR;

  const clampMidX = (left: number, right: number) => {
    const lo = Math.max(plotL + 16, left);
    const hi = Math.min(plotR - 16, right);
    return hi > lo ? (lo + hi) / 2 : Math.max(plotL + 16, Math.min(plotR - 16, (left + right) / 2));
  };

  const alignedX = (left: number, right: number, align: SmcLabelAlign, pad = 22) => {
    const lo = Math.max(plotL + pad, left + pad);
    const hi = Math.min(plotR - pad, right - pad);
    if (hi <= lo) return clampMidX(left, right);
    if (align === "left") return lo;
    if (align === "right") return hi;
    return (lo + hi) / 2;
  };

  const placeLabelY = (x: number, preferredY: number, dir: -1 | 1, halfW: number): number => {
    let y = preferredY;
    for (let step = 0; step < 6; step++) {
      const hit = placed.some((l) => Math.abs(l.x - x) < l.halfW + halfW + 4 && Math.abs(l.y - y) < labelH);
      if (!hit) break;
      y += dir * (labelH + 2);
    }
    y = Math.max(plotT + fs, Math.min(plotB - fs, y));
    placed.push({ x, y, halfW });
    return y;
  };

  const drawLabel = (text: string, x: number, preferredY: number, color: string, dir: -1 | 1, weight = 600, alpha = 1) => {
    ctx.font = monoFont(fs, weight);
    const w = ctx.measureText(text).width;
    const y = placeLabelY(x, preferredY, dir, w / 2);
    ctx.fillStyle = withAlpha(color, alpha);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, Math.round(x), Math.round(y));
  };

  // 1. Premium / Discount / EQ 50%
  if (settings.showPremiumDiscount && result.premiumDiscount) {
    const pd = result.premiumDiscount;
    const left = Math.max(plotL, colX(pd.startIndex));
    const right = lastCandleRight;
    if (right > left) {
      const yHi = priceY(pd.high);
      const yEq = priceY(pd.equilibrium) + rowH / 2;
      const yLo = priceY(pd.low) + rowH;
      if (settings.pdOpacity > 0) {
        ctx.fillStyle = withAlpha(settings.premiumColor, settings.pdOpacity);
        ctx.fillRect(left, yHi, right - left, Math.max(1, yEq - yHi));
        ctx.fillStyle = withAlpha(settings.discountColor, settings.pdOpacity);
        ctx.fillRect(left, yEq, right - left, Math.max(1, yLo - yEq));
      }
      ctx.save();
      ctx.strokeStyle = withAlpha(settings.eqLineColor, settings.eqLineOpacity);
      ctx.lineWidth = settings.eqLineWidth;
      ctx.setLineDash(smcLineDash(settings.eqLineStyle));
      ctx.beginPath();
      ctx.moveTo(left, Math.round(yEq) + 0.5);
      ctx.lineTo(right, Math.round(yEq) + 0.5);
      ctx.stroke();
      ctx.restore();
      const pdAlign = resolveLabelAlign(settings.pdLabelAlign, settings.labelAlign);
      const lx = alignedX(left, right, pdAlign, 36);
      drawLabel("PREMIUM", lx, yHi + fs + 2, settings.premiumColor, 1, 600, 0.75);
      drawLabel("EQ 50%", lx, yEq - fs, settings.eqLineColor, -1, 600, 0.85);
      drawLabel("DISCOUNT", lx, yLo - fs - 2, settings.discountColor, -1, 600, 0.75);
    }
  }

  const drawZone = (
    zone: SmcStructureResult["fvgs"][number],
    optsZone: {
      baseColor: string;
      borderColor: string;
      fillOpacity: number;
      borderStyle: SmcSettings["fvgBorderStyle"];
      borderWidth: number;
      borderOpacity: number;
      label: string;
      align: SmcLabelAlign;
      midline?: boolean;
      dashed?: boolean;
    }
  ) => {
    const x0 = colX(zone.startIndex);
    const x1 = zone.mitigated ? colX(zone.endIndex) + colW : lastCandleRight;
    if (x1 <= plotL || x0 >= plotR) return;
    const left = Math.max(plotL, x0);
    const right = Math.min(lastCandleRight, x1);
    const yTop = priceY(zone.top);
    const yBot = priceY(zone.bottom) + rowH;
    if (yBot < plotT || yTop > plotB) return;
    const width = Math.max(1, right - left);
    const height = Math.max(2, yBot - yTop);
    if (optsZone.fillOpacity > 0) {
      ctx.fillStyle = withAlpha(optsZone.baseColor, optsZone.fillOpacity);
      ctx.fillRect(left, yTop, width, height);
    }
    if (optsZone.borderOpacity > 0) {
      ctx.save();
      const lw = optsZone.borderWidth;
      const half = lw / 2;
      ctx.strokeStyle = withAlpha(optsZone.borderColor, optsZone.borderOpacity);
      ctx.lineWidth = lw;
      ctx.setLineDash(optsZone.dashed ? [4, 3] : smcLineDash(optsZone.borderStyle));
      ctx.strokeRect(left + half, yTop + half, Math.max(0, width - lw), Math.max(0, height - lw));
      ctx.restore();
    }
    if (optsZone.midline && !zone.mitigated && height >= 8) {
      const yMid = Math.round((yTop + yBot) / 2) + 0.5;
      ctx.save();
      ctx.strokeStyle = withAlpha(optsZone.borderColor, Math.min(1, optsZone.borderOpacity * 0.8));
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(left, yMid);
      ctx.lineTo(right, yMid);
      ctx.stroke();
      ctx.restore();
    }
    if (width >= 26 && height >= fs) {
      const txt = zone.mitigated && width >= 72 ? `${optsZone.label} (filled)` : optsZone.label;
      ctx.font = monoFont(Math.max(8, fs - 1), 600);
      ctx.fillStyle = withAlpha(optsZone.borderColor, zone.mitigated ? 0.55 : 0.9);
      ctx.textBaseline = "middle";
      if (optsZone.align === "right") {
        ctx.textAlign = "right";
        ctx.fillText(txt, Math.round(right - 4), Math.round((yTop + yBot) / 2));
      } else if (optsZone.align === "center") {
        ctx.textAlign = "center";
        ctx.fillText(txt, Math.round((left + right) / 2), Math.round((yTop + yBot) / 2));
      } else {
        ctx.textAlign = "left";
        ctx.fillText(txt, Math.round(left + 4), Math.round((yTop + yBot) / 2));
      }
    }
  };

  const zoneLabelAlign = (specific: SmcLabelAlignOverride, mitigated: boolean): SmcLabelAlign =>
    specific !== "default" ? specific : mitigated ? "center" : "right";

  // 2. Fair Value Gaps (broken first, active on top)
  if (settings.showFvg) {
    const ordered = [...result.fvgs.filter((f) => f.mitigated), ...result.fvgs.filter((f) => !f.mitigated)];
    for (const fvg of ordered) {
      const raw = fvg.direction === "bull" ? settings.fvgBullColor : settings.fvgBearColor;
      const brokenTint = settings.brokenFvgColor || mixHex(raw, p.light ? "#ffffff" : "#94a3b8", 0.35);
      drawZone(fvg, {
        baseColor: fvg.mitigated ? brokenTint : raw,
        borderColor: fvg.mitigated ? brokenTint : (settings.fvgBorderColor || raw),
        fillOpacity: fvg.mitigated ? settings.brokenFvgOpacity : settings.fvgOpacity,
        borderStyle: settings.fvgBorderStyle,
        borderWidth: settings.fvgBorderWidth,
        borderOpacity: fvg.mitigated ? settings.brokenFvgBorderOpacity : settings.fvgBorderOpacity,
        label: settings.labelFvg,
        align: zoneLabelAlign(settings.fvgLabelAlign, fvg.mitigated),
        midline: settings.showFvgMidline,
        dashed: fvg.mitigated,
      });
    }
  }

  // 3. External Order Blocks
  if (settings.showExternal && settings.showOrderBlocks) {
    for (const ob of result.orderBlocks) {
      const base = ob.direction === "bull" ? settings.obBullColor : settings.obBearColor;
      drawZone(ob, {
        baseColor: base,
        borderColor: settings.obBorderColor || base,
        fillOpacity: ob.mitigated ? settings.obOpacity * 0.45 : settings.obOpacity,
        borderStyle: settings.obBorderStyle,
        borderWidth: settings.obBorderWidth,
        borderOpacity: ob.mitigated ? settings.obBorderOpacity * 0.4 : settings.obBorderOpacity,
        label: ob.direction === "bull" ? settings.labelObBull : settings.labelObBear,
        align: zoneLabelAlign(settings.obLabelAlign, ob.mitigated),
        dashed: ob.mitigated,
      });
    }
  }

  // 4. Internal Order Blocks
  if (settings.internalOrderBlocks) {
    for (const ob of result.internalOrderBlocks) {
      const base = ob.direction === "bull" ? settings.internalBullColor : settings.internalBearColor;
      drawZone(ob, {
        baseColor: base,
        borderColor: base,
        fillOpacity: ob.mitigated ? settings.obOpacity * 0.3 : settings.obOpacity * 0.7,
        borderStyle: "dotted",
        borderWidth: 1,
        borderOpacity: ob.mitigated ? settings.obBorderOpacity * 0.3 : settings.obBorderOpacity * 0.65,
        label: ob.direction === "bull" ? `i${settings.labelObBull}` : `i${settings.labelObBear}`,
        align: zoneLabelAlign(settings.obLabelAlign, ob.mitigated),
        dashed: true,
      });
    }
  }

  // 5. Liquidity Pools (EQH / EQL)
  if (settings.showLiquidityPools) {
    for (const pool of result.liquidityPools) {
      const x0 = colX(pool.startIndex) + colW / 2;
      const x1 = pool.swept && !settings.extendSweptLiquidity ? colX(pool.endIndex) + colW / 2 : lastCandleRight;
      if (x1 <= plotL || x0 >= plotR) continue;
      const y = Math.round(priceY(pool.price) + rowH / 2) + 0.5;
      if (y < plotT || y > plotB) continue;
      const color = pool.swept ? (settings.sweptLiquidityColor || settings.liquidityColor) : settings.liquidityColor;
      const opacity = pool.swept ? settings.sweptLiquidityOpacity : settings.liquidityOpacity;
      ctx.save();
      ctx.strokeStyle = withAlpha(color, opacity);
      ctx.lineWidth = settings.liquidityLineWidth;
      ctx.setLineDash(smcLineDash(settings.liquidityLineStyle));
      ctx.beginPath();
      ctx.moveTo(Math.max(plotL, x0), y);
      ctx.lineTo(Math.min(plotR, x1), y);
      ctx.stroke();
      ctx.restore();
      if (pool.swept && x1 >= plotL && x1 <= plotR) {
        ctx.fillStyle = withAlpha(color, opacity);
        ctx.beginPath();
        ctx.arc(x1, y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      const baseLbl = pool.kind === "EQH" ? settings.labelEqh : settings.labelEql;
      const txt = pool.touches >= 3 ? `${baseLbl} ×${pool.touches}` : baseLbl;
      const liqAlign = resolveLabelAlign(settings.liquidityLabelAlign, settings.labelAlign);
      drawLabel(txt, alignedX(x0, x1, liqAlign, 22), y + (pool.kind === "EQH" ? -(fs * 0.85) : fs * 0.85), color, pool.kind === "EQH" ? -1 : 1, 600, opacity);
    }
  }

  // 6. Liquidity Sweeps (BSL× / SSL×)
  if (settings.showLiquiditySweeps) {
    for (const sweep of result.liquiditySweeps) {
      const x = colX(sweep.sweepIndex) + colW / 2;
      if (x < plotL || x > plotR) continue;
      const y = priceY(sweep.price) + rowH / 2;
      if (y < plotT || y > plotB) continue;
      const color = sweep.kind === "BSL" ? settings.bearColor : settings.bullColor;
      const txt = sweep.kind === "BSL" ? settings.labelBsl : settings.labelSsl;
      drawLabel(txt, x, y + (sweep.kind === "BSL" ? -fs - 3 : fs + 3), color, sweep.kind === "BSL" ? -1 : 1, 700, 0.92);
    }
  }

  const drawBreak = (br: SmcStructureResult["breaks"][number]) => {
    const x0 = colX(br.startIndex) + colW / 2;
    const x1 = colX(br.endIndex) + colW / 2;
    if (x1 <= plotL || x0 >= plotR) return;
    const y = Math.round(priceY(br.price) + rowH / 2) + 0.5;
    if (y < plotT || y > plotB) return;
    const isChoch = br.kind === "CHoCH";
    const color = br.internal
      ? br.direction === "bull" ? settings.internalBullColor : settings.internalBearColor
      : br.direction === "bull" ? settings.bullColor : settings.bearColor;
    const opacity = br.internal
      ? settings.internalOpacity
      : isChoch ? settings.chochOpacity : settings.bosOpacity;
    const lw = br.internal ? settings.internalLineWidth : isChoch ? settings.chochLineWidth : settings.bosLineWidth;
    const style = br.internal ? settings.internalLineStyle : isChoch ? settings.chochLineStyle : settings.bosLineStyle;
    ctx.save();
    ctx.strokeStyle = withAlpha(color, opacity);
    ctx.lineWidth = lw;
    ctx.setLineDash(smcLineDash(style));
    ctx.beginPath();
    ctx.moveTo(Math.max(plotL, x0), y);
    ctx.lineTo(Math.min(plotR, x1), y);
    ctx.stroke();
    ctx.restore();
    const baseTxt = isChoch ? settings.labelChoch : settings.labelBos;
    const txt = br.internal ? `i${baseTxt}` : baseTxt;
    const brAlign = resolveLabelAlign(settings.structureLabelAlign, settings.labelAlign);
    drawLabel(txt, alignedX(x0, x1, brAlign, 22), y + (br.direction === "bull" ? -(fs * 0.85) : fs * 0.85), color, br.direction === "bull" ? -1 : 1, br.internal ? 500 : 700, opacity);
  };

  // 7. Internal Structure Breaks
  if (settings.showInternal) {
    for (const br of result.internalBreaks) drawBreak(br);
  }

  // 8. External Structure Breaks
  if (settings.showExternal) {
    for (const br of result.breaks) {
      if (br.kind === "BOS" && !settings.showBos) continue;
      if (br.kind === "CHoCH" && !settings.showChoch) continue;
      drawBreak(br);
    }
  }

  // 9. External Swing Labels
  if (settings.showExternal && settings.showSwingLabels) {
    for (const sp of result.swingPoints) {
      const x = colX(sp.index) + colW / 2;
      if (x < plotL || x > plotR) continue;
      const y = priceY(sp.price) + (sp.kind === "high" ? -fs : rowH + fs);
      if (y < plotT || y > plotB) continue;
      drawLabel(sp.label, x, y, sp.kind === "high" ? settings.bearColor : settings.bullColor, sp.kind === "high" ? -1 : 1, 600, 0.88);
    }
  }

  // 10. Internal Swing Labels
  if (settings.internalSwingLabels) {
    for (const sp of result.internalSwingPoints) {
      const x = colX(sp.index) + colW / 2;
      if (x < plotL || x > plotR) continue;
      const y = priceY(sp.price) + (sp.kind === "high" ? -fs : rowH + fs);
      if (y < plotT || y > plotB) continue;
      drawLabel(`i${sp.label}`, x, y, sp.kind === "high" ? settings.internalBearColor : settings.internalBullColor, sp.kind === "high" ? -1 : 1, 500, settings.internalOpacity);
    }
  }

  // 11. Historical Prediction Ghosts (✓ / ×)
  if (settings.showPredictionCandle && settings.showPredictionHistory) {
    for (const hp of result.historicalPredictions) {
      const x = colX(hp.index);
      if (x > plotR || x + colW < plotL) continue;
      const color =
        hp.direction === "BULL"
          ? settings.predictionBullColor
          : hp.direction === "BEAR"
            ? settings.predictionBearColor
            : settings.predictionNeutralColor;
      const cx = Math.round(x + colW / 2);
      const bodyW = Math.max(2, Math.min(Math.round(colW * 0.45), Math.round(colW - 4)));
      const yOpen = priceY(hp.open) + rowH / 2;
      const yClose = priceY(hp.close) + rowH / 2;
      const top = Math.round(Math.min(yOpen, yClose));
      const height = Math.max(2, Math.round(Math.abs(yClose - yOpen)));
      ctx.save();
      ctx.fillStyle = withAlpha(color, Math.max(0.06, settings.predictionOpacity * 0.6));
      ctx.fillRect(Math.round(cx + 0.5 - bodyW / 2), top, bodyW, height);
      if (hp.hit !== null) {
        ctx.font = monoFont(Math.max(8, fs - 1), 700);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = withAlpha(hp.hit ? settings.bullColor : settings.bearColor, 0.9);
        ctx.fillText(hp.hit ? "✓" : "×", cx, Math.max(plotT + 8, Math.min(plotB - 8, priceY(hp.high) - 8)));
      }
      ctx.restore();
    }
  }

  // 12. Projected Next Candle (EST badge + optional magnet line)
  if (settings.showPredictionCandle && result.predictionCandle) {
    const pred = result.predictionCandle;
    const x = colX(candleCount);
    const fillColor =
      pred.direction === "BULL"
        ? settings.predictionBullColor || settings.bullColor
        : pred.direction === "BEAR"
          ? settings.predictionBearColor || settings.bearColor
          : settings.predictionNeutralColor;
    const borderColor = settings.predictionBorderColor || fillColor;
    const cx = Math.round(x + colW / 2);
    const bodyW = Math.max(3, Math.min(Math.round(colW * 0.6), Math.round(colW - 3)));
    const bodyLeft = Math.round(cx + 0.5 - bodyW / 2);
    const yOpen = priceY(pred.open) + rowH / 2;
    const yClose = priceY(pred.close) + rowH / 2;
    const yHigh = Math.round(priceY(pred.high));
    const yLow = Math.round(priceY(pred.low) + rowH);
    const top = Math.round(Math.min(yOpen, yClose));
    const height = Math.max(2, Math.round(Math.abs(yClose - yOpen)));

    if (pred.magnetPrice !== undefined && cx >= plotL && cx <= plotR + colW) {
      const ym = Math.round(priceY(pred.magnetPrice) + rowH / 2) + 0.5;
      if (ym >= plotT && ym <= plotB) {
        ctx.save();
        ctx.strokeStyle = withAlpha(borderColor, 0.55);
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(Math.max(plotL, x - colW * 0.2), ym);
        ctx.lineTo(Math.min(plotR, cx), ym);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (bodyLeft + bodyW >= plotL && bodyLeft <= plotR) {
      ctx.save();
      ctx.strokeStyle = withAlpha(borderColor, settings.predictionBorderOpacity);
      ctx.lineWidth = settings.predictionBorderWidth;
      ctx.setLineDash(smcLineDash(settings.predictionBorderStyle));
      ctx.beginPath();
      ctx.moveTo(cx + 0.5, yHigh);
      ctx.lineTo(cx + 0.5, yLow);
      ctx.stroke();
      ctx.fillStyle = withAlpha(fillColor, settings.predictionOpacity);
      ctx.fillRect(bodyLeft, top, bodyW, height);
      ctx.strokeRect(bodyLeft + 0.5, top + 0.5, Math.max(0, bodyW - 1), Math.max(0, height - 1));
      ctx.restore();
    }

    const dirLabel = pred.direction === "BULL" ? "BUY" : pred.direction === "BEAR" ? "SELL" : "FLAT";
    const badge = `EST ${dirLabel} ${pred.confidence}%`;
    ctx.font = monoFont(Math.max(9, fs), 700);
    const bw = ctx.measureText(badge).width + 10;
    const bh = Math.max(15, fs + 5);
    const bx = Math.max(plotL + 4, Math.min(plotR - bw - 4, cx - bw / 2));
    const by = Math.max(plotT + 4, Math.min(plotB - bh - 4, (pred.direction === "BEAR" ? yLow + 6 : yHigh - bh - 6)));
    ctx.fillStyle = withAlpha(p.bgPanel, 0.9);
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 4);
    ctx.fill();
    ctx.strokeStyle = withAlpha(borderColor, 0.9);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = borderColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(badge, bx + bw / 2, by + bh / 2);
  }
}
