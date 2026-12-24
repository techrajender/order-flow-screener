import { anchorScrollToMaxPrice, clampPriceScroll, followPriceScroll } from "@/lib/engine/priceFollow";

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
});
