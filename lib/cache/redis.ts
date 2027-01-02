import Redis from "ioredis";

const globalForRedis = globalThis as {
  rapoxRedis?: Redis | null;
  rapoxRedisUrl?: string;
  rapoxRedisFailedAt?: number;
};

const RETRY_MS = 5_000;

export function redisUrl(): string | null {
  const url = process.env.REDIS_URL?.trim();
  return url || null;
}

export function redisEnabled(): boolean {
  return redisUrl() !== null;
}

/** Shared Redis client. Returns null when Redis is unset or unreachable. */
export async function getRedis(): Promise<Redis | null> {
  const url = redisUrl();
  if (!url) return null;
  if (globalForRedis.rapoxRedis && globalForRedis.rapoxRedisUrl === url) {
    return globalForRedis.rapoxRedis;
  }
  if (globalForRedis.rapoxRedisFailedAt && Date.now() - globalForRedis.rapoxRedisFailedAt < RETRY_MS) {
    return null;
  }

  const client = new Redis(url, {
    maxRetriesPerRequest: 1,
    enableReadyCheck: true,
    lazyConnect: true,
    connectTimeout: 1500,
    retryStrategy: () => null,
  });

  try {
    await client.connect();
    globalForRedis.rapoxRedis = client;
    globalForRedis.rapoxRedisUrl = url;
    globalForRedis.rapoxRedisFailedAt = undefined;
    client.on("error", () => {
      // Keep serving from the database if Redis drops after connect.
    });
    return client;
  } catch {
    client.disconnect();
    globalForRedis.rapoxRedis = null;
    globalForRedis.rapoxRedisUrl = url;
    globalForRedis.rapoxRedisFailedAt = Date.now();
    return null;
  }
}

export async function redisPing(): Promise<"ok" | "disabled" | "down"> {
  if (!redisEnabled()) return "disabled";
  const redis = await getRedis();
  if (!redis) return "down";
  try {
    const reply = await redis.ping();
    return reply === "PONG" ? "ok" : "down";
  } catch {
    return "down";
  }
}
