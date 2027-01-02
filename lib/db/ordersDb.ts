import {
  isOpenPositionStatus,
  isPendingStatus,
  normalizeLiveStatus,
  type CancelledChartOrder,
  type ChartOrder,
  type ClosedChartOrder,
  type OrderLedgerSnapshot,
  type PriceAlert,
} from "@/lib/engine/chartOrders";
import { ordersDbDriver } from "@/lib/db/driver";
import { appliedMigrations, migrateOrdersDb, openOrdersClient } from "@/lib/db/migrate";
import type { SqlClient } from "@/lib/db/sqlClient";
import { backfillUserScope } from "@/lib/db/userScope";
import { ensureDefaultAdmin } from "@/lib/db/usersDb";

export type { CancelledChartOrder, OrderLedgerSnapshot };

interface OrderRow {
  id: string;
  symbol: string;
  side: "buy" | "sell";
  kind: "market" | "pending";
  order_type_label: string;
  entry_price: number | string;
  qty: number | string;
  tp_price: number | string | null;
  sl_price: number | string | null;
  leverage: number | string;
  status: "pending" | "filled" | "open" | "active" | "closed" | "cancelled";
  created_at: number | string;
  close_price: number | string | null;
  close_reason: "tp" | "sl" | "manual" | "strategy" | null;
  closed_at: number | string | null;
  pnl: number | string | null;
  updated_at: number | string | null;
  filled_at: number | string | null;
  contract_size: number | string | null;
  margin: number | string | null;
  placed_bid: number | string | null;
  placed_ask: number | string | null;
  placed_last: number | string | null;
  account_id: string | null;
  remote_order_id: string | null;
  algo: number | boolean | string | null;
  strategy_id: string | null;
  strategy_label: string | null;
}

const globalForDb = globalThis as { ordersSql?: SqlClient; ordersSqlKey?: string };

function asNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const next = typeof value === "number" ? value : Number(value);
  return Number.isFinite(next) ? next : null;
}

function asRequired(value: number | string | null | undefined, fallback = 0): number {
  return asNumber(value) ?? fallback;
}

export async function getOrdersSql(): Promise<SqlClient> {
  return db();
}

async function db(): Promise<SqlClient> {
  const key = `${ordersDbDriver()}:${process.env.ORDERS_DB_PATH || ""}:${process.env.DATABASE_URL || process.env.POSTGRES_URL || ""}`;
  if (!globalForDb.ordersSql || globalForDb.ordersSqlKey !== key) {
    const next = await openOrdersClient();
    globalForDb.ordersSql = next;
    globalForDb.ordersSqlKey = key;
  }
  await migrateOrdersDb(globalForDb.ordersSql);
  await ensureDefaultAdmin(globalForDb.ordersSql);
  await backfillUserScope(globalForDb.ordersSql);
  return globalForDb.ordersSql;
}

