import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ordersDbDriver } from "@/lib/db/driver";
import { migrateOrdersDb, openOrdersClient } from "@/lib/db/migrate";
import { getOrdersSql, readOrderLedger, writeOrderLedger } from "@/lib/db/ordersDb";
import { createSqliteClient, openSqliteDatabase } from "@/lib/db/sqliteClient";
import { createUser, findUserByUsername } from "@/lib/db/usersDb";
import { hashPassword } from "@/lib/auth/password";
import { DEFAULT_ADMIN_USER } from "@/lib/auth/constants";

async function adminUserId(): Promise<string> {
  await getOrdersSql();
  const user = await findUserByUsername(DEFAULT_ADMIN_USER);
  if (!user) throw new Error("default admin missing");
  return user.id;
}

describe("orders database driver", () => {
  const original = process.env.ORDERS_DB;

  afterEach(() => {
    if (original === undefined) delete process.env.ORDERS_DB;
    else process.env.ORDERS_DB = original;
  });

  it("defaults to SQLite and switches to Postgres from the env flag", () => {
    delete process.env.ORDERS_DB;
    delete process.env.ORDERS_DB_DRIVER;
    expect(ordersDbDriver()).toBe("sqlite");
    process.env.ORDERS_DB = "postgres";
    expect(ordersDbDriver()).toBe("postgres");
    process.env.ORDERS_DB = "sqlite";
    expect(ordersDbDriver()).toBe("sqlite");
  });
});

