import { requireApiUser } from "@/lib/auth/dal";
import { cacheDel } from "@/lib/cache/cached";
import { cacheKeys } from "@/lib/cache/keys";
import {
  deleteExchangeAccount,
  getExchangeAccount,
  toPublicAccount,
  updateExchangeAccount,
} from "@/lib/db/exchangeAccountsDb";
import { connectExchangeAccount } from "@/lib/exchange/trade";
import type { ExchangeAccountInput } from "@/lib/exchange/types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}

function parseInput(body: unknown): ExchangeAccountInput | null {
  if (!isRecord(body)) return null;
  return {
    name: typeof body.name === "string" ? body.name : undefined,
    exchangeId: typeof body.exchangeId === "string" ? body.exchangeId : undefined,
    provider: typeof body.provider === "string" ? body.provider : undefined,
    baseUrl: typeof body.baseUrl === "string" ? body.baseUrl : "",
    token: typeof body.token === "string" ? body.token : undefined,
    fingerprint: typeof body.fingerprint === "string" ? body.fingerprint : body.fingerprint === null ? null : undefined,
    slippagePips: body.slippagePips === undefined ? undefined : Number(body.slippagePips),
    slippageUnit: body.slippageUnit === "points" || body.slippageUnit === "pips" ? body.slippageUnit : undefined,
    active: typeof body.active === "boolean" ? body.active : undefined,
  };
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  try {
    const { id } = await context.params;
    const current = await getExchangeAccount(auth.user.id, id);
    if (!current) return Response.json({ error: "Account not found" }, { status: 404 });
    const input = parseInput(await request.json());
    if (!input) return Response.json({ error: "Invalid account" }, { status: 400 });
    if (!input.baseUrl) input.baseUrl = current.baseUrl;
    const updated = await updateExchangeAccount(auth.user.id, id, input);
    const connected = await connectExchangeAccount(updated);
    await cacheDel(cacheKeys.accounts(auth.user.id));
    return Response.json({ account: toPublicAccount(connected) }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not update the account";
    return Response.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  try {
    const { id } = await context.params;
    const current = await getExchangeAccount(auth.user.id, id);
    if (!current) return Response.json({ error: "Account not found" }, { status: 404 });
    await deleteExchangeAccount(auth.user.id, id);
    await cacheDel(cacheKeys.accounts(auth.user.id));
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not delete the account";
    return Response.json({ error: message }, { status: 400 });
  }
}