function num(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function baseOrder(row: OrderRow): ChartOrder {
  return {
    id: row.id,
    symbol: row.symbol,
    side: row.side,
    kind: row.kind,
    orderTypeLabel: row.order_type_label,
    entryPrice: asRequired(row.entry_price),
    qty: asRequired(row.qty),
    tpPrice: asNumber(row.tp_price),
    slPrice: asNumber(row.sl_price),
    leverage: asRequired(row.leverage, 1),
    status: normalizeLiveStatus(row.status),
    createdAt: asRequired(row.created_at),
    updatedAt: asNumber(row.updated_at) ?? asRequired(row.created_at),
    filledAt: asNumber(row.filled_at),
    contractSize: asNumber(row.contract_size) ?? undefined,
    margin: asNumber(row.margin) ?? undefined,
    placedBid: asNumber(row.placed_bid) ?? undefined,
    placedAsk: asNumber(row.placed_ask) ?? undefined,
    placedLast: asNumber(row.placed_last) ?? undefined,
    accountId: row.account_id || null,
    remoteOrderId: row.remote_order_id || null,
    algo: row.algo === true || row.algo === 1 || row.algo === "1",
    strategyId: asText(row.strategy_id),
    strategyLabel: asText(row.strategy_label),
  };
}

function asText(value: string | null | undefined): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

async function setting(handle: SqlClient, userId: string, key: string, fallback: string): Promise<string> {
  const row = await handle.get<{ value: string }>("SELECT value FROM order_settings WHERE user_id = ? AND key = ?", [
    userId,
    key,
  ]);
  return row?.value ?? fallback;
}

export async function readOrderLedger(
  userId: string
): Promise<OrderLedgerSnapshot & { migrations: string[]; driver: string }> {
  const handle = await db();
  const rows = await handle.all<OrderRow>("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC", [userId]);
  const links = await handle.all<{ local_order_id: string; account_id: string; remote_order_id: string }>(
    "SELECT local_order_id, account_id, remote_order_id FROM exchange_order_links WHERE user_id = ?",
    [userId]
  );
  const linkByOrder = new Map(links.map((link) => [link.local_order_id, link]));
  const orders: ChartOrder[] = [];
  const history: ClosedChartOrder[] = [];
  const cancelled: CancelledChartOrder[] = [];

  const withLink = (row: OrderRow): OrderRow => {
    const link = linkByOrder.get(row.id);
    if (!link) return row;
    return {
      ...row,
      account_id: row.account_id || link.account_id,
      remote_order_id: row.remote_order_id || link.remote_order_id,
    };
  };

  for (const raw of rows) {
    const row = withLink(raw);
    if (row.status === "closed") {
      history.push({
        ...baseOrder(row),
        status: "closed",
        closePrice: asNumber(row.close_price) ?? asRequired(row.entry_price),
        closeReason: row.close_reason ?? "manual",
        closedAt: asNumber(row.closed_at) ?? asNumber(row.updated_at) ?? asRequired(row.created_at),
        pnl: asNumber(row.pnl) ?? 0,
      });
      continue;
    }
    if (row.status === "cancelled") {
      cancelled.push({
        ...baseOrder(row),
        status: "cancelled",
        cancelledAt: asNumber(row.closed_at) ?? asNumber(row.updated_at) ?? asRequired(row.created_at),
      });
      continue;
    }
    orders.push(baseOrder(row));
  }

  history.sort((a, b) => b.closedAt - a.closedAt);
  cancelled.sort((a, b) => b.cancelledAt - a.cancelledAt);

  const priceAlerts = (
    await handle.all<{
      id: string;
      symbol: string;
      price: number | string;
      created_at: number | string;
      triggered_at: number | string | null;
      note: string | null;
      enabled: number | string | null;
      direction: string | null;
    }>("SELECT * FROM price_alerts WHERE user_id = ? ORDER BY created_at DESC", [userId])
  ).map(
    (row): PriceAlert => ({
      id: row.id,
      symbol: row.symbol,
      price: asRequired(row.price),
      createdAt: asRequired(row.created_at),
      triggeredAt: asNumber(row.triggered_at),
      note: row.note ?? "",
      enabled: row.enabled === null || row.enabled === undefined ? true : Number(row.enabled) !== 0,
      direction: row.direction === "below" ? "below" : row.direction === "above" ? "above" : undefined,
    })
  );

  const pill = await setting(handle, userId, "pillDisplay", "usd");
  return {
    orders,
    history,
    cancelled,
    priceAlerts,
    defaultLeverage: Number(await setting(handle, userId, "defaultLeverage", "100")) || 100,
    pillDisplay: pill === "pips" ? "pips" : "usd",
    showZoneFill: (await setting(handle, userId, "showZoneFill", "true")) !== "false",
    zoneBox: parseZoneBox(await setting(handle, userId, "zoneBox", "")),
    migrations: await appliedMigrations(handle),
    driver: handle.driver,
  };
}

function parseZoneBox(raw: string): { leftRatio: number; rightRatio: number } | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { leftRatio?: unknown; rightRatio?: unknown };
    if (typeof parsed.leftRatio === "number" && typeof parsed.rightRatio === "number") {
      return { leftRatio: parsed.leftRatio, rightRatio: parsed.rightRatio };
    }
  } catch {
    return null;
  }
  return null;
}

