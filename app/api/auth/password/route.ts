import { cookies } from "next/headers";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { hashSessionToken } from "@/lib/auth/token";
import { SESSION_COOKIE } from "@/lib/auth/constants";
import { getCurrentUser } from "@/lib/auth/dal";
import { bumpUserSessionRev } from "@/lib/auth/session";
import { deleteOtherSessions, findUserByUsername, updateUserPassword } from "@/lib/db/usersDb";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return Response.json({ error: "Sign in required" }, { status: 401, headers: { "cache-control": "no-store" } });
    }

    const body = await request.json();
    if (!isRecord(body) || typeof body.currentPassword !== "string" || typeof body.newPassword !== "string") {
      return Response.json({ error: "Enter the current password and a new password" }, { status: 400 });
    }

    const currentPassword = body.currentPassword;
    const newPassword = body.newPassword;
    if (!currentPassword || !newPassword) {
      return Response.json({ error: "Enter the current password and a new password" }, { status: 400 });
    }
    if (newPassword.length < 8) {
      return Response.json({ error: "New password must be at least 8 characters" }, { status: 400 });
    }
    if (newPassword === currentPassword) {
      return Response.json({ error: "Choose a new password that is different from the current one" }, { status: 400 });
    }

    const row = await findUserByUsername(user.username);
    if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
      return Response.json({ error: "Current password is incorrect" }, { status: 401 });
    }

    await updateUserPassword(user.id, await hashPassword(newPassword));
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    if (token) await deleteOtherSessions(user.id, hashSessionToken(token));
    await bumpUserSessionRev(user.id);

    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not change the password";
    return Response.json({ error: message }, { status: 500 });
  }
}
