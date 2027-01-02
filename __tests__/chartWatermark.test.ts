/**
 * @jest-environment node
 */
import {
  DEFAULT_CHART_WATERMARK,
  formatWatermarkHeadline,
  formatWatermarkInterval,
  formatWatermarkTimestamp,
  sanitizeChartWatermark,
} from "@/lib/engine/chartWatermark";

describe("chart watermark settings", () => {
  it("keeps the factory watermark defaults", () => {
    expect(sanitizeChartWatermark(undefined)).toEqual(DEFAULT_CHART_WATERMARK);
  });

  it("restores the toggles and palette colour the user chose", () => {
    expect(
      sanitizeChartWatermark({
        enabled: false,
        script: true,
        interval: false,
        timestamp: false,
        logo: false,
        color: "#4f8cff",
      })
    ).toEqual({
      enabled: false,
      script: true,
      interval: false,
      timestamp: false,
      logo: false,
      color: "#4f8cff",
    });
  });

  it("migrates the older Script / Time / Both content mode", () => {
    expect(sanitizeChartWatermark({ content: "script" })).toMatchObject({
      script: true,
      timestamp: false,
      interval: true,
    });
    expect(sanitizeChartWatermark({ content: "timestamp" })).toMatchObject({
      script: false,
      timestamp: true,
    });
  });

  it("drops invalid colours", () => {
    expect(sanitizeChartWatermark({ color: "blue" })).toEqual(DEFAULT_CHART_WATERMARK);
  });

  it("formats interval labels and the script headline", () => {
    expect(formatWatermarkInterval("1h")).toBe("1H");
    expect(formatWatermarkHeadline("BTCUSDT", "5m", true, true)).toBe("BTCUSDT  ·  5m");
    expect(formatWatermarkHeadline("BTCUSDT", "5m", false, true)).toBe("5m");
  });

  it("formats a local timestamp for the chart watermark", () => {
    const stamp = formatWatermarkTimestamp(Date.UTC(2027, 0, 2, 5, 40, 9));
    expect(stamp).toMatch(/^\d{2} [A-Z][a-z]{2} 2027 {2}\d{2}:\d{2}:\d{2}$/);
  });
});
