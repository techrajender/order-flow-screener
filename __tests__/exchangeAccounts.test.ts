import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  clearActiveExchangeAccounts,
  createExchangeAccount,
  getActiveExchangeAccount,
  listExchangeAccounts,
  maskToken,
  toPublicAccount,
  updateExchangeAccount,
} from "@/lib/db/exchangeAccountsDb";
import { createExchange, listExchanges } from "@/lib/db/exchangesDb";
import { getOrdersSql } from "@/lib/db/ordersDb";
import { createUser, findUserByUsername } from "@/lib/db/usersDb";
import { DEFAULT_ADMIN_USER } from "@/lib/auth/constants";
import { hashPassword } from "@/lib/auth/password";

async function adminUserId(): Promise<string> {
  await getOrdersSql();
  const user = await findUserByUsername(DEFAULT_ADMIN_USER);
  if (!user) throw new Error("default admin missing");
  return user.id;
}
import { getExchangeAdapter } from "@/lib/exchange/adapter";
import { EXCHANGE_CATALOG } from "@/lib/exchange/providers";
import { ensureExchangeAdapters } from "@/lib/exchange/registerAdapters";
import { formatSlippageSelection, getSlippageUnitSize, slipPrice, slipQuote } from "@/lib/exchange/slippage";
import { normalizeExchangeBaseUrl, toExchangeSymbol } from "@/lib/exchange/symbols";
import { DENIED_ENDPOINTS, ENDPOINTS } from "@/lib/exchange/waveXOneEndpoints";
import {
  getEndpointSpec,
  isValidWaveXOneFingerprint,
  waveOrderType,
  waveXOneTradingUrl,
} from "@/lib/exchange/wavexone";

describe("exchange slippage and symbols", () => {
  it("adds slippage on buys and subtracts it on sells, including negative pips", () => {
    expect(slipPrice(50000, "buy", 10, 0.1)).toBe(50001);
    expect(slipPrice(50000, "sell", 10, 0.1)).toBe(49999);
    expect(slipPrice(50000, "buy", -1, 0.1)).toBe(49999.9);
    expect(slipPrice(50000, "sell", -1, 0.1)).toBe(50000.1);
    expect(slipQuote("buy", 49999, 50000, 49999.5, 10, 0.1)).toEqual({
      bid: 50000,
      ask: 50001,
      lastPrice: 50000.5,
    });
  });

  it("treats one pip as ten points and labels the selected unit", () => {
    expect(getSlippageUnitSize("pips", 0.1)).toBe(0.1);
    expect(getSlippageUnitSize("points", 0.1)).toBe(0.01);
    expect(slipPrice(50000, "buy", 10, getSlippageUnitSize("points", 0.1))).toBe(50000.1);
    expect(formatSlippageSelection(10, "pips")).toBe("Pips selected +10");
    expect(formatSlippageSelection(-1, "points")).toBe("Points selected −1");
  });

  it("maps platform symbols onto Wave X One names and keeps the trading host", () => {
    expect(toExchangeSymbol("BTCUSDT")).toBe("X:BTCUSD");
    expect(toExchangeSymbol("X:BTCUSD")).toBe("X:BTCUSD");
    expect(normalizeExchangeBaseUrl("https://trade.wavexone.com/trade/placeorder.php")).toBe(
      "https://trade.wavexone.com"
    );
  });
});

describe("Wave X One trading URLs", () => {
  it("builds place-order calls as /trade/placeorder.php with query params", () => {
    const spec = getEndpointSpec("placeOrder");
    const url = waveXOneTradingUrl("https://trade.wavexone.com", spec, {
      type: "market",
      bs: "buy",
      lot: "0.1",
      sl: "0",
      target: "0",
      symbol: "X:BTCUSD",
      token: "demo-token",
      fingerprint: "abc_1",
      clicked: "yes",
    });
    const parsed = new URL(url);
    expect(parsed.origin).toBe("https://trade.wavexone.com");
    expect(parsed.pathname).toBe("/trade/placeorder.php");
    expect(parsed.searchParams.get("type")).toBe("market");
    expect(parsed.searchParams.get("bs")).toBe("buy");
    expect(parsed.searchParams.get("symbol")).toBe("X:BTCUSD");
    expect(parsed.searchParams.get("clicked")).toBe("yes");
    expect(waveOrderType("market", "Market Buy")).toBe("market");
    expect(waveOrderType("pending", "Buy Stop")).toBe("stop");
    expect(waveOrderType("pending", "Sell Limit")).toBe("limit");
  });

  it("sends account, fingerprint, and ticket reads to the live Wave X One paths", () => {
    expect(new URL(waveXOneTradingUrl("https://trade.wavexone.com", getEndpointSpec("accountList"), { token: "demo" })).pathname).toBe(
      "/dashboard/api/accountList.php"
    );
    expect(
      new URL(
        waveXOneTradingUrl("https://trade.wavexone.com", getEndpointSpec("createFingerprint"), {
          token: "demo",
          account_id: "1",
        })
      ).pathname
    ).toBe("/dashboard/api/create_fingerprint.php");
    expect(new URL(waveXOneTradingUrl("https://trade.wavexone.com", getEndpointSpec("orders"), { token: "demo" })).pathname).toBe(
      "/book/orders.php"
    );
    expect(
      new URL(waveXOneTradingUrl("https://trade.wavexone.com", getEndpointSpec("closePosition"), { token: "demo", id: "11" }))
        .pathname
    ).toBe("/book/squareoff.php");
  });

  it("accepts only issued Wave X One fingerprints", () => {
    expect(isValidWaveXOneFingerprint("aabbccdd_1")).toBe(true);
    expect(isValidWaveXOneFingerprint("abc_1")).toBe(false);
    expect(isValidWaveXOneFingerprint("not-a-fingerprint")).toBe(false);
    expect(isValidWaveXOneFingerprint("")).toBe(false);
  });

  it("keeps denied and later-phase endpoints out of the live adapter", () => {
    expect(DENIED_ENDPOINTS.swapFunctionality).toMatch(/Blocked/);
    expect(Object.values(ENDPOINTS).every((spec) => !(spec.name in DENIED_ENDPOINTS))).toBe(true);
    expect(() => getEndpointSpec("register")).toThrow(/not enabled/);
  });
});

