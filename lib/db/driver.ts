export type OrdersDbDriver = "sqlite" | "postgres";

/** Default is SQLite. Set ORDERS_DB=postgres to use PostgreSQL. */
export function ordersDbDriver(): OrdersDbDriver {
  const flag = (process.env.ORDERS_DB || process.env.ORDERS_DB_DRIVER || "sqlite").trim().toLowerCase();
  if (flag === "postgres" || flag === "postgresql" || flag === "pg") return "postgres";
  return "sqlite";
}

export function postgresUrl(): string {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.ORDERS_DATABASE_URL || "";
  if (!url) {
    throw new Error("ORDERS_DB=postgres requires DATABASE_URL, POSTGRES_URL, or ORDERS_DATABASE_URL");
  }
  return url;
}
