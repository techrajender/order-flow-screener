import { getOrdersSql } from "@/lib/db/ordersDb";
import { requireExchangeProvider } from "@/lib/exchange/providers";
import { normalizeExchangeBaseUrl } from "@/lib/exchange/symbols";
import type { ExchangeConnection, ExchangeConnectionInput } from "@/lib/exchange/types";

interface ExchangeRow {
  id: string;
  user_id: string | null;
  provider: string;
  name: string;
  base_url: string;
  created_at: number | string;
  updated_at: number | string;
}

function asNumber(value: number | string | null | undefined, fallback = 0): number {
  const next = typeof value === "number" ? value : Number(value);
  return Number.isFinite(next) ? next : fallback;
}

function fromRow(row: ExchangeRow): ExchangeConnection {
  return {
    id: row.id,
    provider: row.provider,
    name: row.name,
    baseUrl: row.base_url,
    createdAt: asNumber(row.created_at),
    updatedAt: asNumber(row.updated_at),
  };
}

function makeId(): string {
  return `ex-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export async function listExchanges(userId: string): Promise<ExchangeConnection[]> {
  await backfillAccountExchanges(userId);
  const db = await getOrdersSql();
  const rows = await db.all<ExchangeRow>("SELECT * FROM exchanges WHERE user_id = ? ORDER BY created_at DESC", [userId]);
  return rows.map(fromRow);
}

export async function getExchange(userId: string, id: string): Promise<ExchangeConnection | null> {
  const db = await getOrdersSql();
  const row = await db.get<ExchangeRow>("SELECT * FROM exchanges WHERE id = ? AND user_id = ?", [id, userId]);
  return row ? fromRow(row) : null;
}

export async function createExchange(userId: string, input: ExchangeConnectionInput): Promise<ExchangeConnection> {
  const provider = requireExchangeProvider(input.provider);
  const baseUrl = normalizeExchangeBaseUrl(input.baseUrl || provider.defaultUrl);
  if (!baseUrl) throw new Error("Enter a valid exchange URL");
  const now = Date.now();
  const exchange: ExchangeConnection = {
    id: makeId(),
    provider: provider.id,
    name: (input.name ?? "").trim() || provider.label,
    baseUrl,
    createdAt: now,
    updatedAt: now,
  };
  const db = await getOrdersSql();
  await db.run(
    `INSERT INTO exchanges (id, user_id, provider, name, base_url, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [exchange.id, userId, exchange.provider, exchange.name, exchange.baseUrl, exchange.createdAt, exchange.updatedAt]
  );
  return exchange;
}

export async function findOrCreateExchange(
  userId: string,
  providerId: string,
  baseUrl: string,
  name?: string
): Promise<ExchangeConnection> {
  const provider = requireExchangeProvider(providerId);
  const normalized = normalizeExchangeBaseUrl(baseUrl || provider.defaultUrl);
  if (!normalized) throw new Error("Enter a valid exchange URL");
  const db = await getOrdersSql();
  const existing = await db.get<ExchangeRow>(
    "SELECT * FROM exchanges WHERE user_id = ? AND provider = ? AND base_url = ? ORDER BY created_at DESC",
    [userId, provider.id, normalized]
  );
  if (existing) return fromRow(existing);
  return createExchange(userId, { provider: provider.id, baseUrl: normalized, name: name || provider.label });
}

export async function deleteExchange(userId: string, id: string): Promise<void> {
  const db = await getOrdersSql();
  await db.transaction(async (tx) => {
    const accounts = await tx.all<{ id: string }>(
      "SELECT id FROM exchange_accounts WHERE exchange_id = ? AND user_id = ?",
      [id, userId]
    );
    for (const account of accounts) {
      await tx.run("DELETE FROM exchange_order_links WHERE account_id = ? AND user_id = ?", [account.id, userId]);
    }
    await tx.run("DELETE FROM exchange_accounts WHERE exchange_id = ? AND user_id = ?", [id, userId]);
    await tx.run("DELETE FROM exchanges WHERE id = ? AND user_id = ?", [id, userId]);
  });
}

export async function backfillAccountExchanges(userId: string): Promise<void> {
  const db = await getOrdersSql();
  const orphans = await db.all<{ id: string; provider: string; base_url: string; name: string }>(
    "SELECT id, provider, base_url, name FROM exchange_accounts WHERE user_id = ? AND (exchange_id IS NULL OR exchange_id = '')",
    [userId]
  );
  for (const account of orphans) {
    const providerId = account.provider || "wavexone";
    const exchange = await findOrCreateExchange(userId, providerId, account.base_url, account.name);
    await db.run("UPDATE exchange_accounts SET exchange_id = ? WHERE id = ? AND user_id = ?", [
      exchange.id,
      account.id,
      userId,
    ]);
  }
}
