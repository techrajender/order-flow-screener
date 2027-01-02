import { requireApiUser } from "@/lib/auth/dal";
import { closeExchangeOrder } from "@/lib/exchange/trade";
import { ExchangeRequestError } from "@/lib/exchange/errors";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  try {
    const body = await request.json();
    if (!isRecord(body) || typeof body.localOrderId !== "string") {
      return Response.json({ error: "Invalid close request" }, { status: 400 });
    }
    return Response.json(
      await closeExchangeOrder(
        auth.user.id,
        body.localOrderId,
        body.pending === true,
        typeof body.accountId === "string" ? body.accountId : null,
        typeof body.remoteOrderId === "string" ? body.remoteOrderId : null
      ),
      {
        headers: { "cache-control": "no-store" },
      }
    );
  } catch (error) {
    const status = error instanceof ExchangeRequestError ? error.status : 502;
    const message = error instanceof Error ? error.message : "Could not close the exchange order";
    return Response.json({ error: message }, { status });
  }
}