async function upsertOrder(
  handle: SqlClient,
  userId: string,
  order: ChartOrder | ClosedChartOrder | CancelledChartOrder,
  status: OrderRow["status"]
) {
  const closed = status === "closed" ? (order as ClosedChartOrder) : null;
  const cancelled = status === "cancelled" ? (order as CancelledChartOrder) : null;
  const owned = await handle.get<{ user_id: string | null }>("SELECT user_id FROM orders WHERE id = ?", [order.id]);
  if (owned?.user_id && owned.user_id !== userId) {
    throw new Error("Order id is already in use");
  }
  await handle.run(
    `INSERT INTO orders (
      id, user_id, symbol, side, kind, order_type_label, entry_price, qty, tp_price, sl_price, leverage, status,
      created_at, close_price, close_reason, closed_at, pnl, updated_at, filled_at, contract_size, margin,
      placed_bid, placed_ask, placed_last, account_id, remote_order_id,
      algo, strategy_id, strategy_label
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      symbol = excluded.symbol,
      side = excluded.side,
      kind = excluded.kind,
      order_type_label = excluded.order_type_label,
      entry_price = excluded.entry_price,
      qty = excluded.qty,
      tp_price = excluded.tp_price,
      sl_price = excluded.sl_price,
      leverage = excluded.leverage,
      status = excluded.status,
      created_at = excluded.created_at,
      close_price = excluded.close_price,
      close_reason = excluded.close_reason,
      closed_at = excluded.closed_at,
      pnl = excluded.pnl,
      updated_at = excluded.updated_at,
      filled_at = excluded.filled_at,
      contract_size = excluded.contract_size,
      margin = excluded.margin,
      placed_bid = excluded.placed_bid,
      placed_ask = excluded.placed_ask,
      placed_last = excluded.placed_last,
      account_id = COALESCE(excluded.account_id, orders.account_id),
      remote_order_id = COALESCE(excluded.remote_order_id, orders.remote_order_id),
      algo = excluded.algo,
      strategy_id = excluded.strategy_id,
      strategy_label = excluded.strategy_label
    WHERE orders.user_id = excluded.user_id`,
    [
      order.id,
      userId,
      order.symbol,
      order.side,
      order.kind,
      order.orderTypeLabel,
      order.entryPrice,
      order.qty,
      order.tpPrice,
      order.slPrice,
      order.leverage,
      status,
      order.createdAt,
      closed?.closePrice ?? null,
      closed?.closeReason ?? null,
      closed?.closedAt ?? cancelled?.cancelledAt ?? null,
      closed?.pnl ?? null,
      order.updatedAt ?? Date.now(),
      order.filledAt ?? (isOpenPositionStatus(status) || status === "closed" ? order.createdAt : null),
      num(order.contractSize),
      num(order.margin),
      num(order.placedBid),
      num(order.placedAsk),
      num(order.placedLast),
      asText(order.accountId),
      asText(order.remoteOrderId),
      order.algo ? 1 : 0,
      asText(order.strategyId),
      asText(order.strategyLabel),
    ]
  );
}

async function logEvent(handle: SqlClient, userId: string, orderId: string, eventType: string, details: unknown) {
  await handle.run(
    "INSERT INTO order_events (order_id, user_id, event_type, details, created_at) VALUES (?, ?, ?, ?, ?)",
    [orderId, userId, eventType, JSON.stringify(details), Date.now()]
  );
}

function fingerprint(order: ChartOrder | ClosedChartOrder | CancelledChartOrder): string {
  return JSON.stringify(order);
}

