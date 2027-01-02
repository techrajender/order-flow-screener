import { unauthorizedIfAnonymous } from "@/lib/auth/dal";
import { linkExchangeOrder } from "@/lib/db/exchangeAccountsDb";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}

export async function POST(request: Request) {
  const denied = await unauthorizedIfAnonymous();
  if (denied) return denied;
  try {
    const body = await request.json();
    if (
      !isRecord(body) ||
      typeof body.localOrderId !== "string" ||
      typeof body.accountId !== "string" ||
      typeof body.remoteOrderId !== "string"
    ) {
      return Response.json({ error: "Invalid order link" }, { status: 400 });
    }
    await linkExchangeOrder(body.localOrderId, body.accountId, body.remoteOrderId);
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not link the exchange order";
    return Response.json({ error: message }, { status: 400 });
  }
}
