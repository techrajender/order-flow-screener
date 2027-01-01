import { anchorScrollToMaxPrice, clampPriceScroll, followPriceScroll, horizontalPanBounds, includePricesInBounds, normalizeWheelDelta, verticalPanPad } from "@/lib/engine/priceFollow";

const plotH = 280;
const rowH = 18;
const tick = 1;

describe("price follow", () => {
  it("centres a ladder that is shorter than the plot", () => {
    expect(clampPriceScroll(40, 180, plotH)).toBe((180 - plotH) / 2);
    expect(followPriceScroll({
      scrollY: 40,
      maxPrice: 110,
      tick,
      rowH,
      plotH,
      totalH: 180,
      lastPrice: 108,
      liveHigh: 110,
      liveLow: 100,
    })).toBe((180 - plotH) / 2);
  });

  it("does not leave empty space when last price sits at the high", () => {
    const totalH = 40 * rowH;
    const centredOnHigh = ((120 - 120) / tick) * rowH + rowH / 2 - plotH / 2;
    expect(centredOnHigh).toBeLessThan(0);
    expect(clampPriceScroll(centredOnHigh, totalH, plotH)).toBe(0);
    expect(followPriceScroll({
      scrollY: centredOnHigh,
      maxPrice: 120,
      tick,
      rowH,
      plotH,
      totalH,
      lastPrice: 120,
      liveHigh: 120,
      liveLow: 112,
    })).toBe(0);
  });

  it("holds the view still while the live candle stays inside the plot", () => {
    const totalH = 40 * rowH;
    const scrollY = 120;
    expect(followPriceScroll({
      scrollY,
      maxPrice: 140,
      tick,
      rowH,
      plotH,
      totalH,
      lastPrice: 128,
      liveHigh: 130,
      liveLow: 124,
    })).toBe(scrollY);
  });

  it("holds the view steady on a tall live candle while last price stays inside the margins", () => {
    const totalH = 100 * rowH;
    const scrollY = 300;
    expect(followPriceScroll({
      scrollY,
      maxPrice: 200,
      tick,
      rowH,
      plotH,
      totalH,
      lastPrice: 175,
      liveHigh: 198,
      liveLow: 150,
    })).toBe(scrollY);
  });

  it("shifts just enough when price runs into the top margin", () => {
    const totalH = 40 * rowH;
    const scrollY = 80;
    const next = followPriceScroll({
      scrollY,
      maxPrice: 140,
      tick,
      rowH,
      plotH,
      totalH,
      lastPrice: 139,
      liveHigh: 140,
      liveLow: 136,
    });
    expect(next).toBeLessThan(scrollY);
    expect(next).toBeGreaterThanOrEqual(0);
  });

  it("keeps the same prices on screen when history prints a higher high", () => {
    expect(anchorScrollToMaxPrice(90, 140, 145, tick, rowH)).toBe(90 + 5 * rowH);
    expect(anchorScrollToMaxPrice(90, Number.NaN, 145, tick, rowH)).toBe(90);
  });

  it("lets a manual pan move into empty levels above the high and below the low", () => {
    const totalH = 40 * rowH;
    expect(clampPriceScroll(-80, totalH, plotH, 140)).toBe(-80);
    expect(clampPriceScroll(totalH - plotH + 90, totalH, plotH, 140)).toBe(totalH - plotH + 90);
    expect(clampPriceScroll(-200, totalH, plotH, 140)).toBe(-140);
  });

  it("allows full vertical panning for both tall and short ladders while keeping a strip reachable", () => {
    const tallH = 40 * rowH;
    const tallPad = verticalPanPad(tallH, plotH, rowH);
    expect(clampPriceScroll(-1000, tallH, plotH, tallPad)).toBe(-(plotH - rowH));
    expect(clampPriceScroll(1000, tallH, plotH, tallPad)).toBe(tallH - rowH);

    const shortH = 100;
    const shortPad = verticalPanPad(shortH, plotH, rowH);
    expect(clampPriceScroll(-1000, shortH, plotH, shortPad)).toBe(-(plotH - rowH));
    expect(clampPriceScroll(1000, shortH, plotH, shortPad)).toBe(shortH - rowH);
  });

  it("allows horizontal panning left-to-right and right-to-left across the plot even with few candles", () => {
    const few = horizontalPanBounds(5, 112, 900, 28);
    expect(few.minScrollX).toBe(-760);
    expect(few.maxScrollX).toBe(476);
    expect(few.historyMaxScrollX).toBe(0);

    const zoomedOut = horizontalPanBounds(50, 10, 900, 28);
    expect(zoomedOut.minScrollX).toBe(-862);
    expect(zoomedOut.maxScrollX).toBe(518);
    expect(zoomedOut.historyMaxScrollX).toBe(0);

    const many = horizontalPanBounds(50, 112, 900, 28);
    expect(many.minScrollX).toBe(-760);
    expect(many.maxScrollX).toBe(5516);
    expect(many.historyMaxScrollX).toBe(4768);
  });

  it("extends the ladder so a placed order stays on its own price", () => {
    expect(includePricesInBounds(49400, 49100, [49715, 49170, null], 5)).toEqual({ maxPrice: 49715, minPrice: 49100 });
    expect(includePricesInBounds(49400, 49100, [49012], 5)).toEqual({ maxPrice: 49400, minPrice: 49010 });
  });

  it("normalizes wheel deltas across pixel, line, and page modes", () => {
    expect(normalizeWheelDelta(120, 0, 600)).toBe(120);
    expect(normalizeWheelDelta(-3, 1, 600)).toBe(-96);
    expect(normalizeWheelDelta(1, 2, 600)).toBe(600);
  });
});
