import { cacheGetJson, cacheSetJson } from "@/lib/cache/cached";

interface CachedRelay {
  status: number;
  body: string;
}

/** Cache a successful public upstream JSON body. Errors are never stored. */
export async function cachedRelay(
  cacheKey: string,
  ttlSec: number,
  url: string,
  init?: RequestInit
): Promise<Response> {
  const hit = await cacheGetJson<CachedRelay>(cacheKey);
  if (hit) {
    return new Response(hit.body, {
      status: hit.status,
      headers: { "content-type": "application/json", "cache-control": "no-store", "x-rapox-cache": "hit" },
    });
  }

  try {
    const upstream = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(8_000) });
    const body = await upstream.text();
    if (upstream.ok) await cacheSetJson(cacheKey, { status: upstream.status, body }, ttlSec);
    return new Response(body, {
      status: upstream.status,
      headers: { "content-type": "application/json", "cache-control": "no-store", "x-rapox-cache": "miss" },
    });
  } catch {
    return Response.json({ error: "Upstream is unreachable" }, { status: 502 });
  }
}
