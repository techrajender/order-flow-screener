import { redirect } from "next/navigation";
import { readSessionUser } from "@/lib/auth/session";
import type { AuthUser } from "@/lib/db/usersDb";

export async function getCurrentUser(): Promise<AuthUser | null> {
  return readSessionUser();
}

export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function unauthorizedIfAnonymous(): Promise<Response | null> {
  const user = await getCurrentUser();
  if (user) return null;
  return Response.json({ error: "Sign in required" }, { status: 401, headers: { "cache-control": "no-store" } });
}

export async function requireApiSuperAdmin(): Promise<{ user: AuthUser } | { response: Response }> {
  const auth = await requireApiUser();
  if ("response" in auth || auth.user.role === "superadmin") return auth;
  return {
    response: Response.json({ error: "Super admin access required" }, { status: 403, headers: { "cache-control": "no-store" } }),
  };
}

export async function requireApiUser(): Promise<{ user: AuthUser } | { response: Response }> {
  const user = await getCurrentUser();
  if (user) return { user };
  return {
    response: Response.json({ error: "Sign in required" }, { status: 401, headers: { "cache-control": "no-store" } }),
  };
}
