import { cachedJson, cacheGetJson, cacheSetJson } from "@/lib/cache/cached";
import { redisEnabled } from "@/lib/cache/redis";
import { hitRateLimit } from "@/lib/cache/rateLimit";
import { cacheKeys } from "@/lib/cache/keys";

describe("redis cache fallbacks", () => {
  const original = process.env.REDIS_URL;

  afterEach(() => {
    if (original === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = original;
  });

  it("loads from the source when Redis is unset", async () => {
    delete process.env.REDIS_URL;
    expect(redisEnabled()).toBe(false);
    let loads = 0;
    const value = await cachedJson("rapox:test:fallback", 10, async () => {
      loads += 1;
      return { ok: true };
    });
    expect(value).toEqual({ ok: true });
    expect(loads).toBe(1);
    expect(await cacheGetJson("rapox:test:fallback")).toBeNull();
    await cacheSetJson("rapox:test:fallback", { ok: true }, 10);
  });

  it("allows requests when the rate limiter has no Redis", async () => {
    delete process.env.REDIS_URL;
    const result = await hitRateLimit(cacheKeys.loginLimit("local", "admin"), 3, 60);
    expect(result.allowed).toBe(true);
  });
});
