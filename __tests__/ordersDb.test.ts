import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ordersDbDriver } from "@/lib/db/driver";
import { migrateOrdersDb, openOrdersClient } from "@/lib/db/migrate";
import { readOrderLedger, writeOrderLedger } from "@/lib/db/ordersDb";
import { createSqliteClient, openSqliteDatabase } from "@/lib/db/sqliteClient";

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
    ]);
    expect(second).toEqual([]);

    const saved = await writeOrderLedger({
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
        },
      ],
      history: [],
      cancelled: [],
      priceAlerts: [],
      defaultLeverage: 100,
      pillDisplay: "usd",
      showZoneFill: true,
    });

    expect(saved.driver).toBe("sqlite");
    expect(saved.orders[0]?.qty).toBe(0.5);
    expect(saved.orders[0]?.tpPrice).toBe(51000);
    expect(saved.orders[0]?.margin).toBe(250);
    expect(saved.orders[0]?.accountId).toBe("acct-live");
    expect(saved.orders[0]?.remoteOrderId).toBe("wx-1001");
    expect(saved.orders[0]?.status).toBe("open");
    expect(saved.migrations).toHaveLength(11);

    const loaded = await readOrderLedger();
    expect(loaded.orders).toHaveLength(1);
    expect(loaded.orders[0]?.placedAsk).toBe(50000);
    expect(loaded.orders[0]?.accountId).toBe("acct-live");
    expect(loaded.orders[0]?.remoteOrderId).toBe("wx-1001");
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
    await writeOrderLedger({
      orders: [open],
      history: [],
      cancelled: [],
      priceAlerts: [],
      defaultLeverage: 100,
      pillDisplay: "usd",
      showZoneFill: true,
    });

    await writeOrderLedger({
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
    const kept = await readOrderLedger();
    expect(kept.orders[0]?.accountId).toBe("acct-live");
    expect(kept.orders[0]?.remoteOrderId).toBe("wx-2002");
    expect(kept.orders[0]?.status).toBe("filled");

    await writeOrderLedger({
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
    const closed = await readOrderLedger();
    expect(closed.history[0]?.accountId).toBe("acct-live");
    expect(closed.history[0]?.remoteOrderId).toBe("wx-2002");
  });

  it("opens the configured SQLite client", async () => {
    const client = await openOrdersClient();
    expect(client.driver).toBe("sqlite");
  });
});
