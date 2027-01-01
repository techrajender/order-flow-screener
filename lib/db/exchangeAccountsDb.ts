import { backfillAccountExchanges, findOrCreateExchange, getExchange } from "@/lib/db/exchangesDb";
import { getOrdersSql } from "@/lib/db/ordersDb";
import { requireExchangeProvider } from "@/lib/exchange/providers";
import { normalizeExchangeBaseUrl } from "@/lib/exchange/symbols";
import { parseSlippageUnit } from "@/lib/exchange/slippage";
import type { ExchangeAccount, ExchangeAccountInput, PublicExchangeAccount } from "@/lib/exchange/types";

interface AccountRow {
  id: string;
  exchange_id: string | null;
  name: string;
  provider: string;
  base_url: string;
  token: string;
  fingerprint: string | null;
  account_ref: string | null;
  slippage_pips: number | string;
  slippage_unit: string | null;
  active: number | string;
  created_at: number | string;
  updated_at: number | string;
}

function asNumber(value: number | string | null | undefined, fallback = 0): number {
  const next = typeof value === "number" ? value : Number(value);
  return Number.isFinite(next) ? next : fallback;
}

function fromRow(row: AccountRow): ExchangeAccount {
  return {
    id: row.id,
    exchangeId: row.exchange_id ?? "",
    name: row.name,
    provider: row.provider,
    baseUrl: row.base_url,
    token: row.token,
    fingerprint: row.fingerprint,
    accountRef: row.account_ref,
    slippagePips: asNumber(row.slippage_pips),
    slippageUnit: parseSlippageUnit(row.slippage_unit),
    active: asNumber(row.active) === 1,
    createdAt: asNumber(row.created_at),
    updatedAt: asNumber(row.updated_at),
  };
}

export function maskToken(token: string): string {
  const trimmed = token.trim();
  if (trimmed.length <= 4) return "••••";
  return `••••${trimmed.slice(-4)}`;
}

export function toPublicAccount(account: ExchangeAccount): PublicExchangeAccount {
  return {
    id: account.id,
    exchangeId: account.exchangeId,
    name: account.name,
    provider: account.provider,
    baseUrl: account.baseUrl,
    tokenHint: maskToken(account.token),
    fingerprint: account.fingerprint,
    accountRef: account.accountRef,
    slippagePips: account.slippagePips,
    slippageUnit: account.slippageUnit,
    active: account.active,
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

function makeId(): string {
  return `acct-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export async function listExchangeAccounts(): Promise<ExchangeAccount[]> {
  await backfillAccountExchanges();
  const db = await getOrdersSql();
  const rows = await db.all<AccountRow>("SELECT * FROM exchange_accounts ORDER BY created_at DESC");
  return rows.map(fromRow);
}

export async function getExchangeAccount(id: string): Promise<ExchangeAccount | null> {
  await backfillAccountExchanges();
  const db = await getOrdersSql();
  const row = await db.get<AccountRow>("SELECT * FROM exchange_accounts WHERE id = ?", [id]);
  return row ? fromRow(row) : null;
}

export async function getActiveExchangeAccount(): Promise<ExchangeAccount | null> {
  await backfillAccountExchanges();
  const db = await getOrdersSql();
  const row = await db.get<AccountRow>("SELECT * FROM exchange_accounts WHERE active = 1 ORDER BY updated_at DESC");
  return row ? fromRow(row) : null;
}

export async function clearActiveExchangeAccounts(): Promise<void> {
  const db = await getOrdersSql();
  await db.run("UPDATE exchange_accounts SET active = 0, updated_at = ?", [Date.now()]);
}

function parseSlippage(value: unknown): number {
  const next = typeof value === "number" ? value : Number(value);
  return Number.isFinite(next) ? next : 0;
}

export async function createExchangeAccount(input: ExchangeAccountInput): Promise<ExchangeAccount> {
  const exchange = input.exchangeId
    ? await getExchange(input.exchangeId)
    : await findOrCreateExchange(input.provider || "wavexone", input.baseUrl, input.name);
  if (!exchange) throw new Error("Add the exchange first");
  const provider = requireExchangeProvider(exchange.provider);
  const baseUrl = normalizeExchangeBaseUrl(input.baseUrl || exchange.baseUrl || provider.defaultUrl);
  const token = (input.token ?? "").trim();
  if (!baseUrl) throw new Error("Enter a valid account URL");
  if (!token) throw new Error("Enter the account token");
  const now = Date.now();
  const account: ExchangeAccount = {
    id: makeId(),
    exchangeId: exchange.id,
    name: (input.name ?? "").trim() || `${exchange.name} account`,
    provider: exchange.provider,
    baseUrl,
    token,
    fingerprint: input.fingerprint?.trim() || null,
    accountRef: null,
    slippagePips: parseSlippage(input.slippagePips),
    slippageUnit: parseSlippageUnit(input.slippageUnit),
    active: input.active !== false,
    createdAt: now,
    updatedAt: now,
  };
  const db = await getOrdersSql();
  await db.transaction(async (tx) => {
    if (account.active) await tx.run("UPDATE exchange_accounts SET active = 0");
    await tx.run(
      `INSERT INTO exchange_accounts
        (id, exchange_id, name, provider, base_url, token, fingerprint, account_ref, slippage_pips, slippage_unit, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        account.id,
        account.exchangeId,
        account.name,
        account.provider,
        account.baseUrl,
        account.token,
        account.fingerprint,
        account.accountRef,
        account.slippagePips,
        account.slippageUnit,
        account.active ? 1 : 0,
        account.createdAt,
        account.updatedAt,
      ]
    );
  });
  return account;
}

