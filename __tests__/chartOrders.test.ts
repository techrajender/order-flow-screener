import {
  computeOrderMargin,
  computeOrderPnl,
  computeOrderRiskReward,
  computePipValue,
  convertPriceToTargetInput,
  convertTargetInputToPrice,
  createDefaultDraft,
  flipDraftTargets,
  formatOrderPillPnl,
  getContractSize,
  getOrderPriceStep,
  getPipSize,
  orderUnits,
  priceToPips,
  resolvePendingOrderType,
} from "@/lib/engine/chartOrders";
import { hitTestOrderOverlay, type OrderHit } from "@/lib/render/chartOrderOverlay";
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

  it("starts clean without TP/SL lines and flips targets when set", () => {
    const buy = createDefaultDraft(1000, 0.5, "buy", 100);
    expect(buy.entryPrice).toBeLessThan(1000);
    expect(buy.tpslEnabled).toBe(false);
    expect(buy.tpPrice).toBeNull();
    expect(buy.slPrice).toBeNull();

    const withTargets = { ...buy, tpslEnabled: true, tpPrice: 1020, slPrice: 990 };
    const sell = flipDraftTargets(withTargets, 1000, 0.5, "sell");
    expect(sell.entryPrice).toBeGreaterThan(1000);
    expect(sell.tpPrice!).toBeLessThan(sell.entryPrice);
    expect(sell.slPrice!).toBeGreaterThan(sell.entryPrice);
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
});
