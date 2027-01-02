import { io } from "next/cache";
import { cookies } from "next/headers";
import { SESSION_COOKIE, SESSION_TTL_MS } from "@/lib/auth/constants";
import { hashSessionToken, newSessionToken } from "@/lib/auth/token";
import { createSession, deleteSession, ensureDefaultAdmin, findSessionUser, type AuthUser } from "@/lib/db/usersDb";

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
  return (await findSessionUser(hashSessionToken(token))) ?? null;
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
  if (token) await deleteSession(hashSessionToken(token));
  store.set(SESSION_COOKIE, "", { ...cookieOptions(new Date(0)), maxAge: 0 });
}
