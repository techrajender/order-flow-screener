import {
  computeOrderMargin,
  computeOrderPnl,
  computePaperAccount,
  computeOrderRiskReward,
  sumOpenPositionRisk,
  computePipValue,
  convertPriceToTargetInput,
  convertTargetInputToPrice,
  createDefaultDraft,
  defaultOrderQty,
  effectiveEntryPrice,
  flipDraftTargets,
  formatOrderPillPnl,
  formatOrderPriceInput,
  formatOrderSource,
  getContractSize,
  getOrderPriceStep,
  getPipSize,
  orderExitHit,
  parseBlotterPrice,
  orderQuantityError,
  orderTicketError,
  orderTriggerError,
  stopLossError,
  takeProfitError,
  orderUnits,
  pendingOrderTriggered,
  priceAlertTriggered,
  priceToPips,
  resolvePendingOrderType,
} from "@/lib/engine/chartOrders";
import { drawChartOrderOverlays, hitTestOrderOverlay, hitTestOrderZoneEdge, orderZoneMaxRight, resolveOrderZoneBox, type OrderHit, type OrderOverlayTarget } from "@/lib/render/chartOrderOverlay";
import { advanceOrderLevelDrag, orderDragEdgeScroll, orderTargetsWithDragPreview, priceAtChartY } from "@/lib/render/orderLevelDrag";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";

