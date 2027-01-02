import { requireApiUser } from "@/lib/auth/dal";
import { findUserStrategies } from "@/lib/db/usersDb";
import { linkExchangeOrder } from "@/lib/db/exchangeAccountsDb";
import { placeExchangeOrder, type PlaceExchangeOrderInput } from "@/lib/exchange/trade";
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
    if (!isRecord(body)) return Response.json({ error: "Invalid order" }, { status: 400 });
    if (typeof body.strategyId === "string" && !(await findUserStrategies(auth.user)).includes(body.strategyId)) {
      return Response.json({ error: "This strategy is not assigned to you" }, { status: 403 });
    }
    const input: PlaceExchangeOrderInput = {
      localOrderId: typeof body.localOrderId === "string" ? body.localOrderId : undefined,
      symbol: String(body.symbol ?? ""),
      side: body.side === "sell" ? "sell" : "buy",
      kind: body.kind === "pending" ? "pending" : "market",
      orderTypeLabel: String(body.orderTypeLabel ?? ""),
      qty: num(body.qty),
      entryPrice: num(body.entryPrice),
      tpPrice: body.tpPrice == null || body.tpPrice === "" ? null : num(body.tpPrice),
      slPrice: body.slPrice == null || body.slPrice === "" ? null : num(body.slPrice),
      bid: num(body.bid),
      ask: num(body.ask),
      lastPrice: num(body.lastPrice),
      pipSize: num(body.pipSize, 0.01),
    };
    const result = await placeExchangeOrder(auth.user.id, input);
    if (result.routed && input.localOrderId && result.remoteOrderId) {
      await linkExchangeOrder(auth.user.id, input.localOrderId, result.accountId, result.remoteOrderId);
    }
    return Response.json(result, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const status = error instanceof ExchangeRequestError ? error.status : 502;
    const message = error instanceof Error ? error.message : "Could not place the exchange order";
    return Response.json({ error: message }, { status });
  }
}
