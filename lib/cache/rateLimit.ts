import { getRedis } from "@/lib/cache/redis";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/** Read the current window without incrementing. */
export async function readRateLimit(key: string, limit: number, windowSec: number): Promise<RateLimitResult> {
  const redis = await getRedis();
  if (!redis) return { allowed: true, remaining: limit, retryAfterSec: 0 };
  try {
    const raw = await redis.get(key);
    const count = raw ? Number(raw) || 0 : 0;
    const ttl = await redis.ttl(key);
    return {
      allowed: count < limit,
      remaining: Math.max(0, limit - count),
      retryAfterSec: ttl > 0 ? ttl : windowSec,
    };
  } catch {
    return { allowed: true, remaining: limit, retryAfterSec: 0 };
  }
}

/** Fixed-window counter. Redis outages fail open so sign-in still works. */
export async function hitRateLimit(key: string, limit: number, windowSec: number): Promise<RateLimitResult> {
  const redis = await getRedis();
  if (!redis) return { allowed: true, remaining: limit, retryAfterSec: 0 };
  try {
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, windowSec);
    const ttl = await redis.ttl(key);
    const remaining = Math.max(0, limit - count);
    return {
      allowed: count <= limit,
      remaining,
      retryAfterSec: ttl > 0 ? ttl : windowSec,
    };
  } catch {
    return { allowed: true, remaining: limit, retryAfterSec: 0 };
  }
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip")?.trim() || "local";
}
