import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { hashPassword } from "@/lib/auth/password";
import { DEFAULT_ADMIN_USER } from "@/lib/auth/constants";
import { getOrdersSql } from "@/lib/db/ordersDb";
import { readUserPreferences, writeUserPreferences } from "@/lib/db/userPreferencesDb";
import { createUser, findUserByUsername } from "@/lib/db/usersDb";

describe("user preferences", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oft-prefs-"));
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

  it("stores chart settings per signed-in user", async () => {
    await getOrdersSql();
    const admin = await findUserByUsername(DEFAULT_ADMIN_USER);
    if (!admin) throw new Error("default admin missing");
    const other = await createUser({
      username: `prefs-${Date.now()}`,
      passwordHash: await hashPassword("password1"),
      role: "user",
    });

    await writeUserPreferences(admin.id, {
      ui: { theme: "dark" },
      layouts: { mode: "classic" },
      alerts: { settings: { notifications: false } },
      strategy: { settings: { enabled: false, qty: 0.02 } },
    });
    await writeUserPreferences(other.id, {
      ui: { theme: "light" },
      layouts: { mode: "grid" },
      alerts: { settings: { notifications: true } },
      strategy: { settings: { enabled: true, qty: 0.05 } },
    });

    const adminPrefs = await readUserPreferences(admin.id);
    const otherPrefs = await readUserPreferences(other.id);
    expect(adminPrefs.empty).toBe(false);
    expect(adminPrefs.ui.theme).toBe("dark");
    expect(otherPrefs.ui.theme).toBe("light");
    expect(otherPrefs.layouts.mode).toBe("grid");
    expect((adminPrefs.alerts.settings as { notifications?: boolean } | undefined)?.notifications).toBe(false);
    expect((otherPrefs.alerts.settings as { notifications?: boolean } | undefined)?.notifications).toBe(true);
    expect((adminPrefs.strategy.settings as { qty?: number } | undefined)?.qty).toBe(0.02);
    expect((otherPrefs.strategy.settings as { enabled?: boolean } | undefined)?.enabled).toBe(true);
  });
});
