import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cleanEmail, cleanUsername } from "@/lib/auth/managedUser";
import { ALL_STRATEGY_IDS, limitStrategyPreferences, sanitizeStrategyIds } from "@/lib/auth/strategyAccess";
import { listMigrationFiles, migrateOrdersDb } from "@/lib/db/migrate";
import { createPostgresClient } from "@/lib/db/postgresClient";
import type { SqlClient } from "@/lib/db/sqlClient";
import { createSqliteClient, openSqliteDatabase } from "@/lib/db/sqliteClient";
import {
  clearUserPin,
  createSession,
  createUser,
  createUserWithStrategies,
  deleteUser,
  emailTaken,
  findManagedUser,
  findSessionUser,
  findUserByUsername,
  findUserStrategies,
  listUsers,
  lockTerminal,
  setUserActive,
  setUserPinHash,
  setUserStrategies,
  updateUserDetails,
  usernameTaken,
} from "@/lib/db/usersDb";
import { STRATEGY_CATALOG } from "@/lib/engine/strategyProfiles";

const root = path.join(process.cwd(), "lib", "db", "migrations");
const MIGRATION = "015_user_strategies.sql";

function strategyAccessSuite(driver: "sqlite" | "postgres", open: (dir: string) => SqlClient | Promise<SqlClient>) {
  describe(`strategy assignments on ${driver}`, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oft-access-"));
    let client: SqlClient;

    beforeAll(async () => {
      client = await open(dir);
    });

    afterAll(() => {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // Windows can keep the SQLite file locked until the process exits.
      }
    });

    it("keeps every strategy for users created before the migration", async () => {
      const before = path.join(dir, "before");
      fs.mkdirSync(before);
      for (const file of listMigrationFiles(path.join(root, driver)).filter((name) => name < MIGRATION)) {
        fs.copyFileSync(path.join(root, driver, file), path.join(before, file));
      }
      await migrateOrdersDb(client, before);
      const existing = await createUser({ username: "existing", passwordHash: "x", role: "user" }, client);
      expect(await migrateOrdersDb(client, path.join(root, driver))).toContain(MIGRATION);
      expect(await migrateOrdersDb(client, path.join(root, driver))).toEqual([]);
      expect(await findUserStrategies(existing, client)).toEqual(ALL_STRATEGY_IDS);
    });

    it("assigns and unassigns per user, and always gives super admins everything", async () => {
      const admin = await createUser({ username: "boss", passwordHash: "x", role: "superadmin" }, client);
      const first = await createUserWithStrategies({ username: "First", passwordHash: "x", strategies: ["obReversal"] }, client);
      const second = await createUserWithStrategies({ username: "second", passwordHash: "x", strategies: [] }, client);
      await setUserStrategies(second.id, ["zoneRetest", "chochReversal"], client);

      expect(await findUserStrategies(first, client)).toEqual(["obReversal"]);
      expect(await findUserStrategies(second, client)).toEqual(["chochReversal", "zoneRetest"]);
      expect(await findUserStrategies(admin, client)).toEqual(ALL_STRATEGY_IDS);

      await setUserStrategies(first.id, [], client);
      expect(await findUserStrategies(first, client)).toEqual([]);
      const { users } = await listUsers({}, client);
      expect(users.find((user) => user.id === second.id)?.strategies).toEqual(["chochReversal", "zoneRetest"]);
      expect(JSON.stringify(users)).not.toContain("password");
      expect(await usernameTaken("FIRST", client)).toBe(true);
      expect(await usernameTaken("nobody", client)).toBe(false);
    });

    it("blocks the sessions of inactive users and manages their PIN", async () => {
      const user = await createUserWithStrategies({ username: "third", passwordHash: "x", strategies: [] }, client);
      const row = async () => findManagedUser(user.id, client);
      await createSession(user.id, "token-hash", Date.now() + 60_000, client);
      expect((await findSessionUser("token-hash", client))?.id).toBe(user.id);
      expect(await row()).toMatchObject({ active: true, signedIn: true, hasPin: false, locked: false });

      await setUserActive(user.id, false, client);
      expect(await findSessionUser("token-hash", client)).toBeUndefined();
      expect(Number((await findUserByUsername("third", client))?.active)).toBe(0);
      await setUserActive(user.id, true, client);

      await setUserPinHash(user.id, "pin", client);
      await lockTerminal(user.id, Date.now(), client);
      expect(await row()).toMatchObject({ active: true, hasPin: true, locked: true });
      await clearUserPin(user.id, client);
      expect(await row()).toMatchObject({ hasPin: false, locked: false });
    });

    it("pages and searches users, renames them, and deletes only that user's data", async () => {
      const ids: string[] = [];
      for (const username of ["page_1", "page_2", "pageX3"]) {
        ids.push((await createUserWithStrategies({ username, passwordHash: "x", strategies: ["zoneRetest"] }, client)).id);
      }
      const first = await listUsers({ page: 1, pageSize: 2, search: "PAGE" }, client);
      expect(first).toMatchObject({ page: 1, total: 3 });
      expect(first.users).toHaveLength(2);
      const last = await listUsers({ page: 99, pageSize: 2, search: "page" }, client);
      expect(last.page).toBe(2);
      expect(last.users).toHaveLength(1);
      expect((await listUsers({ search: "page_" }, client)).total).toBe(2);

      await updateUserDetails(ids[0], { username: "renamed", email: "one@example.com" }, client);
      expect(await findManagedUser(ids[0], client)).toMatchObject({ username: "renamed", email: "one@example.com" });
      expect((await listUsers({ search: "one@EXAMPLE" }, client)).total).toBe(1);
      expect(await emailTaken("One@example.com", client, ids[0])).toBe(false);
      expect(await emailTaken("One@example.com", client, ids[1])).toBe(true);
      await expect(updateUserDetails(ids[1], { username: "page_2", email: "ONE@example.com" }, client)).rejects.toThrow();
      expect(await usernameTaken("renamed", client, ids[0])).toBe(false);
      expect(await usernameTaken("renamed", client, ids[1])).toBe(true);

      for (const id of ids.slice(0, 2)) {
        await createSession(id, `token-${id}`, Date.now() + 60_000, client);
        await client.run(
          "INSERT INTO exchange_accounts (id, user_id, name, provider, base_url, token, created_at, updated_at) VALUES (?, ?, 'a', 'p', 'u', 'secret', 1, 1)",
          [`acc-${id}`, id]
        );
      }
      await deleteUser(ids[0], client);
      expect(await findManagedUser(ids[0], client)).toBeUndefined();
      expect(await findSessionUser(`token-${ids[0]}`, client)).toBeUndefined();
      expect(await client.all("SELECT id FROM exchange_accounts WHERE user_id = ?", [ids[0]])).toEqual([]);
      expect(await client.all("SELECT id FROM exchange_accounts WHERE user_id = ?", [ids[1]])).toHaveLength(1);
      expect(await findManagedUser(ids[1], client)).toMatchObject({ signedIn: true, strategies: ["zoneRetest"] });
    });
  });
}

