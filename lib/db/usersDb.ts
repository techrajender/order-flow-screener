import { randomBytes } from "node:crypto";
import { adminPassword, adminUsername } from "@/lib/auth/constants";
import { hashPassword } from "@/lib/auth/password";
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
  return handle.get<UserRow>("SELECT id, username, password_hash, role FROM users WHERE username = ?", [username]);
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
     WHERE sessions.id = ?`,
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
