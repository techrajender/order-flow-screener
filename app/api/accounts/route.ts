import { requireApiUser } from "@/lib/auth/dal";
import { cacheDel, cachedJson } from "@/lib/cache/cached";
import { cacheKeys } from "@/lib/cache/keys";
import {
  createExchangeAccount,
  listExchangeAccounts,
  toPublicAccount,
} from "@/lib/db/exchangeAccountsDb";
import { connectExchangeAccount } from "@/lib/exchange/trade";
import type { ExchangeAccountInput } from "@/lib/exchange/types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}

function parseInput(body: unknown): ExchangeAccountInput | null {
  if (!isRecord(body)) return null;
  if (typeof body.baseUrl !== "string" && typeof body.exchangeId !== "string") return null;
  return {
    exchangeId: typeof body.exchangeId === "string" ? body.exchangeId : undefined,
    name: typeof body.name === "string" ? body.name : undefined,
    provider: typeof body.provider === "string" ? body.provider : undefined,
    baseUrl: typeof body.baseUrl === "string" ? body.baseUrl : "",
    token: typeof body.token === "string" ? body.token : undefined,
    fingerprint: typeof body.fingerprint === "string" ? body.fingerprint : body.fingerprint === null ? null : undefined,
    slippagePips: typeof body.slippagePips === "number" ? body.slippagePips : Number(body.slippagePips),
    slippageUnit: body.slippageUnit === "points" ? "points" : "pips",
    active: body.active !== false,
  };
}

export async function GET() {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  try {
    const payload = await cachedJson(cacheKeys.accounts(auth.user.id), 15, async () => {
      const accounts = await listExchangeAccounts(auth.user.id);
      return { accounts: accounts.map(toPublicAccount) };
    });
    return Response.json(payload, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read accounts";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  try {
    const input = parseInput(await request.json());
    if (!input) return Response.json({ error: "Invalid account" }, { status: 400 });
    const created = await createExchangeAccount(auth.user.id, input);
    const connected = await connectExchangeAccount(created);
    await cacheDel(cacheKeys.accounts(auth.user.id));
    return Response.json({ account: toPublicAccount(connected) }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save the account";
    return Response.json({ error: message }, { status: 400 });
  }
}
