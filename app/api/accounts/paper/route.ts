import { unauthorizedIfAnonymous } from "@/lib/auth/dal";
import { getOrdersSql } from "@/lib/db/ordersDb";
import { listExchangeAccounts, toPublicAccount } from "@/lib/db/exchangeAccountsDb";

export async function POST() {
  const denied = await unauthorizedIfAnonymous();
  if (denied) return denied;
  try {
    const db = await getOrdersSql();
    await db.run("UPDATE exchange_accounts SET active = 0, updated_at = ?", [Date.now()]);
    const accounts = await listExchangeAccounts();
    return Response.json(
      { accounts: accounts.map(toPublicAccount), paper: true },
      { headers: { "cache-control": "no-store" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not switch to paper trading";
    return Response.json({ error: message }, { status: 400 });
  }
}
