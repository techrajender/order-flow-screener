import { toCsv } from "@/lib/export/csv";
import type { ClosedChartOrder } from "@/lib/engine/chartOrders";

const iso = (ms: number) => new Date(ms).toISOString();

export type HistoryExportFormat = "csv" | "excel";
export type HistoryQuickRangeId = "today" | "yesterday" | "last3" | "last5" | "lastWeek" | "lastMonth";

export const HISTORY_QUICK_RANGES: { id: HistoryQuickRangeId; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "last3", label: "Last 3 days" },
  { id: "last5", label: "Last 5 days" },
  { id: "lastWeek", label: "Last week" },
  { id: "lastMonth", label: "Last month" },
];

export const HISTORY_EXPORT_HEADERS = [
  "symbol",
  "side",
  "status",
  "qty",
  "entry_price",
  "close_price",
  "tp_price",
  "sl_price",
  "position_id",
  "open_time",
  "open_time_ms",
  "close_time",
  "close_time_ms",
  "duration_ms",
  "close_reason",
  "origin",
  "strategy",
  "points",
  "pnl",
] as const;

export function toDateInputValue(timestamp: number): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function localDayStart(ymd: string): number {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(year, month - 1, day, 0, 0, 0, 0).getTime();
}

export function localDayEnd(ymd: string): number {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(year, month - 1, day, 23, 59, 59, 999).getTime();
}

function shiftLocalDays(now: number, days: number): number {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return date.getTime();
}

export function historyRangeDayCount(from: string, to: string): number | null {
  if (!from || !to || from > to) return null;
  return Math.round((localDayStart(to) - localDayStart(from)) / 86_400_000) + 1;
}

export function formatHistoryExportDate(ymd: string): string {
  if (!ymd) return "—";
  const [year, month, day] = ymd.split("-");
  if (!year || !month || !day) return ymd;
  return `${month}/${day}/${year}`;
}

export function historyDurationLabel(preset: HistoryQuickRangeId | "custom"): string {
  if (preset === "custom") return "Custom dates";
  return HISTORY_QUICK_RANGES.find((range) => range.id === preset)?.label ?? "Custom dates";
}

export function historyQuickRangeDates(id: HistoryQuickRangeId, now = Date.now()): { from: string; to: string } {
  const today = toDateInputValue(now);
  if (id === "today") return { from: today, to: today };
  if (id === "yesterday") {
    const yesterday = toDateInputValue(shiftLocalDays(now, -1));
    return { from: yesterday, to: yesterday };
  }
  if (id === "last3") return { from: toDateInputValue(shiftLocalDays(now, -2)), to: today };
  if (id === "last5") return { from: toDateInputValue(shiftLocalDays(now, -4)), to: today };
  if (id === "lastWeek") return { from: toDateInputValue(shiftLocalDays(now, -6)), to: today };
  return { from: toDateInputValue(shiftLocalDays(now, -29)), to: today };
}

export function historyDateBounds(rows: ClosedChartOrder[]): { from: string; to: string } | null {
  if (rows.length === 0) return null;
  let min = rows[0].closedAt;
  let max = rows[0].closedAt;
  for (const row of rows) {
    if (row.closedAt < min) min = row.closedAt;
    if (row.closedAt > max) max = row.closedAt;
  }
  return { from: toDateInputValue(min), to: toDateInputValue(max) };
}

export function historySymbols(rows: ClosedChartOrder[]): string[] {
  return [...new Set(rows.map((row) => row.symbol))].sort((a, b) => a.localeCompare(b));
}

export function filterHistoryByCloseDate(rows: ClosedChartOrder[], from: string, to: string): ClosedChartOrder[] {
  if (!from || !to) return [];
  const start = localDayStart(from);
  const end = localDayEnd(to);
  if (!(start <= end)) return [];
  return rows.filter((row) => row.closedAt >= start && row.closedAt <= end);
}

export function filterHistory(
  rows: ClosedChartOrder[],
  options: { symbol: string; from: string; to: string }
): ClosedChartOrder[] {
  const dated = filterHistoryByCloseDate(rows, options.from, options.to);
  if (!options.symbol || options.symbol === "all") return dated;
  return dated.filter((row) => row.symbol === options.symbol);
}

function openTime(order: ClosedChartOrder): number {
  return order.filledAt && order.filledAt > 0 ? order.filledAt : order.createdAt;
}

function tradePoints(order: ClosedChartOrder): number {
  if (!(order.entryPrice > 0) || !(order.closePrice > 0)) return 0;
  return order.side === "buy" ? order.closePrice - order.entryPrice : order.entryPrice - order.closePrice;
}

export function historyTable(rows: ClosedChartOrder[]): { header: string[]; rows: (string | number | null)[][] } {
  const sorted = [...rows].sort((a, b) => a.closedAt - b.closedAt);
  return {
    header: [...HISTORY_EXPORT_HEADERS],
    rows: sorted.map((order) => {
      const opened = openTime(order);
      return [
        order.symbol,
        order.side,
        order.status,
        order.qty,
        order.entryPrice,
        order.closePrice,
        order.tpPrice,
        order.slPrice,
        order.id,
        iso(opened),
        opened,
        iso(order.closedAt),
        order.closedAt,
        Math.max(0, order.closedAt - opened),
        order.closeReason,
        order.algo ? "algo" : "manual",
        order.strategyLabel ?? "",
        tradePoints(order),
        order.pnl,
      ];
    }),
  };
}

export function historyCsv(rows: ClosedChartOrder[]): string {
  const table = historyTable(rows);
  return toCsv(table.header, table.rows);
}

function excelCell(value: string | number | null): string {
  if (value === null || value === undefined) {
    return `<Cell><Data ss:Type="String"></Data></Cell>`;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return `<Cell><Data ss:Type="Number">${value}</Data></Cell>`;
  }
  const text = String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
  return `<Cell><Data ss:Type="String">${text}</Data></Cell>`;
}

export function historyExcel(rows: ClosedChartOrder[]): string {
  const table = historyTable(rows);
  const xmlRows = [table.header, ...table.rows]
    .map((row) => `<Row>${row.map((cell) => excelCell(cell)).join("")}</Row>`)
    .join("");
  return (
    `<?xml version="1.0"?>\n` +
    `<?mso-application progid="Excel.Sheet"?>\n` +
    `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">` +
    `<Worksheet ss:Name="History"><Table>${xmlRows}</Table></Worksheet></Workbook>`
  );
}

export function historyExportFilename(
  from: string,
  to: string,
  format: HistoryExportFormat = "csv",
  symbol = "all"
): string {
  const scope = symbol && symbol !== "all" ? symbol.replace(/[^A-Za-z0-9-]/g, "") : "all";
  const ext = format === "excel" ? "xls" : "csv";
  return `rapox-history-${scope}-${from.replace(/-/g, "")}-${to.replace(/-/g, "")}.${ext}`;
}
