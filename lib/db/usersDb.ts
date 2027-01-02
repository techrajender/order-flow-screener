import { randomBytes } from "node:crypto";
import { adminPassword, adminUsername } from "@/lib/auth/constants";
import { USERS_PAGE_SIZE, type ManagedUser, type ManagedUserPage } from "@/lib/auth/managedUser";
import { hashPassword } from "@/lib/auth/password";
import { ALL_STRATEGY_IDS, sanitizeStrategyIds } from "@/lib/auth/strategyAccess";
import type { SqlClient } from "@/lib/db/sqlClient";

export type UserRole = "superadmin" | "user";

export interface AuthUser {
  id: string;
  username: string;
  role: UserRole;
}

export interface AuthProfile extends AuthUser {
  createdAt: number;
}

export interface TerminalLockState {
  hasPin: boolean;
  lockedAt: number | null;
}

interface UserRow {
  id: string;
  username: string;
  password_hash: string;
  role: UserRole;
  active: number | string;
}

async function db(client?: SqlClient): Promise<SqlClient> {
  if (client) return client;
  const { getOrdersSql } = await import("@/lib/db/ordersDb");
  return getOrdersSql();
}

function asUser(row: Pick<UserRow, "id" | "username" | "role">): AuthUser {
  return { id: row.id, username: row.username, role: row.role };
}

export async function countUsers(client?: SqlClient): Promise<number> {
  const handle = await db(client);
  const row = await handle.get<{ count: number | string }>("SELECT COUNT(*) AS count FROM users");
  return Number(row?.count ?? 0);
}

export async function findUserByUsername(username: string, client?: SqlClient): Promise<UserRow | undefined> {
  const handle = await db(client);
  return handle.get<UserRow>("SELECT id, username, password_hash, role, active FROM users WHERE username = ?", [username]);
}

export async function findUserById(id: string, client?: SqlClient): Promise<AuthUser | undefined> {
  const handle = await db(client);
  const row = await handle.get<Pick<UserRow, "id" | "username" | "role">>(
    "SELECT id, username, role FROM users WHERE id = ?",
    [id]
  );
  return row ? asUser(row) : undefined;
}

export async function findUserProfile(id: string, client?: SqlClient): Promise<AuthProfile | undefined> {
  const handle = await db(client);
  const row = await handle.get<Pick<UserRow, "id" | "username" | "role"> & { created_at: number | string }>(
    "SELECT id, username, role, created_at FROM users WHERE id = ?",
    [id]
  );
  if (!row) return undefined;
  return { ...asUser(row), createdAt: Number(row.created_at) };
}

export async function updateUserPassword(id: string, passwordHash: string, client?: SqlClient): Promise<void> {
  const handle = await db(client);
  await handle.run("UPDATE users SET password_hash = ? WHERE id = ?", [passwordHash, id]);
}

export async function deleteOtherSessions(userId: string, keepTokenHash: string, client?: SqlClient): Promise<void> {
  const handle = await db(client);
  await handle.run("DELETE FROM sessions WHERE user_id = ? AND id != ?", [userId, keepTokenHash]);
}

/** Sign the user out everywhere. */
export async function deleteUserSessions(userId: string, client?: SqlClient): Promise<void> {
  const handle = await db(client);
  await handle.run("DELETE FROM sessions WHERE user_id = ?", [userId]);
}

export async function setUserActive(userId: string, active: boolean, client?: SqlClient): Promise<void> {
  const handle = await db(client);
  await handle.run("UPDATE users SET active = ? WHERE id = ?", [active ? 1 : 0, userId]);
}

/** Remove the PIN, which also ends any terminal lock that needed it. */
export async function clearUserPin(userId: string, client?: SqlClient): Promise<void> {
  const handle = await db(client);
  await handle.run("UPDATE users SET pin_hash = NULL, locked_at = NULL WHERE id = ?", [userId]);
}

export async function createUser(
  input: { username: string; passwordHash: string; role: UserRole },
  client?: SqlClient
): Promise<AuthUser> {
  const handle = await db(client);
  const id = `usr_${randomBytes(8).toString("hex")}`;
  await handle.run("INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)", [
    id,
    input.username,
    input.passwordHash,
    input.role,
    Date.now(),
  ]);
  return { id, username: input.username, role: input.role };
}

export async function usernameTaken(username: string, client?: SqlClient, exceptId = ""): Promise<boolean> {
  const handle = await db(client);
  return Boolean(await handle.get<{ id: string }>("SELECT id FROM users WHERE LOWER(username) = ? AND id <> ?", [
    username.toLowerCase(),
    exceptId,
  ]));
}

/** Strategies this user may use. Super admins have all of them. */
export async function findUserStrategies(user: Pick<AuthUser, "id" | "role">, client?: SqlClient): Promise<string[]> {
  if (user.role === "superadmin") return [...ALL_STRATEGY_IDS];
  const handle = await db(client);
  const rows = await handle.all<{ strategy_id: string }>("SELECT strategy_id FROM user_strategies WHERE user_id = ?", [user.id]);
  return sanitizeStrategyIds(rows.map((row) => row.strategy_id));
}

