#!/usr/bin/env node
// Apply order-ledger migrations for SQLite (default) or Postgres.
//
//   npm run db:migrate
//   ORDERS_DB=sqlite npm run db:migrate
//   ORDERS_DB=postgres DATABASE_URL=postgres://... npm run db:migrate

import { randomBytes, scryptSync } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadEnvFile(file) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) return;
  for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnvFile(".env");
loadEnvFile(".env.local");

function driver() {
  const flag = (process.env.ORDERS_DB || process.env.ORDERS_DB_DRIVER || "sqlite").trim().toLowerCase();
  if (flag === "postgres" || flag === "postgresql" || flag === "pg") return "postgres";
  return "sqlite";
}

function listMigrationFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith(".sql"))
    .sort();
}

function toPostgres(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

function adminUsername() {
  return (process.env.AUTH_ADMIN_USER || "").trim() || "admin";
}

function adminPassword() {
  return process.env.AUTH_ADMIN_PASSWORD || "rapox-admin";
}

async function migrateSqlite() {
  const dbPath = process.env.ORDERS_DB_PATH || path.join(root, "data", "orders.sqlite");
  const migrationsDir = path.join(root, "lib", "db", "migrations", "sqlite");
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);

  const applied = new Set(db.prepare("SELECT id FROM schema_migrations").all().map((row) => row.id));
  const ran = [];
  for (const file of listMigrationFiles(migrationsDir)) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    db.exec("BEGIN");
    try {
      db.exec(sql);
      db.prepare("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)").run(file, Date.now());
      db.exec("COMMIT");
      ran.push(file);
    } catch (error) {
      db.exec("ROLLBACK");
      db.close();
      throw error;
    }
  }
  const all = db.prepare("SELECT id FROM schema_migrations ORDER BY id").all().map((row) => row.id);
  const users = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'").get();
  let seeded = false;
  if (users) {
    const count = Number(db.prepare("SELECT COUNT(*) AS count FROM users").get()?.count ?? 0);
    if (count === 0) {
      db.prepare("INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)").run(
        `usr_${randomBytes(8).toString("hex")}`,
        adminUsername(),
        hashPassword(adminPassword()),
        "superadmin",
        Date.now()
      );
      seeded = true;
    }
  }
  db.close();
  return { ran, all, target: dbPath, seeded };
}

async function migratePostgres() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.ORDERS_DATABASE_URL;
  if (!url) {
    throw new Error("ORDERS_DB=postgres requires DATABASE_URL, POSTGRES_URL, or ORDERS_DATABASE_URL");
  }
  const migrationsDir = path.join(root, "lib", "db", "migrations", "postgres");
  const pool = new pg.Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at BIGINT NOT NULL
      );
    `);
    const applied = new Set((await client.query("SELECT id FROM schema_migrations")).rows.map((row) => row.id));
    const ran = [];
    for (const file of listMigrationFiles(migrationsDir)) {
      if (applied.has(file)) continue;
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(toPostgres("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)"), [file, Date.now()]);
        await client.query("COMMIT");
        ran.push(file);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }
    const all = (await client.query("SELECT id FROM schema_migrations ORDER BY id")).rows.map((row) => row.id);
    const users = await client.query("SELECT to_regclass('public.users') AS name");
    let seeded = false;
    if (users.rows[0]?.name) {
      const count = Number((await client.query("SELECT COUNT(*) AS count FROM users")).rows[0]?.count ?? 0);
      if (count === 0) {
        await client.query(
          toPostgres("INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)"),
          [`usr_${randomBytes(8).toString("hex")}`, adminUsername(), hashPassword(adminPassword()), "superadmin", Date.now()]
        );
        seeded = true;
      }
    }
    return { ran, all, target: "postgres", seeded };
  } finally {
    client.release();
    await pool.end();
  }
}

const active = driver();
const result = active === "postgres" ? await migratePostgres() : await migrateSqlite();
if (result.ran.length === 0) {
  console.log(`Orders database is up to date (${result.all.length} migrations, ${active}) → ${result.target}`);
} else {
  console.log(`Applied ${result.ran.length} migration(s) on ${active}: ${result.ran.join(", ")}`);
  console.log(`Orders database → ${result.target}`);
}
if (result.seeded) {
  console.log(`Seeded default super admin "${adminUsername()}"`);
}
