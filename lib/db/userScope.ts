import type { SqlClient } from "@/lib/db/sqlClient";

const SCOPED_TABLES = [
  "orders",
  "price_alerts",
  "order_events",
  "exchanges",
  "exchange_accounts",
  "exchange_order_links",
  "order_settings",
] as const;

/** Assign leftover unscoped rows to the first super admin after the default user exists. */
export async function backfillUserScope(client: SqlClient): Promise<void> {
  const owner = await client.get<{ id: string }>(
    "SELECT id FROM users ORDER BY CASE WHEN role = 'superadmin' THEN 0 ELSE 1 END, created_at ASC LIMIT 1"
  );
  if (!owner) return;
  for (const table of SCOPED_TABLES) {
    await client.run(`UPDATE ${table} SET user_id = ? WHERE user_id IS NULL OR user_id = ''`, [owner.id]);
  }
}