async function replaceUserStrategies(tx: SqlClient, userId: string, strategies: string[]): Promise<void> {
  await tx.run("DELETE FROM user_strategies WHERE user_id = ?", [userId]);
  for (const strategyId of strategies) {
    await tx.run("INSERT INTO user_strategies (user_id, strategy_id, assigned_at) VALUES (?, ?, ?)", [userId, strategyId, Date.now()]);
  }
}

export async function setUserStrategies(userId: string, strategies: string[], client?: SqlClient): Promise<void> {
  const handle = await db(client);
  await handle.transaction((tx) => replaceUserStrategies(tx, userId, strategies));
}

/** Create a normal user together with their assigned strategies. */
export async function createUserWithStrategies(
  input: { username: string; email?: string | null; passwordHash: string; strategies: string[] },
  client?: SqlClient
): Promise<ManagedUser> {
  const handle = await db(client);
  return handle.transaction(async (tx) => {
    const user = await createUser({ username: input.username, passwordHash: input.passwordHash, role: "user" }, tx);
    if (input.email) await tx.run("UPDATE users SET email = ? WHERE id = ?", [input.email, user.id]);
    await replaceUserStrategies(tx, user.id, input.strategies);
    return {
      ...user,
      email: input.email ?? null,
      createdAt: Date.now(),
      active: true,
      signedIn: false,
      hasPin: false,
      locked: false,
      strategies: input.strategies,
    };
  });
}

type ManagedRow = Pick<UserRow, "id" | "username" | "role" | "active"> & {
  email: string | null;
  created_at: number | string;
  pin_hash: string | null;
  locked_at: number | string | null;
};

const MANAGED_COLUMNS = "id, username, email, role, active, created_at, pin_hash, locked_at";

async function asManagedUsers(rows: ManagedRow[], handle: SqlClient): Promise<ManagedUser[]> {
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const marks = ids.map(() => "?").join(", ");
  const assigned = await handle.all<{ user_id: string; strategy_id: string }>(
    `SELECT user_id, strategy_id FROM user_strategies WHERE user_id IN (${marks})`,
    ids
  );
  const sessions = await handle.all<{ user_id: string }>(
    `SELECT DISTINCT user_id FROM sessions WHERE expires_at > ? AND user_id IN (${marks})`,
    [Date.now(), ...ids]
  );
  const signedIn = new Set(sessions.map((row) => row.user_id));
  return rows.map((row) => ({
    ...asUser(row),
    email: row.email || null,
    createdAt: Number(row.created_at),
    active: Number(row.active) === 1,
    signedIn: signedIn.has(row.id),
    hasPin: Boolean(row.pin_hash),
    locked: Boolean(row.pin_hash) && asLockedAt(row.locked_at) !== null,
    strategies:
      row.role === "superadmin"
        ? [...ALL_STRATEGY_IDS]
        : sanitizeStrategyIds(assigned.filter((item) => item.user_id === row.id).map((item) => item.strategy_id)),
  }));
}

export async function findManagedUser(id: string, client?: SqlClient): Promise<ManagedUser | undefined> {
  const handle = await db(client);
  const rows = await handle.all<ManagedRow>(`SELECT ${MANAGED_COLUMNS} FROM users WHERE id = ?`, [id]);
  return (await asManagedUsers(rows, handle))[0];
}

/** One page of users, oldest first. A page past the end returns the last page. */
export async function listUsers(
  input: { page?: number; pageSize?: number; search?: string } = {},
  client?: SqlClient
): Promise<ManagedUserPage> {
  const handle = await db(client);
  const size = input.pageSize ?? USERS_PAGE_SIZE;
  // "!" escapes the wildcards, so a search for "a_b" matches only that text.
  const match = `%${(input.search ?? "").trim().toLowerCase().replace(/[!%_]/g, "!$&")}%`;
  const where = "WHERE (LOWER(username) LIKE ? ESCAPE '!' OR LOWER(COALESCE(email, '')) LIKE ? ESCAPE '!')";
  const count = async (sql: string, params: unknown[] = []) =>
    Number((await handle.get<{ count: number | string }>(sql, params))?.count ?? 0);

  const total = await count(`SELECT COUNT(*) AS count FROM users ${where}`, [match, match]);
  const page = Math.min(Math.max(1, Math.floor(input.page ?? 1)), Math.max(1, Math.ceil(total / size)));
  const rows = await handle.all<ManagedRow>(
    `SELECT ${MANAGED_COLUMNS} FROM users ${where} ORDER BY created_at ASC, id ASC LIMIT ? OFFSET ?`,
    [match, match, size, (page - 1) * size]
  );
  return {
    users: await asManagedUsers(rows, handle),
    page,
    total,
    counts: {
      users: await count("SELECT COUNT(*) AS count FROM users WHERE role = 'user'"),
      active: await count("SELECT COUNT(*) AS count FROM users WHERE role = 'user' AND active = 1"),
      withoutStrategies: await count(
        "SELECT COUNT(*) AS count FROM users WHERE role = 'user' AND id NOT IN (SELECT user_id FROM user_strategies)"
      ),
    },
  };
}

