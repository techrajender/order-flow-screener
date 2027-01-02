import { connection } from "next/server";
import { ordersDbDriver } from "@/lib/db/driver";
import { getOrdersSql } from "@/lib/db/ordersDb";
import { redisPing } from "@/lib/cache/redis";

export async function GET() {
  await connection();
  const started = Date.now();
  let database: "ok" | "down" = "down";
  try {
    const db = await getOrdersSql();
    await db.get("SELECT 1 AS ok");
    database = "ok";
  } catch {
    database = "down";
  }
  const redis = await redisPing();
  const ok = database === "ok" && redis !== "down";
  return Response.json(
    {
      ok,
      database,
      driver: ordersDbDriver(),
      redis,
      ms: Date.now() - started,
    },
    { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } }
  );
}