export async function updateExchangeAccount(id: string, input: ExchangeAccountInput): Promise<ExchangeAccount> {
  const current = await getExchangeAccount(id);
  if (!current) throw new Error("Account not found");
  const exchange = input.exchangeId ? await getExchange(input.exchangeId) : await getExchange(current.exchangeId);
  const baseUrl = input.baseUrl !== undefined ? normalizeExchangeBaseUrl(input.baseUrl) : current.baseUrl;
  if (!baseUrl) throw new Error("Enter a valid account URL");
  const token = input.token !== undefined && input.token.trim() ? input.token.trim() : current.token;
  const next: ExchangeAccount = {
    ...current,
    exchangeId: exchange?.id ?? current.exchangeId,
    name: input.name !== undefined ? input.name.trim() || current.name : current.name,
    provider: exchange?.provider ?? current.provider,
    baseUrl,
    token,
    fingerprint: input.fingerprint !== undefined ? input.fingerprint?.trim() || null : current.fingerprint,
    slippagePips: input.slippagePips !== undefined ? parseSlippage(input.slippagePips) : current.slippagePips,
    slippageUnit: input.slippageUnit !== undefined ? parseSlippageUnit(input.slippageUnit) : current.slippageUnit,
    active: input.active !== undefined ? input.active : current.active,
    updatedAt: Date.now(),
  };
  const db = await getOrdersSql();
  await db.transaction(async (tx) => {
    if (next.active) await tx.run("UPDATE exchange_accounts SET active = 0");
    await tx.run(
      `UPDATE exchange_accounts
       SET exchange_id = ?, name = ?, provider = ?, base_url = ?, token = ?, fingerprint = ?, account_ref = ?, slippage_pips = ?, slippage_unit = ?, active = ?, updated_at = ?
       WHERE id = ?`,
      [
        next.exchangeId,
        next.name,
        next.provider,
        next.baseUrl,
        next.token,
        next.fingerprint,
        next.accountRef,
        next.slippagePips,
        next.slippageUnit,
        next.active ? 1 : 0,
        next.updatedAt,
        id,
      ]
    );
  });
  return next;
}

export async function saveExchangeFingerprint(
  id: string,
  fingerprint: string,
  accountRef: string | null
): Promise<void> {
  const db = await getOrdersSql();
  await db.run("UPDATE exchange_accounts SET fingerprint = ?, account_ref = ?, updated_at = ? WHERE id = ?", [
    fingerprint,
    accountRef,
    Date.now(),
    id,
  ]);
}

export async function deleteExchangeAccount(id: string): Promise<void> {
  const db = await getOrdersSql();
  await db.transaction(async (tx) => {
    await tx.run("DELETE FROM exchange_order_links WHERE account_id = ?", [id]);
    await tx.run("DELETE FROM exchange_accounts WHERE id = ?", [id]);
  });
}

export async function linkExchangeOrder(localOrderId: string, accountId: string, remoteOrderId: string): Promise<void> {
  const db = await getOrdersSql();
  await db.run(
    `INSERT INTO exchange_order_links (local_order_id, account_id, remote_order_id, created_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(local_order_id) DO UPDATE SET account_id = excluded.account_id, remote_order_id = excluded.remote_order_id`,
    [localOrderId, accountId, remoteOrderId, Date.now()]
  );
}

export async function listExchangeOrderLinks(): Promise<Array<{ localOrderId: string; accountId: string; remoteOrderId: string }>> {
  const db = await getOrdersSql();
  const rows = await db.all<{ local_order_id: string; account_id: string; remote_order_id: string }>(
    "SELECT local_order_id, account_id, remote_order_id FROM exchange_order_links"
  );
  return rows.map((row) => ({
    localOrderId: row.local_order_id,
    accountId: row.account_id,
    remoteOrderId: row.remote_order_id,
  }));
}

export async function getExchangeOrderLink(localOrderId: string): Promise<{ accountId: string; remoteOrderId: string } | null> {
  const db = await getOrdersSql();
  const row = await db.get<{ account_id: string; remote_order_id: string }>(
    "SELECT account_id, remote_order_id FROM exchange_order_links WHERE local_order_id = ?",
    [localOrderId]
  );
  return row ? { accountId: row.account_id, remoteOrderId: row.remote_order_id } : null;
}

export async function unlinkExchangeOrder(localOrderId: string): Promise<void> {
  const db = await getOrdersSql();
  await db.run("DELETE FROM exchange_order_links WHERE local_order_id = ?", [localOrderId]);
}
