import { requireApiUser } from "@/lib/auth/dal";
import { clearActiveExchangeAccounts, listExchangeAccounts, toPublicAccount } from "@/lib/db/exchangeAccountsDb";

export async function POST() {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  try {
    await clearActiveExchangeAccounts(auth.user.id);
    const accounts = await listExchangeAccounts(auth.user.id);
    return Response.json(
      { accounts: accounts.map(toPublicAccount), paper: true },
      { headers: { "cache-control": "no-store" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not switch to paper trading";
    return Response.json({ error: message }, { status: 400 });
  }
}