strategyAccessSuite("sqlite", (dir) => createSqliteClient(openSqliteDatabase(path.join(dir, "orders.sqlite"))));

// Needs an empty throwaway database, so it only runs when one is given.
if (process.env.TEST_POSTGRES_URL) {
  strategyAccessSuite("postgres", () => {
    process.env.DATABASE_URL = process.env.TEST_POSTGRES_URL;
    return createPostgresClient();
  });
}

describe("strategy access rules", () => {
  it("cleans usernames and emails", () => {
    expect(cleanUsername(" ana.k ")).toBe("ana.k");
    expect(cleanUsername("a b")).toBeNull();
    expect(cleanEmail("  ")).toBeNull();
    expect(cleanEmail(" Ana@Example.com ")).toBe("ana@example.com");
    for (const bad of ["ana", "ana@host", "a b@example.com", "a@b@c.com"]) expect(cleanEmail(bad)).toBeUndefined();
  });

  it("lists every catalog strategy in both migrations", () => {
    for (const driver of ["sqlite", "postgres"]) {
      const sql = fs.readFileSync(path.join(root, driver, MIGRATION), "utf8");
      for (const item of STRATEGY_CATALOG) expect(sql).toContain(`'${item.id}'`);
    }
  });

  it("ignores unknown ids and turns off unassigned strategies and their copies", () => {
    expect(sanitizeStrategyIds(["zoneRetest", "nope", 4, "zoneRetest"])).toEqual(["zoneRetest"]);
    const saved = {
      globalRiskPct: 1,
      profiles: [
        { id: "obReversal", baseId: "obReversal", enabled: true, qty: 2 },
        { id: "custom-1", baseId: "chochReversal", enabled: true, qty: 3 },
      ],
    };
    expect(limitStrategyPreferences(saved, ["obReversal"])).toEqual({
      globalRiskPct: 1,
      profiles: [saved.profiles[0], { ...saved.profiles[1], enabled: false }],
    });
  });
});