describe("chartOrders math", () => {
  it("resolves pip sizes across metals, forex, and crypto", () => {
    expect(getPipSize("XAUUSDT", "perpetual", 0.5)).toBe(0.01);
    expect(getOrderPriceStep("XAUUSDT", "perpetual", 0.5)).toBe(0.01);
    expect(getPipSize("XAGUSDT", "perpetual", 0.05)).toBe(0.01);
    expect(getPipSize("EURUSD", "forex", 0.00005)).toBe(0.0001);
    expect(getPipSize("USDJPY", "forex", 0.005)).toBe(0.01);
    expect(getPipSize("BTCUSDT", "perpetual", 10)).toBe(10);
    expect(priceToPips(3563.71, 3560.97, 0.01)).toBe(274);
    expect(computePipValue(20, 0.01)).toBeCloseTo(0.2, 4);
  });

  it("matches exact XAU 100-unit lot math (0.20 lots = 20 units)", () => {
    const cs = getContractSize("XAUUSDT", "perpetual");
    expect(cs).toBe(100);
    expect(orderUnits(0.2, cs)).toBe(20);
    expect(priceToPips(3569.61, 3553.68, 0.01)).toBe(1593);
    const rr = computeOrderRiskReward("buy", 3553.68, 3567.47, 3545.07, 0.2, cs);
    expect(rr.tpPnl).toBeCloseTo(275.8, 2);
    expect(rr.slPnl).toBeCloseTo(-172.2, 2);
    expect(computePipValue(0.2, 0.01, cs)).toBeCloseTo(0.2, 4);
    expect(computeOrderMargin(3553.68, 0.2, 100, cs)).toBeCloseTo(710.74, 2);
    expect(formatOrderPillPnl(275.8, 1379, "usd")).toBe("+275.80 USD");
    expect(formatOrderPillPnl(275.8, 1379, "pips")).toBe("+1379 pips");
    expect(formatOrderPillPnl(-172.2, -861, "pips")).toBe("−861 pips");
  });

  it("resolves Limit vs Stop pending order types", () => {
    expect(resolvePendingOrderType("buy", 3560, 3563)).toBe("Buy Limit");
    expect(resolvePendingOrderType("buy", 3570, 3563)).toBe("Buy Stop");
    expect(resolvePendingOrderType("sell", 3570, 3563)).toBe("Sell Limit");
    expect(resolvePendingOrderType("sell", 3560, 3563)).toBe("Sell Stop");
  });

  it("computes PnL, risk-reward, and margin accurately", () => {
    expect(computeOrderPnl("buy", 100, 115, 2)).toBe(30);
    expect(computeOrderPnl("sell", 100, 90, 2)).toBe(20);
    const rr = computeOrderRiskReward("buy", 100, 120, 90, 2);
    expect(rr.tpPnl).toBe(40);
    expect(rr.slPnl).toBe(-20);
    expect(rr.rr).toBe(2);
    expect(computeOrderMargin(3560, 0.2, 100)).toBeCloseTo(7.12, 2);
    const totals = sumOpenPositionRisk(
      [
        { symbol: "BTCUSDT", side: "buy", entryPrice: 100, tpPrice: 120, slPrice: 90, qty: 2 },
        { symbol: "BTCUSDT", side: "sell", entryPrice: 100, tpPrice: 90, slPrice: 110, qty: 1 },
        { symbol: "BTCUSDT", side: "buy", entryPrice: 100, tpPrice: null, slPrice: 95, qty: 1 },
      ],
      () => 1
    );
    expect(totals.tpPnl).toBe(50);
    expect(totals.slPnl).toBe(-35);
    expect(totals.rr).toBeCloseTo(50 / 35, 5);
  });

  it("converts TP/SL inputs across price, pips, usd, and percent modes", () => {
    expect(convertTargetInputToPrice("price", 3590.63, true, "buy", 3560.97, 0.2, 0.01)).toBeCloseTo(3590.63, 2);
    expect(convertTargetInputToPrice("pips", 274, true, "buy", 3560.97, 0.2, 0.01)).toBeCloseTo(3563.71, 2);
    expect(convertTargetInputToPrice("pips", 10, true, "buy", 100, 1, 0.5)).toBe(105);
    expect(convertTargetInputToPrice("usd", 20, false, "buy", 100, 2, 0.5)).toBe(90);
    expect(convertTargetInputToPrice("pct", 5, true, "sell", 100, 1, 0.1)).toBe(95);

    expect(convertPriceToTargetInput("pips", 3563.71, "buy", 3560.97, 0.2, 0.01)).toBe(274);
    expect(convertPriceToTargetInput("pips", 105, "buy", 100, 1, 0.5)).toBe(10);
    expect(convertPriceToTargetInput("usd", 90, "buy", 100, 2, 0.5)).toBe(20);
    expect(convertPriceToTargetInput("pct", 95, "sell", 100, 1, 0.1)).toBe(5);
  });

  it("fills a market order at the current last price", () => {
    expect(effectiveEntryPrice({ kind: "market", side: "buy", entryPrice: 0 }, 49378.0, 49378.2, 49378.1)).toBe(49378.1);
    expect(effectiveEntryPrice({ kind: "market", side: "sell", entryPrice: 0 }, 49378.0, 49378.2, 49378.1)).toBe(49378.1);
    expect(effectiveEntryPrice({ kind: "pending", side: "buy", entryPrice: 49280 }, 49378.0, 49378.2, 49378.1)).toBe(49280);
  });

  it("fills pending orders and detects TP or SL hits from live price", () => {
    expect(pendingOrderTriggered({ side: "buy", entryPrice: 49280, orderTypeLabel: "Buy Limit" }, 49300, 49301, 49300)).toBe(false);
    expect(pendingOrderTriggered({ side: "buy", entryPrice: 49280, orderTypeLabel: "Buy Limit" }, 49279, 49280, 49280)).toBe(true);
    expect(pendingOrderTriggered({ side: "sell", entryPrice: 49500, orderTypeLabel: "Sell Stop" }, 49490, 49491, 49490)).toBe(true);
    expect(orderExitHit({ side: "buy", tpPrice: 49500, slPrice: 49200 }, 49500, 49501, 49500)).toBe("tp");
    expect(orderExitHit({ side: "buy", tpPrice: 49500, slPrice: 49200 }, 49200, 49201, 49200)).toBe("sl");
    expect(orderExitHit({ side: "sell", tpPrice: 49200, slPrice: 49500 }, 49199, 49200, 49200)).toBe("tp");
    expect(orderExitHit({ side: "sell", tpPrice: 49200, slPrice: 49500 }, 49499, 49500, 49500)).toBe("sl");
    expect(orderExitHit({ side: "buy", tpPrice: 49500, slPrice: 49200 }, 49350, 49351, 49350)).toBeNull();
    expect(orderExitHit({ side: "buy", tpPrice: 49500, slPrice: 49200 }, 49210, 49211, 49199)).toBe("sl");
    expect(
      orderExitHit({ side: "buy", tpPrice: 49500, slPrice: 49200 }, 49350, 49351, 49350, { high: 49400, low: 49190, openTime: 1 }, 0)
    ).toBe("sl");
  });

  it("rejects a zero quantity, a zero trigger, and take profit or stop loss on the wrong side", () => {
    expect(orderQuantityError(0)).toBe("Quantity must be greater than 0");
    expect(orderQuantityError(0.01)).toBeNull();
    expect(orderTriggerError(0)).toBe("Trigger price must be greater than 0");
    expect(takeProfitError("buy", 50000, 49900)).toBe("Buy take profit must be above the entry price");
    expect(takeProfitError("sell", 50000, 50100)).toBe("Sell take profit must be below the entry price");
    expect(stopLossError("buy", 50000, 50100)).toBe("Buy stop loss must be below the entry price");
    expect(stopLossError("sell", 50000, 49900)).toBe("Sell stop loss must be above the entry price");
    expect(takeProfitError("buy", 50000, null)).toBeNull();
    expect(
      orderTicketError({
        side: "buy",
        kind: "pending",
        entryPrice: 49000,
        qty: 0.01,
        tpPrice: 50000,
        slPrice: 48000,
        tpslEnabled: true,
      })
    ).toBeNull();
  });

  it("pads a whole trigger, take profit, or stop loss with two decimals", () => {
    expect(formatOrderPriceInput(49600, 1)).toBe("49600.00");
    expect(formatOrderPriceInput(49600, 2)).toBe("49600.00");
    expect(formatOrderPriceInput(1.23456, 5)).toBe("1.23456");
  });

  it("keeps grouped blotter prices when saving take profit or stop loss", () => {
    expect(parseBlotterPrice("48,800.0")).toBe(48800);
    expect(parseBlotterPrice("$49,000")).toBe(49000);
    expect(parseBlotterPrice("  48850.5 ")).toBe(48850.5);
    expect(parseBlotterPrice("")).toBeNull();
    expect(parseBlotterPrice("abc")).toBeUndefined();
  });

  it("starts clean without TP/SL lines and flips targets when set", () => {
    const buy = createDefaultDraft(1000, 0.5, "buy", 100);
    expect(buy.entryPrice).toBeLessThan(1000);
    expect(buy.tpslEnabled).toBe(true);
    expect(buy.tpPrice).toBeNull();
    expect(buy.slPrice).toBeNull();
    expect(buy.qty).toBe(0.01);
    expect(defaultOrderQty(50000, 1)).toBe(0.01);
    expect(defaultOrderQty(3560, 100)).toBe(0.01);

    const withTargets = { ...buy, tpslEnabled: true, tpPrice: 1020, slPrice: 990 };
    const sell = flipDraftTargets(withTargets, 1000, 0.5, "sell");
    expect(sell.entryPrice).toBeGreaterThan(1000);
    expect(sell.tpPrice!).toBeLessThan(sell.entryPrice);
    expect(sell.slPrice!).toBeGreaterThan(sell.entryPrice);
  });
});

