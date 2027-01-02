// KuCoin public REST calls the browser cannot make itself (KuCoin sends no
// CORS headers). Strictly allowlisted: the public WebSocket token and USDT-M
// contract details. No credentials are involved.
//
//   POST /api/kucoin?op=bullet&market=spot|futures  → public WS connection token
//   GET  /api/kucoin?op=contract&symbol=XBTUSDTM      → contract size, OI, funding
//   GET  /api/kucoin?op=trades&market=spot|futures&symbol=… → recent prints

import type { NextRequest } from "next/server";
import { unauthorizedIfAnonymous } from "@/lib/auth/dal";
import { cacheKeys } from "@/lib/cache/keys";
import { cachedRelay } from "@/lib/cache/relay";

const BULLET: Record<string, string> = {
  spot: "https://api.kucoin.com/api/v1/bullet-public",
  futures: "https://api-futures.kucoin.com/api/v1/bullet-public",
};
const CONTRACT_SYMBOL = /^[A-Z0-9]{2,20}USDTM$/;
const SPOT_SYMBOL = /^[A-Z0-9]{2,20}-USDT$/;

export async function POST(request: NextRequest) {
  const denied = await unauthorizedIfAnonymous();
  if (denied) return denied;
  const { searchParams } = request.nextUrl;
  const url = searchParams.get("op") === "bullet" ? BULLET[searchParams.get("market") ?? ""] : undefined;
  if (!url) return Response.json({ error: "Unsupported request" }, { status: 400 });
  try {
    const upstream = await fetch(url, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(8_000) });
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  } catch {
    return Response.json({ error: "KuCoin is unreachable" }, { status: 502 });
  }
}

export async function GET(request: NextRequest) {
  const denied = await unauthorizedIfAnonymous();
  if (denied) return denied;
  const { searchParams } = request.nextUrl;
  const op = searchParams.get("op");
  const symbol = searchParams.get("symbol") ?? "";
  if (op === "contract" && CONTRACT_SYMBOL.test(symbol)) {
    return cachedRelay(cacheKeys.market("kucoin", "contract", symbol), 60, `https://api-futures.kucoin.com/api/v1/contracts/${symbol}`);
  }
  if (op === "trades") {
    const market = searchParams.get("market");
    if (market === "futures" && CONTRACT_SYMBOL.test(symbol)) {
      return cachedRelay(
        cacheKeys.market("kucoin", "trades-futures", symbol),
        2,
        `https://api-futures.kucoin.com/api/v1/trade/history?symbol=${symbol}`
      );
    }
    if (market === "spot" && SPOT_SYMBOL.test(symbol)) {
      return cachedRelay(
        cacheKeys.market("kucoin", "trades-spot", symbol),
        2,
        `https://api.kucoin.com/api/v1/market/histories?symbol=${symbol}`
      );
    }
  }
  return Response.json({ error: "Unsupported request" }, { status: 400 });
}
