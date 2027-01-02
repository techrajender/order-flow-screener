// Shared chart watermark preferences: script, interval, timestamp, and rapoX branding.

import { TIMEFRAME_OPTIONS, type Timeframe } from "@/lib/types/market";

export interface ChartWatermarkSettings {
  enabled: boolean;
  /** Show the chart symbol. */
  script: boolean;
  /** Show the chart interval, such as 5m or 1H. */
  interval: boolean;
  /** Show the current timestamp. */
  timestamp: boolean;
  /** Draw the rapoX mark and wordmark. */
  logo: boolean;
  /** Watermark colour (#rrggbb), or null for the theme text colour. */
  color: string | null;
}

export const DEFAULT_CHART_WATERMARK: ChartWatermarkSettings = {
  enabled: true,
  script: true,
  interval: true,
  timestamp: true,
  logo: true,
  color: null,
};

const TIMEFRAME_LABEL = new Map(TIMEFRAME_OPTIONS.map((option) => [option.value, option.label]));

function sanitizeColor(value: unknown): string | null {
  if (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value)) return value;
  return null;
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/** Older saves used a single Script / Time / Both content mode. */
function migrateContent(raw: Partial<Record<string, unknown>>): Pick<ChartWatermarkSettings, "script" | "timestamp"> | null {
  if (raw.content === "script") return { script: true, timestamp: false };
  if (raw.content === "timestamp") return { script: false, timestamp: true };
  if (raw.content === "both") return { script: true, timestamp: true };
  return null;
}

export function sanitizeChartWatermark(saved: unknown): ChartWatermarkSettings {
  const raw = (saved ?? {}) as Partial<Record<string, unknown>>;
  const migrated = migrateContent(raw);
  return {
    enabled: flag(raw.enabled, DEFAULT_CHART_WATERMARK.enabled),
    script: flag(raw.script, migrated?.script ?? DEFAULT_CHART_WATERMARK.script),
    interval: flag(raw.interval, DEFAULT_CHART_WATERMARK.interval),
    timestamp: flag(raw.timestamp, migrated?.timestamp ?? DEFAULT_CHART_WATERMARK.timestamp),
    logo: flag(raw.logo, DEFAULT_CHART_WATERMARK.logo),
    color: raw.color === null ? null : sanitizeColor(raw.color) ?? DEFAULT_CHART_WATERMARK.color,
  };
}

export function sameChartWatermark(a: ChartWatermarkSettings, b: ChartWatermarkSettings): boolean {
  return (
    a.enabled === b.enabled &&
    a.script === b.script &&
    a.interval === b.interval &&
    a.timestamp === b.timestamp &&
    a.logo === b.logo &&
    a.color === b.color
  );
}

export function formatWatermarkInterval(timeframe: string): string {
  return TIMEFRAME_LABEL.get(timeframe as Timeframe) ?? timeframe.toUpperCase();
}

export function formatWatermarkHeadline(script: string, interval: string, showScript: boolean, showInterval: boolean): string {
  const parts: string[] = [];
  if (showScript && script) parts.push(script);
  if (showInterval && interval) parts.push(formatWatermarkInterval(interval));
  return parts.join("  ·  ");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatWatermarkTimestamp(timestamp: number): string {
  if (!(timestamp > 0)) return "";
  const date = new Date(timestamp);
  const day = date.getDate().toString().padStart(2, "0");
  const hh = date.getHours().toString().padStart(2, "0");
  const mm = date.getMinutes().toString().padStart(2, "0");
  const ss = date.getSeconds().toString().padStart(2, "0");
  return `${day} ${MONTHS[date.getMonth()]} ${date.getFullYear()}  ${hh}:${mm}:${ss}`;
}
