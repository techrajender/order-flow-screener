import { cacheKeys } from "@/lib/cache/keys";
import { getRedis } from "@/lib/cache/redis";

export async function cacheGetJson<T>(key: string): Promise<T | null> {
  const redis = await getRedis();
  if (!redis) return null;
  try {
    const raw = await redis.get(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function cacheSetJson(key: string, value: unknown, ttlSec: number): Promise<void> {
  const redis = await getRedis();
  if (!redis) return;
  try {
    await redis.set(key, JSON.stringify(value), "EX", Math.max(1, ttlSec));
  } catch {
    // Cache writes must never fail the request.
  }
}

export async function cacheDel(...keys: string[]): Promise<void> {
  const redis = await getRedis();
  if (!redis || keys.length === 0) return;
  try {
    await redis.del(...keys);
  } catch {
    // Ignore a dropped cache delete; TTL will expire the stale value.
  }
}

/** Read-through JSON cache. A Redis miss or outage falls through to `load`. */
export async function cachedJson<T>(key: string, ttlSec: number, load: () => Promise<T>): Promise<T> {
  const hit = await cacheGetJson<T>(key);
  if (hit !== null) return hit;
  const value = await load();
  await cacheSetJson(key, value, ttlSec);
  return value;
}

export async function invalidateUserCache(userId: string): Promise<void> {
  await cacheDel(cacheUserKeys(userId));
}

function cacheUserKeys(userId: string): string[] {
  return [cacheKeys.preferences(userId), cacheKeys.accounts(userId), cacheKeys.exchanges(userId)];
}
