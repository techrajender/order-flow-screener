import { Pool, type PoolClient } from "pg";
import { postgresUrl } from "@/lib/db/driver";
import { toPostgresPlaceholders, type SqlClient } from "@/lib/db/sqlClient";

const globalForPg = globalThis as { ordersPgPool?: Pool; ordersPgUrl?: string };

export function getPostgresPool(): Pool {
  const url = postgresUrl();
  if (!globalForPg.ordersPgPool || globalForPg.ordersPgUrl !== url) {
    void globalForPg.ordersPgPool?.end();
    globalForPg.ordersPgPool = new Pool({
      connectionString: url,
      max: Math.max(2, Number(process.env.PG_POOL_MAX) || 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
    globalForPg.ordersPgUrl = url;
  }
  return globalForPg.ordersPgPool;
}

function clientFromQuery(query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>): SqlClient {
  const client: SqlClient = {
    driver: "postgres",
    async exec(sql) {
      await query(sql);
    },
    async run(sql, params = []) {
      await query(toPostgresPlaceholders(sql), params);
    },
    async get<T>(sql: string, params: unknown[] = []) {
      const result = await query(toPostgresPlaceholders(sql), params);
      return result.rows[0] as T | undefined;
    },
    async all<T>(sql: string, params: unknown[] = []) {
      const result = await query(toPostgresPlaceholders(sql), params);
      return result.rows as T[];
    },
    async transaction<T>(fn: (tx: SqlClient) => Promise<T>) {
      return fn(client);
    },
  };
  return client;
}

export function createPostgresClient(pool = getPostgresPool()): SqlClient {
  const client = clientFromQuery(async (sql, params) => pool.query(sql, params));
  client.transaction = async <T>(fn: (tx: SqlClient) => Promise<T>) => {
    const connection: PoolClient = await pool.connect();
    try {
      await connection.query("BEGIN");
      const tx = clientFromQuery(async (sql, params) => connection.query(sql, params));
      const result = await fn(tx);
      await connection.query("COMMIT");
      return result;
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  };
  return client;
}
