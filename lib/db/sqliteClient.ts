import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { SqlClient } from "@/lib/db/sqlClient";

export function ordersSqlitePath(): string {
  return process.env.ORDERS_DB_PATH || path.join(process.cwd(), "data", "orders.sqlite");
}

export function openSqliteDatabase(dbPath = ordersSqlitePath()): DatabaseSync {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  return db;
}

export function createSqliteClient(db: DatabaseSync): SqlClient {
  const client: SqlClient = {
    driver: "sqlite",
    async exec(sql) {
      db.exec(sql);
    },
    async run(sql, params = []) {
      db.prepare(sql).run(...params);
    },
    async get<T>(sql: string, params: unknown[] = []) {
      return db.prepare(sql).get(...params) as T | undefined;
    },
    async all<T>(sql: string, params: unknown[] = []) {
      return db.prepare(sql).all(...params) as T[];
    },
    async transaction<T>(fn: (tx: SqlClient) => Promise<T>) {
      db.exec("BEGIN");
      try {
        const result = await fn(client);
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
  return client;
}
