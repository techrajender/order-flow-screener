import { candlesCsv, csvCell, exportFilename, footprintLevelsCsv, profileCsv, tapeCsv, toCsv } from "@/lib/export/csv";
import {
  filterHistory,
  filterHistoryByCloseDate,
  formatHistoryExportDate,
  historyCsv,
  historyDateBounds,
  historyDurationLabel,
  historyExcel,
  historyExportFilename,
  historyQuickRangeDates,
  historyRangeDayCount,
  historySymbols,
} from "@/lib/export/historyExport";
import type { ClosedChartOrder } from "@/lib/engine/chartOrders";
import { applyTradeToCandle, computeVolumeProfile, createEmptyCandle } from "@/lib/engine/orderFlowEngine";
import type { NormalizedTrade } from "@/lib/types/market";

const t = (id: number, price: number, quantity: number, side: "buy" | "sell", timestamp: number): NormalizedTrade => ({
  id: `t${id}`, venue: "bybit-futures", symbol: "BTCUSDT", timestamp, localTimestamp: timestamp,
  price, quantity, quoteVolume: price * quantity, side, marketType: "perpetual",
});

describe("CSV export", () => {
  it("escapes cells", () => {
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(csvCell(NaN)).toBe("");
    expect(csvCell(null)).toBe("");
    expect(toCsv(["x", "y"], [[1, true]])).toBe("x,y\n1,true\n");
  });

  it("writes candles, levels and the profile", () => {
    let candle = createEmptyCandle(0, "1m");
    candle = applyTradeToCandle(candle, t(1, 100, 2, "buy", 1000), 1, 3);
    candle = applyTradeToCandle(candle, t(2, 101, 1, "sell", 2000), 1, 3);
    const candles = candlesCsv([candle]).trim().split("\n");
    expect(candles[0]).toBe("open_time,open_time_ms,open,high,low,close,volume,buy_volume,sell_volume,delta,cumulative_delta,trades,vwap,complete");
    expect(candles[1].split(",").slice(0, 12)).toEqual(["1970-01-01T00:00:00.000Z", "0", "100", "101", "100", "101", "3", "2", "1", "1", "0", "2"]);

    const levels = footprintLevelsCsv([candle]).trim().split("\n");
    expect(levels).toHaveLength(3);
    expect(levels[1].split(",").slice(2, 6)).toEqual(["100", "0", "2", "2"]);

    const profile = computeVolumeProfile([candle], 0.7);
    const rows = profileCsv(profile).trim().split("\n");
    expect(rows[0]).toContain("in_value_area");
    expect(rows).toHaveLength(3);
  });

  it("writes the tape oldest first", () => {
    const rows = tapeCsv([t(2, 101, 1, "sell", 2000), t(1, 100, 2, "buy", 1000)]).trim().split("\n");
    expect(rows[1]).toContain(",t1");
    expect(rows[2]).toContain(",t2");
  });

  it("builds a UTC filename", () => {
    expect(exportFilename("BTC/USDT", "5m", "candles", "csv", Date.UTC(2026, 10, 9, 14, 5))).toBe("orderflow-BTCUSDT-5m-20261109-1405-candles.csv");
  });
});

const closed = (id: string, closedAt: number, pnl: number): ClosedChartOrder => ({
  id,
  symbol: "BTCUSDT",
  side: "sell",
  kind: "market",
  orderTypeLabel: "Market",
  entryPrice: 100,
  qty: 0.5,
  tpPrice: 90,
  slPrice: 110,
  leverage: 10,
  status: "closed",
  createdAt: closedAt - 60_000,
  filledAt: closedAt - 60_000,
  closePrice: 98,
  closeReason: "manual",
  closedAt,
  pnl,
});

describe("history export", () => {
  it("filters closed trades by local close date", () => {
    const day1 = new Date(2027, 0, 1, 10, 0, 0).getTime();
    const day2 = new Date(2027, 0, 2, 18, 0, 0).getTime();
    const rows = [closed("a", day1, 1), closed("b", day2, -2)];
    expect(historyDateBounds(rows)).toEqual({ from: "2027-01-01", to: "2027-01-02" });
    expect(filterHistoryByCloseDate(rows, "2027-01-02", "2027-01-02").map((row) => row.id)).toEqual(["b"]);
    expect(filterHistoryByCloseDate(rows, "2027-01-02", "2027-01-01")).toEqual([]);
  });

  it("writes history oldest first", () => {
    const later = new Date(2027, 0, 2, 12, 0, 0).getTime();
    const earlier = new Date(2027, 0, 1, 12, 0, 0).getTime();
    const csv = historyCsv([closed("b", later, -2), closed("a", earlier, 1)]).trim().split("\n");
    expect(csv[0]).toContain("close_reason");
    expect(csv[1]).toContain(",a,");
    expect(csv[2]).toContain(",b,");
    expect(historyExportFilename("2027-01-01", "2027-01-02")).toBe("orderflow-history-all-20270101-20270102.csv");
    expect(historyExportFilename("2027-01-01", "2027-01-02", "excel", "BTCUSDT")).toBe(
      "orderflow-history-BTCUSDT-20270101-20270102.xls"
    );
  });

  it("filters by script and builds quick date ranges", () => {
    const day = new Date(2027, 0, 2, 12, 0, 0).getTime();
    const rows = [closed("a", day, 1), { ...closed("b", day, -2), symbol: "ETHUSDT" }];
    expect(historySymbols(rows)).toEqual(["BTCUSDT", "ETHUSDT"]);
    expect(filterHistory(rows, { symbol: "ETHUSDT", from: "2027-01-02", to: "2027-01-02" }).map((row) => row.id)).toEqual([
      "b",
    ]);
    expect(historyQuickRangeDates("today", day)).toEqual({ from: "2027-01-02", to: "2027-01-02" });
    expect(historyQuickRangeDates("yesterday", day)).toEqual({ from: "2027-01-01", to: "2027-01-01" });
    expect(historyQuickRangeDates("last3", day)).toEqual({ from: "2026-12-31", to: "2027-01-02" });
    expect(historyQuickRangeDates("last5", day)).toEqual({ from: "2026-12-29", to: "2027-01-02" });
    expect(historyQuickRangeDates("lastWeek", day)).toEqual({ from: "2026-12-27", to: "2027-01-02" });
    expect(historyQuickRangeDates("lastMonth", day)).toEqual({ from: "2026-12-04", to: "2027-01-02" });
    expect(historyRangeDayCount("2027-01-02", "2027-01-02")).toBe(1);
    expect(historyRangeDayCount("2026-12-31", "2027-01-02")).toBe(3);
    expect(historyRangeDayCount("2027-01-02", "2027-01-01")).toBeNull();
    expect(historyDurationLabel("last3")).toBe("Last 3 days");
    expect(historyDurationLabel("custom")).toBe("Custom dates");
    expect(formatHistoryExportDate("2027-01-02")).toBe("01/02/2027");
  });

  it("writes an Excel workbook", () => {
    const xml = historyExcel([closed("a", new Date(2027, 0, 2, 12, 0, 0).getTime(), 1)]);
    expect(xml).toContain("Excel.Sheet");
    expect(xml).toContain("BTCUSDT");
    expect(xml).toContain(">a<");
  });
});
