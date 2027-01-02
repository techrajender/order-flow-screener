import { requireApiUser } from "@/lib/auth/dal";
import { modifyExchangeOrder, type ModifyExchangeOrderInput } from "@/lib/exchange/trade";
import { ExchangeRequestError } from "@/lib/exchange/errors";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}

function num(value: unknown, fallback = 0): number {
  const next = typeof value === "number" ? value : Number(value);
  return Number.isFinite(next) ? next : fallback;
}

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  try {
    const body = await request.json();
    if (!isRecord(body) || typeof body.localOrderId !== "string") {
      return Response.json({ error: "Invalid modify request" }, { status: 400 });
    }
    const input: ModifyExchangeOrderInput = {
      localOrderId: body.localOrderId,
      accountId: typeof body.accountId === "string" ? body.accountId : null,
      remoteOrderId: typeof body.remoteOrderId === "string" ? body.remoteOrderId : null,
      side: body.side === "sell" ? "sell" : "buy",
      kind: body.kind === "pending" ? "pending" : "market",
      entryPrice: num(body.entryPrice),
      tpPrice: body.tpPrice == null || body.tpPrice === "" ? null : num(body.tpPrice),
      slPrice: body.slPrice == null || body.slPrice === "" ? null : num(body.slPrice),
      pipSize: num(body.pipSize, 0.01),
      slipEntry: body.slipEntry === true,
    };
    return Response.json(await modifyExchangeOrder(auth.user.id, input), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const status = error instanceof ExchangeRequestError ? error.status : 502;
    const message = error instanceof Error ? error.message : "Could not modify the exchange order";
    return Response.json({ error: message }, { status });
  }
}