export async function writeOrderLedger(
  userId: string,
  snapshot: OrderLedgerSnapshot
): Promise<OrderLedgerSnapshot & { migrations: string[]; driver: string }> {
  const handle = await db();
  const previous = await readOrderLedger(userId);
  const prevOpen = new Map(previous.orders.map((order) => [order.id, order]));
  const prevHistory = new Set(previous.history.map((order) => order.id));
  const prevCancelled = new Set(previous.cancelled.map((order) => order.id));

  await handle.transaction(async (tx) => {
    const keep = new Set<string>();
    for (const order of snapshot.orders) {
      keep.add(order.id);
      const status = normalizeLiveStatus(order.status);
      await upsertOrder(tx, userId, { ...order, status }, status);
      const before = prevOpen.get(order.id);
      if (!before) await logEvent(tx, userId, order.id, "placed", order);
      else if (isPendingStatus(before.status) && isOpenPositionStatus(status)) {
        await logEvent(tx, userId, order.id, "filled", order);
      } else if (fingerprint(before) !== fingerprint(order)) await logEvent(tx, userId, order.id, "updated", order);
    }
    for (const order of snapshot.history) {
      keep.add(order.id);
      await upsertOrder(tx, userId, order, "closed");
      if (!prevHistory.has(order.id)) await logEvent(tx, userId, order.id, "closed", order);
    }
    for (const order of snapshot.cancelled) {
      keep.add(order.id);
      await upsertOrder(tx, userId, order, "cancelled");
      if (!prevCancelled.has(order.id)) await logEvent(tx, userId, order.id, "cancelled", order);
    }

    const existing = await tx.all<{ id: string; status: string }>("SELECT id, status FROM orders WHERE user_id = ?", [
      userId,
    ]);
    for (const row of existing) {
      if (keep.has(row.id)) continue;
      if (isPendingStatus(row.status) || isOpenPositionStatus(row.status)) {
        await tx.run("UPDATE orders SET status = 'cancelled', closed_at = ?, updated_at = ? WHERE id = ? AND user_id = ?", [
          Date.now(),
          Date.now(),
          row.id,
          userId,
        ]);
        await logEvent(tx, userId, row.id, "cancelled", { id: row.id, reason: "removed" });
      }
    }

    await tx.run("DELETE FROM price_alerts WHERE user_id = ?", [userId]);
    for (const alert of snapshot.priceAlerts) {
      await tx.run(
        "INSERT INTO price_alerts (id, user_id, symbol, price, created_at, triggered_at, note, enabled, direction) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          alert.id,
          userId,
          alert.symbol,
          alert.price,
          alert.createdAt,
          alert.triggeredAt,
          alert.note ?? "",
          alert.enabled === false ? 0 : 1,
          alert.direction ?? null,
        ]
      );
    }

    const upsertSetting =
      "INSERT INTO order_settings (user_id, key, value) VALUES (?, ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value";
    await tx.run(upsertSetting, [userId, "defaultLeverage", String(snapshot.defaultLeverage)]);
    await tx.run(upsertSetting, [userId, "pillDisplay", snapshot.pillDisplay]);
    await tx.run(upsertSetting, [userId, "showZoneFill", snapshot.showZoneFill ? "true" : "false"]);
    const zoneBox = snapshot.zoneBox !== undefined ? snapshot.zoneBox : previous.zoneBox ?? null;
    await tx.run(upsertSetting, [userId, "zoneBox", zoneBox ? JSON.stringify(zoneBox) : ""]);
  });

  return readOrderLedger(userId);
}

export async function orderLedgerIsEmpty(userId: string): Promise<boolean> {
  const handle = await db();
  const orders = await handle.get<{ count: number | string }>("SELECT COUNT(*) AS count FROM orders WHERE user_id = ?", [
    userId,
  ]);
  const alerts = await handle.get<{ count: number | string }>(
    "SELECT COUNT(*) AS count FROM price_alerts WHERE user_id = ?",
    [userId]
  );
  return Number(orders?.count ?? 0) === 0 && Number(alerts?.count ?? 0) === 0;
}