export async function emailTaken(email: string, client?: SqlClient, exceptId = ""): Promise<boolean> {
  const handle = await db(client);
  return Boolean(
    await handle.get<{ id: string }>("SELECT id FROM users WHERE LOWER(email) = ? AND id <> ?", [email.toLowerCase(), exceptId])
  );
}

export async function updateUserDetails(
  userId: string,
  details: { username: string; email: string | null },
  client?: SqlClient
): Promise<void> {
  const handle = await db(client);
  await handle.run("UPDATE users SET username = ?, email = ? WHERE id = ?", [details.username, details.email, userId]);
}

/** Delete a user with their sessions, strategies, settings and saved exchange keys. Trade records stay in the database. */
export async function deleteUser(userId: string, client?: SqlClient): Promise<void> {
  const handle = await db(client);
  await handle.transaction(async (tx) => {
    for (const table of [
      "sessions",
      "user_strategies",
      "user_preferences",
      "order_settings",
      "exchange_order_links",
      "exchange_accounts",
      "exchanges",
    ]) {
      await tx.run(`DELETE FROM ${table} WHERE user_id = ?`, [userId]);
    }
    await tx.run("DELETE FROM users WHERE id = ?", [userId]);
  });
}

/** Create the default super admin when the users table is empty. */
export async function ensureDefaultAdmin(client?: SqlClient): Promise<AuthUser | null> {
  const handle = await db(client);
  if ((await countUsers(handle)) > 0) return null;
  try {
    return await createUser(
      {
        username: adminUsername(),
        passwordHash: await hashPassword(adminPassword()),
        role: "superadmin",
      },
      handle
    );
  } catch {
    // Another request may have inserted the same default admin.
    return null;
  }
}

export async function createSession(userId: string, tokenHash: string, expiresAt: number, client?: SqlClient): Promise<void> {
  const handle = await db(client);
  await handle.run("DELETE FROM sessions WHERE expires_at <= ?", [Date.now()]);
  await handle.run("INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)", [
    tokenHash,
    userId,
    expiresAt,
    Date.now(),
  ]);
}

export async function findSessionUser(tokenHash: string, client?: SqlClient): Promise<AuthUser | undefined> {
  const handle = await db(client);
  const row = await handle.get<Pick<UserRow, "id" | "username" | "role"> & { expires_at: number | string }>(
    `SELECT users.id, users.username, users.role, sessions.expires_at
     FROM sessions
     JOIN users ON users.id = sessions.user_id
     WHERE sessions.id = ? AND users.active = 1`,
    [tokenHash]
  );
  if (!row) return undefined;
  if (Number(row.expires_at) <= Date.now()) {
    await handle.run("DELETE FROM sessions WHERE id = ?", [tokenHash]);
    return undefined;
  }
  return asUser(row);
}

export async function deleteSession(tokenHash: string, client?: SqlClient): Promise<void> {
  const handle = await db(client);
  await handle.run("DELETE FROM sessions WHERE id = ?", [tokenHash]);
}

function asLockedAt(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const next = Number(value);
  return Number.isFinite(next) && next > 0 ? next : null;
}

export async function findTerminalLock(userId: string, client?: SqlClient): Promise<TerminalLockState> {
  const handle = await db(client);
  const row = await handle.get<{ pin_hash: string | null; locked_at: number | string | null }>(
    "SELECT pin_hash, locked_at FROM users WHERE id = ?",
    [userId]
  );
  const hasPin = Boolean(row?.pin_hash);
  return {
    hasPin,
    lockedAt: hasPin ? asLockedAt(row?.locked_at) : null,
  };
}

export async function findUserPinHash(userId: string, client?: SqlClient): Promise<string | null> {
  const handle = await db(client);
  const row = await handle.get<{ pin_hash: string | null }>("SELECT pin_hash FROM users WHERE id = ?", [userId]);
  return row?.pin_hash || null;
}

export async function setUserPinHash(userId: string, pinHash: string, client?: SqlClient): Promise<void> {
  const handle = await db(client);
  await handle.run("UPDATE users SET pin_hash = ? WHERE id = ?", [pinHash, userId]);
}

/** Start a lock, keeping the original timestamp if the terminal is already locked. */
export async function lockTerminal(userId: string, lockedAt: number, client?: SqlClient): Promise<number> {
  const handle = await db(client);
  const current = await findTerminalLock(userId, handle);
  if (!current.hasPin) throw new Error("Set a PIN in account settings first");
  if (current.lockedAt) return current.lockedAt;
  await handle.run("UPDATE users SET locked_at = ? WHERE id = ?", [lockedAt, userId]);
  return lockedAt;
}

export async function unlockTerminal(userId: string, client?: SqlClient): Promise<void> {
  const handle = await db(client);
  await handle.run("UPDATE users SET locked_at = NULL WHERE id = ?", [userId]);
}
