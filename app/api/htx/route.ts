// HTX public REST calls the browser cannot make itself (HTX sends no CORS
// headers). Strictly allowlisted USDT-margined swap data; no credentials.
//
//   GET /api/htx?op=contract&contract=BTC-USDT  → contract size
//   GET /api/htx?op=oi&contract=BTC-USDT        → open interest
//   GET /api/htx?op=funding&contract=BTC-USDT   → funding rate and next funding time
//   GET /api/htx?op=trades&market=futures&contract=BTC-USDT → recent prints
//   GET /api/htx?op=trades&market=spot&symbol=btcusdt       → recent prints

import type { NextRequest } from "next/server";
import { unauthorizedIfAnonymous } from "@/lib/auth/dal";
import { cacheKeys } from "@/lib/cache/keys";
import { cachedRelay } from "@/lib/cache/relay";

const BASE = "https://api.hbdm.com/linear-swap-api/v1";
const OPS: Record<string, { path: string; ttl: number }> = {
  contract: { path: "swap_contract_info", ttl: 60 },
  oi: { path: "swap_open_interest", ttl: 5 },
  funding: { path: "swap_funding_rate", ttl: 5 },
};
const CONTRACT = /^[A-Z0-9]{1,20}-USDT$/;
const SPOT = /^[a-z0-9]{2,20}usdt$/;

export async function GET(request: NextRequest) {
  const denied = await unauthorizedIfAnonymous();
  if (denied) return denied;
  const { searchParams } = request.nextUrl;
  const op = searchParams.get("op") ?? "";
  if (op === "trades") {
    const market = searchParams.get("market");
    const contract = searchParams.get("contract") ?? "";
    const symbol = searchParams.get("symbol") ?? "";
    const url =
      market === "futures" && CONTRACT.test(contract)
        ? `https://api.hbdm.com/linear-swap-ex/market/history/trade?contract_code=${contract}&size=2000`
        : market === "spot" && SPOT.test(symbol)
          ? `https://api.huobi.pro/market/history/trade?symbol=${symbol}&size=2000`
          : "";
    if (!url) return Response.json({ error: "Unsupported request" }, { status: 400 });
    const id = market === "futures" ? contract : symbol;
    return cachedRelay(cacheKeys.market("htx", `trades-${market}`, id), 2, url);
  }
  const spec = OPS[op];
  const contract = searchParams.get("contract") ?? "";
  if (!spec || !CONTRACT.test(contract)) return Response.json({ error: "Unsupported request" }, { status: 400 });
  return cachedRelay(cacheKeys.market("htx", op, contract), spec.ttl, `${BASE}/${spec.path}?contract_code=${contract}`);
}
