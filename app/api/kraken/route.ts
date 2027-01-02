// Kraken Futures public REST calls the browser cannot make itself.
// Strictly allowlisted trade history; no credentials are involved.
//
//   GET /api/kraken?op=history&symbol=PF_XBTUSD&lastTime=ISO

import type { NextRequest } from "next/server";
import { unauthorizedIfAnonymous } from "@/lib/auth/dal";

const SYMBOL = /^PF_[A-Z0-9]{2,20}$/;

export async function GET(request: NextRequest) {
  const denied = await unauthorizedIfAnonymous();
  if (denied) return denied;
  const { searchParams } = request.nextUrl;
  const symbol = searchParams.get("symbol") ?? "";
  if (searchParams.get("op") !== "history" || !SYMBOL.test(symbol)) {
    return Response.json({ error: "Unsupported request" }, { status: 400 });
  }
  const lastTime = searchParams.get("lastTime");
  const url = new URL("https://futures.kraken.com/derivatives/api/v3/history");
  url.searchParams.set("symbol", symbol);
  if (lastTime) url.searchParams.set("lastTime", lastTime);
  try {
    const upstream = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  } catch {
    return Response.json({ error: "Kraken is unreachable" }, { status: 502 });
  }
}
