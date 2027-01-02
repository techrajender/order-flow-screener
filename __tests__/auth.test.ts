import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DEFAULT_ADMIN_PASSWORD, DEFAULT_ADMIN_USER } from "@/lib/auth/constants";
import { formatLockDuration } from "@/lib/auth/lockDuration";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { generatePin, isValidPin } from "@/lib/auth/pin";
import { hashSessionToken, newSessionToken } from "@/lib/auth/token";
import { migrateOrdersDb } from "@/lib/db/migrate";
import { createSqliteClient, openSqliteDatabase } from "@/lib/db/sqliteClient";
import { decryptRememberedLogin, encryptRememberedLogin } from "@/lib/auth/rememberedLogin";
import {
  countUsers,
  createSession,
  ensureDefaultAdmin,
  findSessionUser,
  findTerminalLock,
  findUserByUsername,
  findUserPinHash,
  findUserProfile,
  lockTerminal,
  setUserPinHash,
  unlockTerminal,
  updateUserPassword,
} from "@/lib/db/usersDb";

describe("password hashing", () => {
  it("hashes and verifies a password", async () => {
    const stored = await hashPassword("rapox-admin");
    expect(stored.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("rapox-admin", stored)).toBe(true);
    expect(await verifyPassword("wrong", stored)).toBe(false);
  });
});

describe("terminal lock helpers", () => {
  it("formats elapsed lock time as HH:MM:SS", () => {
    expect(formatLockDuration(0)).toBe("00:00:00");
    expect(formatLockDuration(24 * 60 * 1000 + 36 * 1000)).toBe("00:24:36");
    expect(formatLockDuration(2 * 3600 * 1000 + 3 * 60 * 1000 + 4 * 1000)).toBe("02:03:04");
  });

  it("generates a 6-digit PIN", () => {
    const pin = generatePin();
    expect(isValidPin(pin)).toBe(true);
    expect(isValidPin("12ab56")).toBe(false);
  });
});

describe("remembered login encryption", () => {
  it("encrypts and decrypts a username and password", async () => {
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const stored = await encryptRememberedLogin(key, { username: "admin", password: "rapox-admin" });
    expect(stored.data.includes("rapox-admin")).toBe(false);
    expect(await decryptRememberedLogin(key, stored)).toEqual({ username: "admin", password: "rapox-admin" });
  });
});

describe("sqlite users and default super admin", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oft-auth-"));
  const dbPath = path.join(dir, "orders.sqlite");
  const client = createSqliteClient(openSqliteDatabase(dbPath));

  beforeAll(async () => {
    await migrateOrdersDb(client, path.join(process.cwd(), "lib", "db", "migrations", "sqlite"));
  });

  afterAll(() => {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows can keep the SQLite file locked until the process exits.
    }
  });

  it("seeds the default super admin once", async () => {
    expect(await countUsers(client)).toBe(0);
    const created = await ensureDefaultAdmin(client);
    expect(created?.username).toBe(DEFAULT_ADMIN_USER);
    expect(created?.role).toBe("superadmin");
    expect(await countUsers(client)).toBe(1);
    expect(await ensureDefaultAdmin(client)).toBeNull();
    expect(await countUsers(client)).toBe(1);

    const row = await findUserByUsername(DEFAULT_ADMIN_USER, client);
    expect(row).toBeDefined();
    expect(await verifyPassword(DEFAULT_ADMIN_PASSWORD, row!.password_hash)).toBe(true);
  });

  it("stores a hashed session and resolves the signed-in user", async () => {
    const user = await findUserByUsername(DEFAULT_ADMIN_USER, client);
    expect(user).toBeDefined();
    const token = newSessionToken();
    await createSession(user!.id, hashSessionToken(token), Date.now() + 60_000, client);
    const sessionUser = await findSessionUser(hashSessionToken(token), client);
    expect(sessionUser).toEqual({ id: user!.id, username: DEFAULT_ADMIN_USER, role: "superadmin" });
  });

  it("updates the stored password hash", async () => {
    const user = await findUserByUsername(DEFAULT_ADMIN_USER, client);
    expect(user).toBeDefined();
    const profile = await findUserProfile(user!.id, client);
    expect(profile?.username).toBe(DEFAULT_ADMIN_USER);
    expect(profile?.createdAt).toBeGreaterThan(0);

    await updateUserPassword(user!.id, await hashPassword("rapox-admin-2"), client);
    const updated = await findUserByUsername(DEFAULT_ADMIN_USER, client);
    expect(await verifyPassword("rapox-admin-2", updated!.password_hash)).toBe(true);
    expect(await verifyPassword(DEFAULT_ADMIN_PASSWORD, updated!.password_hash)).toBe(false);

    await updateUserPassword(user!.id, await hashPassword(DEFAULT_ADMIN_PASSWORD), client);
  });

  it("stores a hashed PIN and keeps the lock timestamp across reads", async () => {
    const user = await findUserByUsername(DEFAULT_ADMIN_USER, client);
    expect(user).toBeDefined();
    expect(await findTerminalLock(user!.id, client)).toEqual({ hasPin: false, lockedAt: null });
    await expect(lockTerminal(user!.id, 1_704_000_000_000, client)).rejects.toThrow("Set a PIN in account settings first");

    const pin = "246810";
    await setUserPinHash(user!.id, await hashPassword(pin), client);
    const stored = await findUserPinHash(user!.id, client);
    expect(stored).toBeTruthy();
    expect(await verifyPassword(pin, stored!)).toBe(true);

    const lockedAt = 1_704_000_000_000;
    expect(await lockTerminal(user!.id, lockedAt, client)).toBe(lockedAt);
    expect(await lockTerminal(user!.id, lockedAt + 5_000, client)).toBe(lockedAt);
    expect(await findTerminalLock(user!.id, client)).toEqual({ hasPin: true, lockedAt });

    await unlockTerminal(user!.id, client);
    expect(await findTerminalLock(user!.id, client)).toEqual({ hasPin: true, lockedAt: null });
  });
});
