import { unauthorizedIfAnonymous } from "@/lib/auth/dal";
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
  const denied = await unauthorizedIfAnonymous();
  if (denied) return denied;
  try {
    return Response.json(
      { exchanges: await listExchanges(), catalog: EXCHANGE_CATALOG },
      { headers: { "cache-control": "no-store" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read exchanges";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = await unauthorizedIfAnonymous();
  if (denied) return denied;
  try {
    const input = parseInput(await request.json());
    if (!input) return Response.json({ error: "Invalid exchange" }, { status: 400 });
    const exchange = await createExchange(input);
    return Response.json({ exchange }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save the exchange";
    return Response.json({ error: message }, { status: 400 });
  }
}