describe("sqlite order migrations and ledger", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oft-orders-"));
  const dbPath = path.join(dir, "orders.sqlite");
  const originalPath = process.env.ORDERS_DB_PATH;
  const originalDriver = process.env.ORDERS_DB;

  beforeAll(() => {
    process.env.ORDERS_DB = "sqlite";
    process.env.ORDERS_DB_PATH = dbPath;
  });

  afterAll(() => {
    if (originalPath === undefined) delete process.env.ORDERS_DB_PATH;
    else process.env.ORDERS_DB_PATH = originalPath;
    if (originalDriver === undefined) delete process.env.ORDERS_DB;
    else process.env.ORDERS_DB = originalDriver;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows can keep the SQLite file locked until the process exits.
    }
  });

  it("applies SQLite migrations once and keeps order details", async () => {
    const client = createSqliteClient(openSqliteDatabase(dbPath));
    const first = await migrateOrdersDb(client, path.join(process.cwd(), "lib", "db", "migrations", "sqlite"));
    const second = await migrateOrdersDb(client, path.join(process.cwd(), "lib", "db", "migrations", "sqlite"));
    expect(first).toEqual([
      "001_init_orders.sql",
      "002_order_events.sql",
      "003_order_fill_details.sql",
      "004_price_alert_details.sql",
      "005_exchange_accounts.sql",
      "006_exchanges.sql",
      "007_slippage_unit.sql",
      "008_order_exchange_ids.sql",
      "009_order_status.sql",
      "010_users.sql",
      "011_terminal_lock.sql",
      "012_user_scope.sql",
      "013_user_strategy.sql",
      "014_order_algo.sql",
      "015_user_strategies.sql",
      "016_user_status.sql",
      "017_user_email.sql",
    ]);
    expect(second).toEqual([]);

    const userId = await adminUserId();
    const saved = await writeOrderLedger(userId, {
      orders: [
        {
          id: "ord-1",
          symbol: "BTCUSDT",
          side: "buy",
          kind: "market",
          orderTypeLabel: "Market Buy",
          entryPrice: 50000,
          qty: 0.5,
          tpPrice: 51000,
          slPrice: 49000,
          leverage: 100,
          status: "open",
          createdAt: 1,
          updatedAt: 1,
          filledAt: 1,
          contractSize: 1,
          margin: 250,
          placedBid: 49999,
          placedAsk: 50000,
          placedLast: 50000,
          accountId: "acct-live",
          remoteOrderId: "wx-1001",
          algo: true,
          strategyId: "zoneRetest",
          strategyLabel: "Zone retest",
        },
      ],
      history: [],
      cancelled: [],
      priceAlerts: [],
      defaultLeverage: 100,
      pillDisplay: "usd",
      showZoneFill: true,
      zoneBox: { leftRatio: 0.2, rightRatio: 0.8 },
    });

    expect(saved.driver).toBe("sqlite");
    expect(saved.orders[0]?.qty).toBe(0.5);
    expect(saved.orders[0]?.tpPrice).toBe(51000);
    expect(saved.orders[0]?.margin).toBe(250);
    expect(saved.orders[0]?.accountId).toBe("acct-live");
    expect(saved.orders[0]?.remoteOrderId).toBe("wx-1001");
    expect(saved.orders[0]?.algo).toBe(true);
    expect(saved.orders[0]?.strategyId).toBe("zoneRetest");
    expect(saved.orders[0]?.strategyLabel).toBe("Zone retest");
    expect(saved.orders[0]?.status).toBe("open");
    expect(saved.migrations).toHaveLength(17);

    const loaded = await readOrderLedger(userId);
    expect(loaded.orders).toHaveLength(1);
    expect(loaded.orders[0]?.placedAsk).toBe(50000);
    expect(loaded.orders[0]?.accountId).toBe("acct-live");
    expect(loaded.orders[0]?.remoteOrderId).toBe("wx-1001");
    expect(loaded.zoneBox).toEqual({ leftRatio: 0.2, rightRatio: 0.8 });
  });

  it("keeps account and exchange ids when a later snapshot omits them, and on history", async () => {
    const open = {
      id: "ord-live",
      symbol: "BTCUSDT",
      side: "buy" as const,
      kind: "market" as const,
      orderTypeLabel: "Market Buy",
      entryPrice: 50000,
      qty: 0.1,
      tpPrice: 51000,
      slPrice: 49000,
      leverage: 100,
      status: "filled" as const,
      createdAt: 2,
      updatedAt: 2,
      filledAt: 2,
      accountId: "acct-live",
      remoteOrderId: "wx-2002",
    };
    const userId = await adminUserId();
    await writeOrderLedger(userId, {
      orders: [open],
      history: [],
      cancelled: [],
      priceAlerts: [],
      defaultLeverage: 100,
      pillDisplay: "usd",
      showZoneFill: true,
    });

    await writeOrderLedger(userId, {
      orders: [
        {
          id: open.id,
          symbol: open.symbol,
          side: open.side,
          kind: open.kind,
          orderTypeLabel: open.orderTypeLabel,
          entryPrice: open.entryPrice,
          qty: open.qty,
          tpPrice: open.tpPrice,
          slPrice: open.slPrice,
          leverage: open.leverage,
          status: open.status,
          createdAt: open.createdAt,
          updatedAt: open.updatedAt,
          filledAt: open.filledAt,
        },
      ],
      history: [],
      cancelled: [],
      priceAlerts: [],
      defaultLeverage: 100,
      pillDisplay: "usd",
      showZoneFill: true,
    });
    const kept = await readOrderLedger(userId);
    expect(kept.orders[0]?.accountId).toBe("acct-live");
    expect(kept.orders[0]?.remoteOrderId).toBe("wx-2002");
    expect(kept.orders[0]?.status).toBe("filled");

    await writeOrderLedger(userId, {
      orders: [],
      history: [
        {
          ...open,
          status: "closed",
          closePrice: 50100,
          closeReason: "manual",
          closedAt: 3,
          pnl: 10,
        },
      ],
      cancelled: [],
      priceAlerts: [],
      defaultLeverage: 100,
      pillDisplay: "usd",
      showZoneFill: true,
    });
    const closed = await readOrderLedger(userId);
    expect(closed.history[0]?.accountId).toBe("acct-live");
    expect(closed.history[0]?.remoteOrderId).toBe("wx-2002");
  });

  it("opens the configured SQLite client", async () => {
    const client = await openOrdersClient();
    expect(client.driver).toBe("sqlite");
  });

  it("keeps each user's orders separate", async () => {
    const adminId = await adminUserId();
    const other = await createUser({
      username: `user-${Date.now()}`,
      passwordHash: await hashPassword("password1"),
      role: "user",
    });
    await writeOrderLedger(adminId, {
      orders: [
        {
          id: "ord-admin",
          symbol: "BTCUSDT",
          side: "buy",
          kind: "market",
          orderTypeLabel: "Market Buy",
          entryPrice: 50000,
          qty: 0.2,
          tpPrice: null,
          slPrice: null,
          leverage: 100,
          status: "open",
          createdAt: 4,
        },
      ],
      history: [
        {
          id: "ord-admin-closed",
          symbol: "BTCUSDT",
          side: "sell",
          kind: "market",
          orderTypeLabel: "Market Sell",
          entryPrice: 51000,
          qty: 0.1,
          tpPrice: null,
          slPrice: null,
          leverage: 100,
          status: "closed",
          createdAt: 5,
          closePrice: 50000,
          closeReason: "manual",
          closedAt: 6,
          pnl: 100,
        },
      ],
      cancelled: [
        {
          id: "ord-admin-cancelled",
          symbol: "ETHUSDT",
          side: "buy",
          kind: "pending",
          orderTypeLabel: "Limit Buy",
          entryPrice: 3000,
          qty: 1,
          tpPrice: null,
          slPrice: null,
          leverage: 50,
          status: "cancelled",
          createdAt: 7,
          cancelledAt: 8,
        },
      ],
      priceAlerts: [
        {
          id: "alert-admin",
          symbol: "BTCUSDT",
          price: 52000,
          createdAt: 9,
          triggeredAt: null,
          note: "admin alert",
          enabled: true,
        },
      ],
      defaultLeverage: 50,
      pillDisplay: "pips",
      showZoneFill: false,
    });
    const otherLedger = await readOrderLedger(other.id);
    expect(otherLedger.orders).toHaveLength(0);
    expect(otherLedger.history).toHaveLength(0);
    expect(otherLedger.cancelled).toHaveLength(0);
    expect(otherLedger.priceAlerts).toHaveLength(0);
    expect(otherLedger.defaultLeverage).toBe(100);
    await writeOrderLedger(other.id, {
      orders: [],
      history: [
        {
          id: "ord-other-closed",
          symbol: "BTCUSDT",
          side: "buy",
          kind: "market",
          orderTypeLabel: "Market Buy",
          entryPrice: 49000,
          qty: 0.2,
          tpPrice: null,
          slPrice: null,
          leverage: 100,
          status: "closed",
          createdAt: 10,
          closePrice: 49500,
          closeReason: "tp",
          closedAt: 11,
          pnl: 50,
        },
      ],
      cancelled: [],
      priceAlerts: [
        {
          id: "alert-other",
          symbol: "BTCUSDT",
          price: 48000,
          createdAt: 12,
          triggeredAt: null,
          note: "other alert",
          enabled: true,
        },
      ],
      defaultLeverage: 25,
      pillDisplay: "usd",
      showZoneFill: true,
    });
    const adminLedger = await readOrderLedger(adminId);
    expect(adminLedger.orders.some((order) => order.id === "ord-admin")).toBe(true);
    expect(adminLedger.history.some((order) => order.id === "ord-admin-closed")).toBe(true);
    expect(adminLedger.history.some((order) => order.id === "ord-other-closed")).toBe(false);
    expect(adminLedger.cancelled.some((order) => order.id === "ord-admin-cancelled")).toBe(true);
    expect(adminLedger.priceAlerts.some((alert) => alert.id === "alert-admin")).toBe(true);
    expect(adminLedger.priceAlerts.some((alert) => alert.id === "alert-other")).toBe(false);
    expect(adminLedger.defaultLeverage).toBe(50);
    const otherAfter = await readOrderLedger(other.id);
    expect(otherAfter.history.some((order) => order.id === "ord-other-closed")).toBe(true);
    expect(otherAfter.priceAlerts.some((alert) => alert.id === "alert-other")).toBe(true);
  });
});