describe("orderTargetsWithDragPreview", () => {
  const target: OrderOverlayTarget = {
    orderId: "ord-1",
    isDraft: false,
    side: "buy",
    label: "Market Buy",
    qty: 0.01,
    entryPrice: 50000,
    tpPrice: 51000,
    slPrice: 49000,
    focused: true,
  };

  it("moves the drawn stop only after the drag has started, and leaves the other legs", () => {
    const idle = orderTargetsWithDragPreview([target], {
      orderId: "ord-1",
      isDraft: false,
      kind: "sl",
      startY: 100,
      price: 48500,
      moved: false,
    });
    expect(idle[0].slPrice).toBe(49000);

    const dragging = orderTargetsWithDragPreview([target], {
      orderId: "ord-1",
      isDraft: false,
      kind: "sl",
      startY: 100,
      price: 48500,
      moved: true,
    });
    expect(dragging[0]).toMatchObject({ entryPrice: 50000, tpPrice: 51000, slPrice: 48500 });

    const entryDrag = orderTargetsWithDragPreview([target], {
      orderId: "ord-1",
      isDraft: false,
      kind: "entry",
      startY: 100,
      price: 49900,
      moved: true,
    });
    expect(entryDrag[0]).toMatchObject({ entryPrice: 49900, tpPrice: 51000, slPrice: 49000 });
  });
});

describe("hitTestOrderOverlay", () => {
  const hits: OrderHit[] = [
    { orderId: "draft", isDraft: true, kind: "entry", action: "close", x: 180, y: 90, w: 20, h: 22, lineY: 101 },
    { orderId: "draft", isDraft: true, kind: "entry", action: "drag", x: 80, y: 90, w: 100, h: 22, lineY: 101 },
  ];

  it("prioritizes close buttons, then pill body, then line proximity", () => {
    expect(hitTestOrderOverlay(hits, 190, 100, 0, 500)?.action).toBe("close");
    expect(hitTestOrderOverlay(hits, 120, 100, 0, 500)?.action).toBe("drag");
    expect(hitTestOrderOverlay(hits, 350, 103, 0, 500)?.action).toBe("drag");
    expect(hitTestOrderOverlay(hits, 350, 140, 0, 500)).toBeNull();
  });
});