describe("sqlite exchange accounts", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oft-accounts-"));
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

  it("stores URL, token, and slippage, and returns only a masked token hint", async () => {
    const userId = await adminUserId();
    const exchange = await createExchange(userId, {
      provider: "wavexone",
      name: "Wave X One",
      baseUrl: "https://trade.wavexone.com/trade",
    });
    const created = await createExchangeAccount(userId, {
      exchangeId: exchange.id,
      name: "Wave demo",
      baseUrl: exchange.baseUrl,
      token: "secret-token-1234",
      slippagePips: 10,
      slippageUnit: "points",
      active: true,
    });
    expect(created.exchangeId).toBe(exchange.id);
    expect(created.baseUrl).toBe("https://trade.wavexone.com");
    expect(created.slippagePips).toBe(10);
    expect(created.slippageUnit).toBe("points");
    expect((await listExchanges(userId)).some((row) => row.id === exchange.id)).toBe(true);

    const listed = await listExchangeAccounts(userId);
    expect(listed).toHaveLength(1);
    const publicAccount = toPublicAccount(listed[0]!);
    expect(publicAccount.tokenHint).toBe(maskToken("secret-token-1234"));
    expect(publicAccount).not.toHaveProperty("token");
    expect(JSON.stringify(publicAccount)).not.toContain("secret-token-1234");

    const updated = await updateExchangeAccount(userId, created.id, {
      baseUrl: created.baseUrl,
      slippagePips: -1,
      slippageUnit: "pips",
      token: "",
    });
    expect(updated.token).toBe("secret-token-1234");
    expect(updated.slippagePips).toBe(-1);
    expect(updated.slippageUnit).toBe("pips");

    await clearActiveExchangeAccounts(userId);
    expect(await getActiveExchangeAccount(userId)).toBeNull();
  });

  it("keeps a catalog and adapters so more exchanges can be added later", async () => {
    expect(EXCHANGE_CATALOG.map((provider) => provider.id)).toEqual(["wavexone", "custom"]);
    ensureExchangeAdapters();
    expect(getExchangeAdapter("wavexone").mapSymbol("BTCUSDT")).toBe("X:BTCUSD");
    const custom = await createExchange(await adminUserId(), {
      provider: "custom",
      name: "Paper venue",
      baseUrl: "https://example.com",
    });
    expect(custom.provider).toBe("custom");
    expect(getExchangeAdapter("custom").mapSymbol("BTCUSDT")).toBe("BTCUSDT");
  });

  it("keeps each user's exchanges and default account separate", async () => {
    const adminId = await adminUserId();
    const other = await createUser({
      username: `acct-${Date.now()}`,
      passwordHash: await hashPassword("password1"),
      role: "user",
    });
    const adminExchange = await createExchange(adminId, {
      provider: "wavexone",
      name: "Admin Wave",
      baseUrl: "https://trade.wavexone.com",
    });
    await createExchangeAccount(adminId, {
      exchangeId: adminExchange.id,
      name: "Admin live",
      baseUrl: adminExchange.baseUrl,
      token: "admin-token-9999",
      active: true,
    });
    expect(await listExchangeAccounts(other.id)).toHaveLength(0);
    expect(await getActiveExchangeAccount(other.id)).toBeNull();
    expect((await listExchanges(other.id)).some((row) => row.id === adminExchange.id)).toBe(false);
    expect(await getActiveExchangeAccount(adminId)).not.toBeNull();
  });
});
