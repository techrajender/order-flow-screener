/** Map a platform symbol onto the Wave X One `X:BTCUSD` form. */
export function toExchangeSymbol(symbol: string): string {
  const raw = symbol.trim();
  if (!raw) return raw;
  if (raw.includes(":")) return raw.toUpperCase();
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.endsWith("USDT")) return `X:${clean.slice(0, -4)}USD`;
  if (clean.endsWith("USD")) return `X:${clean}`;
  return `X:${clean}`;
}

export function normalizeExchangeBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return `${url.protocol}//${url.host}`;
  } catch {
    return "";
  }
}
