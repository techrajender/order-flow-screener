import { io } from "next/cache";
import { cookies } from "next/headers";
import { SESSION_COOKIE, SESSION_TTL_MS } from "@/lib/auth/constants";
import { hashSessionToken, newSessionToken } from "@/lib/auth/token";
import { cacheDel, cacheGetJson, cacheSetJson } from "@/lib/cache/cached";
import { cacheKeys } from "@/lib/cache/keys";
import { getRedis } from "@/lib/cache/redis";
import { createSession, deleteSession, ensureDefaultAdmin, findSessionUser, type AuthUser } from "@/lib/db/usersDb";

const SESSION_CACHE_SEC = 20;

interface CachedSession {
  user: AuthUser;
  expiresAt: number;
  rev: number;
}

async function userRev(userId: string): Promise<number> {
  const redis = await getRedis();
  if (!redis) return 0;
  try {
    const raw = await redis.get(cacheKeys.userRev(userId));
    return raw ? Number(raw) || 0 : 0;
  } catch {
    return 0;
  }
}

export async function bumpUserSessionRev(userId: string): Promise<void> {
  const redis = await getRedis();
  if (!redis) return;
  try {
    await redis.incr(cacheKeys.userRev(userId));
  } catch {
    // A missed bump only means a cached session can live until its short TTL.
  }
}

function cookieOptions(expires: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
  };
}

export async function readSessionUser(): Promise<AuthUser | null> {
  await io();
  await ensureDefaultAdmin();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const cached = await cacheGetJson<CachedSession>(cacheKeys.session(tokenHash));
  if (cached && cached.expiresAt > Date.now() && cached.rev === (await userRev(cached.user.id))) {
    return cached.user;
  }
  const user = (await findSessionUser(tokenHash)) ?? null;
  if (user) {
    await cacheSetJson(
      cacheKeys.session(tokenHash),
      { user, expiresAt: Date.now() + SESSION_CACHE_SEC * 1000, rev: await userRev(user.id) },
      SESSION_CACHE_SEC
    );
  }
  return user;
}

export async function startSession(userId: string): Promise<void> {
  const token = newSessionToken();
  const expires = new Date(Date.now() + SESSION_TTL_MS);
  await createSession(userId, hashSessionToken(token), expires.getTime());
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(expires));
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    const tokenHash = hashSessionToken(token);
    await deleteSession(tokenHash);
    await cacheDel(cacheKeys.session(tokenHash));
  }
  store.set(SESSION_COOKIE, "", { ...cookieOptions(new Date(0)), maxAge: 0 });
}
