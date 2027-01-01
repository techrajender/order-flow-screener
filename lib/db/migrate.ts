import fs from "node:fs";
import path from "node:path";
import { ordersDbDriver, type OrdersDbDriver } from "@/lib/db/driver";
import { createPostgresClient } from "@/lib/db/postgresClient";
import { createSqliteClient, openSqliteDatabase, ordersSqlitePath } from "@/lib/db/sqliteClient";
import type { SqlClient } from "@/lib/db/sqlClient";

export function migrationsDir(driver: OrdersDbDriver = ordersDbDriver()): string {
  return path.join(process.cwd(), "lib", "db", "migrations", driver);
}

export function listMigrationFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith(".sql"))
    .sort();
}

export async function openOrdersClient(): Promise<SqlClient> {
  if (ordersDbDriver() === "postgres") return createPostgresClient();
  return createSqliteClient(openSqliteDatabase());
}

/** Apply pending SQL files in name order and record each one in schema_migrations. */
export async function migrateOrdersDb(client: SqlClient, dir = migrationsDir(client.driver)): Promise<string[]> {
  await client.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at BIGINT NOT NULL
    );
  `);

  const applied = new Set((await client.all<{ id: string }>("SELECT id FROM schema_migrations")).map((row) => row.id));
  const ran: string[] = [];

  for (const file of listMigrationFiles(dir)) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), "utf8");
    await client.transaction(async (tx) => {
      await tx.exec(sql);
      await tx.run("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)", [file, Date.now()]);
    });
    ran.push(file);
  }

  return ran;
}

export async function appliedMigrations(client: SqlClient): Promise<string[]> {
  await migrateOrdersDb(client);
  return (await client.all<{ id: string }>("SELECT id FROM schema_migrations ORDER BY id")).map((row) => row.id);
}

export function describeOrdersDb(): string {
  return ordersDbDriver() === "postgres" ? "postgres" : ordersSqlitePath();
}