describe("drawChartOrderOverlays", () => {
  const palette = {
    bgPanel: "#111",
    buy: "#0f0",
    sell: "#f00",
    warn: "#f5a524",
  } as Parameters<typeof drawChartOrderOverlays>[1]["p"];

  function mockCtx(
    texts?: { text: string; color: string }[],
    lines?: { x1: number; y1: number; x2: number; y2: number }[],
    rects?: { x: number; y: number; w: number; h: number }[]
  ) {
    let pathStart: { x: number; y: number } | null = null;
    const ctx = {
      save() {},
      restore() {},
      beginPath() {
        pathStart = null;
      },
      fill() {},
      stroke() {},
      clip() {},
      closePath() {},
      fillRect() {},
      fillText(text: string) {
        texts?.push({ text, color: String(ctx.fillStyle) });
      },
      moveTo(x: number, y: number) {
        pathStart = { x, y };
      },
      lineTo(x: number, y: number) {
        if (pathStart) lines?.push({ x1: pathStart.x, y1: pathStart.y, x2: x, y2: y });
        pathStart = { x, y };
      },
      roundRect(x: number, y: number, w: number, h: number) {
        rects?.push({ x, y, w, h });
      },
      measureText(text: string) {
        return { width: text.length * 6 };
      },
      setLineDash() {},
      font: "",
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      globalAlpha: 1,
      textAlign: "left",
      textBaseline: "alphabetic",
    };
    return ctx as unknown as CanvasRenderingContext2D;
  }

  it("keeps TP and SL on the canvas for every placed order", () => {
    const targets: OrderOverlayTarget[] = [
      {
        orderId: "a",
        isDraft: false,
        side: "buy",
        label: "Buy Limit",
        qty: 0.1,
        entryPrice: 100,
        tpPrice: 110,
        slPrice: 95,
        focused: false,
      },
      {
        orderId: "b",
        isDraft: false,
        side: "buy",
        label: "Buy Limit",
        qty: 0.1,
        entryPrice: 102,
        tpPrice: 112,
        slPrice: 97,
        focused: true,
      },
    ];
    const { hits, axisTags } = drawChartOrderOverlays(mockCtx(), {
      targets,
      plotL: 0,
      plotR: 400,
      plotT: 0,
      plotB: 300,
      rowH: 10,
      priceY: (price) => 200 - price,
      boxStartX: 40,
      boxEndX: 300,
      showZoneFill: true,
      p: palette,
    });
    const kinds = (orderId: string) => hits.filter((hit) => hit.orderId === orderId).map((hit) => hit.kind);
    expect(kinds("a")).toEqual(expect.arrayContaining(["entry", "tp", "sl"]));
    expect(kinds("b")).toEqual(expect.arrayContaining(["entry", "tp", "sl"]));
    expect(axisTags.map(([price]) => price)).toEqual(expect.arrayContaining([100, 110, 95, 102, 112, 97]));
  });

  it("keeps draft TP and SL chips hidden until the ticket switch is on", () => {
    const draft = (tpslEnabled: boolean): OrderOverlayTarget => ({
      orderId: "draft",
      isDraft: true,
      side: "buy",
      label: "Market Buy",
      qty: 0.1,
      entryPrice: 100,
      tpPrice: null,
      slPrice: null,
      focused: true,
      tpslEnabled,
    });
    const draw = (tpslEnabled: boolean) =>
      drawChartOrderOverlays(mockCtx(), {
        targets: [draft(tpslEnabled)],
        plotL: 0,
        plotR: 400,
        plotT: 0,
        plotB: 300,
        rowH: 10,
        priceY: (price) => 200 - price,
        boxStartX: 40,
        boxEndX: 300,
        showZoneFill: true,
        p: palette,
      });
    expect(draw(false).hits.map((hit) => hit.kind)).toEqual(["entry", "entry"]);
    expect(draw(true).hits.map((hit) => hit.kind)).toEqual(expect.arrayContaining(["entry", "tp", "sl"]));
  });

  it("keeps unselected draft TP and SL on the canvas", () => {
    const { hits, axisTags } = drawChartOrderOverlays(mockCtx(), {
      targets: [
        {
          orderId: "draft",
          isDraft: true,
          side: "buy",
          label: "Buy Limit",
          qty: 0.1,
          entryPrice: 100,
          tpPrice: 110,
          slPrice: 95,
          focused: false,
          tpslEnabled: true,
        },
      ],
      plotL: 0,
      plotR: 400,
      plotT: 0,
      plotB: 300,
      rowH: 10,
      priceY: (price) => 200 - price,
      boxStartX: 40,
      boxEndX: 300,
      showZoneFill: true,
      p: palette,
    });
    expect(hits.map((hit) => hit.kind)).toEqual(expect.arrayContaining(["entry", "tp", "sl"]));
    expect(axisTags.map(([price]) => price)).toEqual(expect.arrayContaining([100, 110, 95]));
  });

  it("colors placed-order P&L green for profit and red for loss", () => {
    const draw = (livePrice: number) => {
      const texts: { text: string; color: string }[] = [];
      drawChartOrderOverlays(mockCtx(texts), {
        targets: [
          {
            orderId: "live",
            isDraft: false,
            side: "buy",
            label: "Market Buy",
            qty: 0.1,
            entryPrice: 100,
            tpPrice: null,
            slPrice: null,
            livePrice,
            focused: true,
          },
        ],
        plotL: 0,
        plotR: 400,
        plotT: 0,
        plotB: 300,
        rowH: 10,
        priceY: (price) => 200 - price,
        boxStartX: 40,
        boxEndX: 300,
        showZoneFill: false,
        p: palette,
      });
      return texts;
    };
    expect(draw(110).find((item) => item.text === "+1.00")).toEqual({ text: "+1.00", color: "#0f0" });
    expect(draw(90).find((item) => item.text === "-1.00")).toEqual({ text: "-1.00", color: "#f00" });
    expect(draw(110).find((item) => item.text === "0.1")).toEqual({ text: "0.1", color: "#ffffff" });
  });

  it("draws a right-side TP/SL connector when the order is selected or dragged", () => {
    const target: OrderOverlayTarget = {
      orderId: "live",
      isDraft: false,
      side: "buy",
      label: "Buy Limit",
      qty: 0.1,
      entryPrice: 100,
      tpPrice: 110,
      slPrice: 95,
      focused: true,
    };
    const draw = (selectedOrderId: string | null, draggingOrderId: string | null = null) => {
      const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];
      const rects: { x: number; y: number; w: number; h: number }[] = [];
      drawChartOrderOverlays(mockCtx(undefined, lines, rects), {
        targets: [target],
        plotL: 0,
        plotR: 400,
        plotT: 0,
        plotB: 300,
        rowH: 10,
        priceY: (price) => 200 - price,
        boxStartX: 40,
        boxEndX: 300,
        showZoneFill: true,
        selectedOrderId,
        draggingOrderId,
        p: palette,
      });
      return { lines, rects };
    };
    const connectorX = 400 - 22 + 0.5;
    const connectors = (lines: { x1: number; y1: number; x2: number; y2: number }[]) =>
      lines.filter((line) => line.x1 === line.x2 && line.y1 !== line.y2 && Math.abs(line.x1 - connectorX) < 0.1);
    const diamonds = (lines: { x1: number; y1: number; x2: number; y2: number }[]) =>
      lines.filter((line) => Math.abs(line.x1 - connectorX) < 6 && Math.abs(line.x2 - connectorX) < 6 && line.y1 !== line.y2);

    expect(connectors(draw(null).lines)).toHaveLength(0);
    expect(connectors(draw("other").lines)).toHaveLength(0);
    expect(connectors(draw("live").lines).length).toBeGreaterThanOrEqual(1);
    expect(connectors(draw(null, "live").lines).length).toBeGreaterThanOrEqual(1);
    expect(diamonds(draw("live").lines).length).toBeGreaterThanOrEqual(6);

    const selected = draw("live");
    const pillRight = Math.max(...selected.rects.map((rect) => rect.x + rect.w));
    expect(pillRight).toBeLessThanOrEqual(400 - 58);
    expect(connectors(selected.lines).every((line) => line.x1 > pillRight + 12)).toBe(true);
  });

  it("keeps the default TP/SL background short of the price scale and lets a saved box resize it", () => {
    const defaults = resolveOrderZoneBox({ plotL: 0, plotR: 400, boxStartX: 40, boxEndX: 300 });
    expect(defaults).toEqual({ left: 40, right: 300 });
    expect(defaults.right).toBeLessThan(400 - 58);

    const stretched = resolveOrderZoneBox({
      plotL: 0,
      plotR: 400,
      boxStartX: 40,
      boxEndX: 300,
      saved: { leftRatio: 0.1, rightRatio: 0.99 },
    });
    expect(stretched.right).toBe(orderZoneMaxRight(400));
    expect(stretched.left).toBe(40);

    expect(hitTestOrderZoneEdge({ left: 40, right: 300, top: 80, bottom: 180 }, 300, 120)).toBe("right");
    expect(hitTestOrderZoneEdge({ left: 40, right: 300, top: 80, bottom: 180 }, 40, 120)).toBe("left");
    expect(hitTestOrderZoneEdge({ left: 40, right: 300, top: 80, bottom: 180 }, 180, 120)).toBeNull();
  });
});

