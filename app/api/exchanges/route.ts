import { requireApiUser } from "@/lib/auth/dal";
import { cacheDel, cachedJson } from "@/lib/cache/cached";
import { cacheKeys } from "@/lib/cache/keys";
import { createExchange, listExchanges } from "@/lib/db/exchangesDb";
import { EXCHANGE_CATALOG } from "@/lib/exchange/providers";
import type { ExchangeConnectionInput } from "@/lib/exchange/types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}

function parseInput(body: unknown): ExchangeConnectionInput | null {
  if (!isRecord(body) || typeof body.provider !== "string") return null;
  return {
    provider: body.provider,
    name: typeof body.name === "string" ? body.name : undefined,
    baseUrl: typeof body.baseUrl === "string" ? body.baseUrl : undefined,
  };
}

export async function GET() {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  try {
    const payload = await cachedJson(cacheKeys.exchanges(auth.user.id), 15, async () => ({
      exchanges: await listExchanges(auth.user.id),
      catalog: EXCHANGE_CATALOG,
    }));
    return Response.json(payload, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read exchanges";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  try {
    const input = parseInput(await request.json());
    if (!input) return Response.json({ error: "Invalid exchange" }, { status: 400 });
    const exchange = await createExchange(auth.user.id, input);
    await cacheDel(cacheKeys.exchanges(auth.user.id), cacheKeys.accounts(auth.user.id));
    return Response.json({ exchange }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save the exchange";
    return Response.json({ error: message }, { status: 400 });
  }
}
