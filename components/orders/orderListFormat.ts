import { formatDuration } from "@/lib/format";

export function orderOpenTime(order: { filledAt?: number | null; createdAt: number }) {
  return order.filledAt && order.filledAt > 0 ? order.filledAt : order.createdAt;
}

export function formatRunningFor(ms: number) {
  const hours = Math.floor(ms / 3_600_000);
  return hours >= 24 ? `${Math.floor(hours / 24)}d ${hours % 24}h` : formatDuration(ms);
}

export function shortOrderType(kind: string, orderTypeLabel: string) {
  return kind === "market" ? "Market" : orderTypeLabel.replace(/^(Buy|Sell)\s+/i, "");
}