describe("chartOrderStore", () => {
  it("keeps the order panel open when cancelling the draft on chart", () => {
    const store = useChartOrderStore.getState();
    store.setPanelOpen(true);
    store.ensureDraft("XAUUSDT", 3560, 0.01);
    store.clearOrderLeg("XAUUSDT", "draft", true, "entry");
    const afterCancel = useChartOrderStore.getState();
    expect(afterCancel.panelOpen).toBe(true);
    expect(afterCancel.hiddenDrafts["XAUUSDT"]).toBe(true);

    // Editing or switching side restores the on-chart preview.
    afterCancel.setDraftSide("XAUUSDT", "sell", 3560, 0.01);
    expect(useChartOrderStore.getState().hiddenDrafts["XAUUSDT"]).toBe(false);

    afterCancel.setShowZoneFill(false);
    expect(useChartOrderStore.getState().showZoneFill).toBe(false);
  });

  it("keeps each placed pending or market order with its own TP and SL", () => {
    const store = useChartOrderStore.getState();
    store.clearSymbolOrders("BTCUSDT");
    store.setPanelOpen(true);
    store.ensureDraft("BTCUSDT", 50000, 0.1);
    store.updateDraft("BTCUSDT", { kind: "pending", entryPrice: 49320, tpslEnabled: true, tpPrice: 49715, slPrice: 49170, qty: 0.1 }, 50000, 0.1);
    const first = store.placeDraft("BTCUSDT", 49999, 50000, 50000, 0.1);
    store.updateDraft("BTCUSDT", { kind: "pending", entryPrice: 49200, tpslEnabled: true, tpPrice: 49600, slPrice: 49050, qty: 0.2 }, 50000, 0.1);
    const second = store.placeDraft("BTCUSDT", 49999, 50000, 50000, 0.1);
    store.updateDraft("BTCUSDT", { kind: "market", tpslEnabled: true, tpPrice: 50500, slPrice: 49500, qty: 0.1 }, 50000, 0.1);
    const third = store.placeDraft("BTCUSDT", 49999, 50000, 50000, 0.1);

    const orders = useChartOrderStore.getState().orders.filter((order) => order.symbol === "BTCUSDT");
    expect(orders).toHaveLength(3);
    expect(first?.algo).toBe(false);
    expect(formatOrderSource(first!)).toBe("Manual");
    expect(first?.tpPrice).toBe(49715);
    expect(first?.slPrice).toBe(49170);
    expect(second?.tpPrice).toBe(49600);
    expect(second?.slPrice).toBe(49050);
    expect(third?.kind).toBe("market");
    expect(third?.entryPrice).toBe(50000);
    expect(third?.tpPrice).toBe(50500);
    expect(third?.slPrice).toBe(49500);
    expect(useChartOrderStore.getState().selectedOrderId).toBe(third?.id);
    expect(useChartOrderStore.getState().hiddenDrafts["BTCUSDT"]).toBe(true);
    expect(useChartOrderStore.getState().orders.find((order) => order.id === first?.id)?.entryPrice).toBe(49320);
    expect(useChartOrderStore.getState().orders.find((order) => order.id === first?.id)?.tpPrice).toBe(49715);
    expect(useChartOrderStore.getState().orders.find((order) => order.id === first?.id)?.slPrice).toBe(49170);
    const nextDraft = useChartOrderStore.getState().drafts["BTCUSDT"];
    expect(nextDraft?.tpslEnabled).toBe(true);
    expect(nextDraft?.tpPrice).toBeNull();
    expect(nextDraft?.slPrice).toBeNull();
  });

  it("marks a strategy ticket as algo and keeps the strategy name", () => {
    const store = useChartOrderStore.getState();
    store.clearSymbolOrders("BTCUSDT");
    store.ensureDraft("BTCUSDT", 50000, 0.1);
    const draftQty = useChartOrderStore.getState().drafts["BTCUSDT"]?.qty;
    const placed = store.placeStrategyOrder(
      { symbol: "BTCUSDT", side: "buy", qty: 0.02, tpPrice: 50600, slPrice: 49400, strategyId: "sweepReversal", strategyLabel: "Sweep reversal" },
      49999,
      50000,
      50000,
      0.1
    );
    expect(placed?.algo).toBe(true);
    expect(placed?.strategyId).toBe("sweepReversal");
    expect(placed?.strategyLabel).toBe("Sweep reversal");
    expect(formatOrderSource(placed!)).toBe("Algo · Sweep reversal");
    expect(useChartOrderStore.getState().drafts["BTCUSDT"]?.qty).toBe(draftQty);
  });

  it("places a market buy at the current price", () => {
    const store = useChartOrderStore.getState();
    store.clearSymbolOrders("BTCUSDT");
    store.setPanelOpen(true);
    store.ensureDraft("BTCUSDT", 49378.1, 5);
    store.updateDraft("BTCUSDT", { kind: "market", side: "buy", qty: 0.1 }, 49378.1, 5);
    const placed = store.placeDraft("BTCUSDT", 49378.0, 49378.2, 49378.1, 5);
    expect(placed?.kind).toBe("market");
    expect(placed?.side).toBe("buy");
    expect(placed?.entryPrice).toBe(49378.1);
  });

  it("resets the open draft when the order panel is closed and opened", () => {
    const store = useChartOrderStore.getState();
    store.clearSymbolOrders("BTCUSDT");
    store.setPanelOpen(true);
    store.ensureDraft("BTCUSDT", 50000, 0.1);
    store.updateDraft("BTCUSDT", { kind: "market", qty: 0.25, tpslEnabled: true, tpPrice: 50500, slPrice: 49500 }, 50000, 0.1);
    const placed = store.placeDraft("BTCUSDT", 49999, 50000, 50000, 0.1);
    store.updateDraft("BTCUSDT", { kind: "market", qty: 0.4, tpslEnabled: true, tpPrice: 50600, slPrice: 49400 }, 50000, 0.1);

    store.setPanelOpen(false);
    store.setPanelOpen(true);
    expect(useChartOrderStore.getState().drafts["BTCUSDT"]).toBeUndefined();
    expect(useChartOrderStore.getState().orders.find((order) => order.id === placed?.id)?.tpPrice).toBe(50500);

    const fresh = useChartOrderStore.getState().ensureDraft("BTCUSDT", 50000, 0.1);
    expect(fresh.tpslEnabled).toBe(true);
    expect(fresh.tpPrice).toBeNull();
    expect(fresh.slPrice).toBeNull();
    expect(fresh.kind).toBe("pending");
    expect(fresh.qty).toBe(0.01);
    expect(useChartOrderStore.getState().hiddenDrafts["BTCUSDT"]).not.toBe(false);
  });

  it("keeps the draft off the chart until the ticket is used", () => {
    const store = useChartOrderStore.getState();
    store.setPanelOpen(true);
    store.ensureDraft("BTCUSDT", 50000, 0.1);
    expect(useChartOrderStore.getState().hiddenDrafts["BTCUSDT"]).not.toBe(false);

    store.updateDraft("BTCUSDT", { kind: "market" }, 50000, 0.1);
    expect(useChartOrderStore.getState().hiddenDrafts["BTCUSDT"]).toBe(false);
  });

  it("closes an active trade when price reaches TP or SL", () => {
    const store = useChartOrderStore.getState();
    store.clearSymbolOrders("BTCUSDT");
    store.setPanelOpen(true);
    store.ensureDraft("BTCUSDT", 50000, 0.1);
    store.updateDraft("BTCUSDT", { kind: "market", side: "buy", qty: 0.1, tpslEnabled: true, tpPrice: 50100, slPrice: 49900 }, 50000, 0.1);
    const placed = store.placeDraft("BTCUSDT", 49999, 50000, 50000, 0.1);
    expect(placed?.status).toBe("open");

    store.syncMarketOrders("BTCUSDT", 50040, 50041, 50040);
    expect(useChartOrderStore.getState().orders.find((order) => order.id === placed?.id)?.status).toBe("open");

    store.syncMarketOrders("BTCUSDT", 50100, 50101, 50100);
    expect(useChartOrderStore.getState().orders.find((order) => order.id === placed?.id)).toBeUndefined();
    expect(useChartOrderStore.getState().history.find((order) => order.id === placed?.id)?.closeReason).toBe("tp");
  });

  it("fills a pending order, then closes it when SL is hit", () => {
    const store = useChartOrderStore.getState();
    store.clearSymbolOrders("BTCUSDT");
    store.setPanelOpen(true);
    store.ensureDraft("BTCUSDT", 50000, 0.1);
    store.updateDraft(
      "BTCUSDT",
      { kind: "pending", side: "buy", entryPrice: 49900, qty: 0.1, tpslEnabled: true, tpPrice: 50100, slPrice: 49800 },
      50000,
      0.1
    );
    const placed = store.placeDraft("BTCUSDT", 49999, 50000, 50000, 0.1);
    expect(placed?.status).toBe("pending");

    store.syncMarketOrders("BTCUSDT", 49900, 49901, 49900);
    expect(useChartOrderStore.getState().orders.find((order) => order.id === placed?.id)?.status).toBe("filled");

    store.syncMarketOrders("BTCUSDT", 49800, 49801, 49800);
    expect(useChartOrderStore.getState().orders.find((order) => order.id === placed?.id)).toBeUndefined();
    expect(useChartOrderStore.getState().history.find((order) => order.id === placed?.id)?.closeReason).toBe("sl");
  });

  it("closes a buy when last price trades through SL even if bid is still above it", () => {
    const store = useChartOrderStore.getState();
    store.clearSymbolOrders("BTCUSDT");
    store.setPanelOpen(true);
    store.ensureDraft("BTCUSDT", 50000, 0.1);
    store.updateDraft("BTCUSDT", { kind: "market", side: "buy", qty: 0.1, tpslEnabled: true, tpPrice: 51000, slPrice: 49900 }, 50000, 0.1);
    const placed = store.placeDraft("BTCUSDT", 49999, 50000, 50000, 0.1);
    store.syncMarketOrders("BTCUSDT", 49910, 49911, 49890);
    expect(useChartOrderStore.getState().orders.find((order) => order.id === placed?.id)).toBeUndefined();
    expect(useChartOrderStore.getState().history.find((order) => order.id === placed?.id)?.closeReason).toBe("sl");
  });

  it("records a manual close in history and updates the paper account", () => {
    const store = useChartOrderStore.getState();
    store.clearSymbolOrders("BTCUSDT");
    store.clearHistory();
    store.setPanelOpen(true);
    store.ensureDraft("BTCUSDT", 50000, 0.1);
    store.updateDraft("BTCUSDT", { kind: "market", side: "buy", qty: 0.5, tpslEnabled: true, tpPrice: 51000, slPrice: 49000 }, 50000, 0.1);
    const placed = store.placeDraft("BTCUSDT", 49999, 50000, 50000, 0.1);
    expect(placed?.status).toBe("open");

    store.closeOrder(placed!.id, 49980, "manual", 1);
    const closed = useChartOrderStore.getState().history.find((order) => order.id === placed?.id);
    expect(closed?.closePrice).toBe(49980);
    expect(closed?.pnl).toBeCloseTo(-10, 5);

    const account = computePaperAccount(closed?.pnl ?? 0, 0, 0);
    expect(account.balance).toBeCloseTo(9990, 5);
    expect(account.equity).toBeCloseTo(9990, 5);
    expect(priceAlertTriggered(50000, 50010, 49990)).toBe(true);
    expect(priceAlertTriggered(50000, 49980, 49990)).toBe(false);
  });

  it("edits a pending order inline and only TP/SL on an open trade", () => {
    const store = useChartOrderStore.getState();
    store.clearSymbolOrders("BTCUSDT");
    store.setPanelOpen(true);
    store.ensureDraft("BTCUSDT", 50000, 0.1);
    store.updateDraft(
      "BTCUSDT",
      { kind: "pending", side: "buy", entryPrice: 49200, qty: 0.1, tpslEnabled: true, tpPrice: 49600, slPrice: 49000 },
      50000,
      0.1
    );
    const pending = store.placeDraft("BTCUSDT", 49999, 50000, 50000, 0.1);
    store.updatePlacedOrder(pending!.id, { qty: 0.25, entryPrice: 49150, tpPrice: 49700, slPrice: null }, 50000, 0.1);
    const edited = useChartOrderStore.getState().orders.find((order) => order.id === pending?.id);
    expect(edited?.qty).toBe(0.25);
    expect(edited?.entryPrice).toBe(49150);
    expect(edited?.tpPrice).toBe(49700);
    expect(edited?.slPrice).toBeNull();
    expect(edited?.orderTypeLabel).toBe("Buy Limit");

    store.ensureDraft("BTCUSDT", 50000, 0.1);
    store.updateDraft("BTCUSDT", { kind: "market", side: "buy", qty: 0.1, tpslEnabled: true, tpPrice: 51000, slPrice: 49000 }, 50000, 0.1);
    const live = store.placeDraft("BTCUSDT", 49999, 50000, 50000, 0.1);
    store.updatePlacedOrder(live!.id, { qty: 2, entryPrice: 1, tpPrice: 52000, slPrice: 48000 }, 50000, 0.1);
    const filled = useChartOrderStore.getState().orders.find((order) => order.id === live?.id);
    expect(filled?.qty).toBe(0.1);
    expect(filled?.entryPrice).toBe(live?.entryPrice);
    expect(filled?.tpPrice).toBe(52000);
    expect(filled?.slPrice).toBe(48000);
  });
});

describe("order line drag after scroll", () => {
  it("reads the price under the pointer from the current scroll", () => {
    expect(priceAtChartY(120, 20, 40, 10, 50000, 1)).toBe(49986);
  });

  it("scrolls down near the bottom edge and up near the top edge", () => {
    expect(orderDragEdgeScroll(190, 20, 200, 10)).toBeGreaterThan(0);
    expect(orderDragEdgeScroll(30, 20, 200, 10)).toBeLessThan(0);
    expect(orderDragEdgeScroll(110, 20, 200, 10)).toBe(0);
  });

  it("keeps the drop price tied to the scrolled chart", () => {
    const view = { scrollY: 80, rowH: 10, followY: true };
    const drag = {
      orderId: "draft",
      isDraft: true,
      kind: "entry" as const,
      startY: 100,
      price: null,
      moved: false,
    };
    const layout = { plotT: 20, plotB: 220, maxPrice: 50000, tick: 1, rows: 80 };
    advanceOrderLevelDrag(drag, 140, layout, view, 3);
    expect(view.followY).toBe(false);
    expect(drag.moved).toBe(true);
    expect(drag.price).toBe(priceAtChartY(140, 20, view.scrollY, 10, 50000, 1));
  });
});
