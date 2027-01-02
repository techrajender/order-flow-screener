import { isValidPin } from "@/lib/auth/pin";
import { verifyPassword } from "@/lib/auth/password";
import { getCurrentUser } from "@/lib/auth/dal";
import { findTerminalLock, findUserByUsername, findUserPinHash, unlockTerminal } from "@/lib/db/usersDb";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return Response.json({ error: "Sign in required" }, { status: 401, headers: { "cache-control": "no-store" } });
    }

    const lock = await findTerminalLock(user.id);
    if (!lock.lockedAt) {
      return Response.json({ hasPin: lock.hasPin, lockedAt: null }, { headers: { "cache-control": "no-store" } });
    }

    const body = await request.json();
    if (!isRecord(body)) {
      return Response.json({ error: "Enter the 6-digit PIN" }, { status: 400 });
    }

    if (typeof body.password === "string" && body.password) {
      const row = await findUserByUsername(user.username);
      if (!row || !(await verifyPassword(body.password, row.password_hash))) {
        return Response.json({ error: "Password is incorrect" }, { status: 401 });
      }
    } else if (typeof body.pin === "string") {
      if (!isValidPin(body.pin)) {
        return Response.json({ error: "Enter the 6-digit PIN" }, { status: 400 });
      }
      const pinHash = await findUserPinHash(user.id);
      if (!pinHash || !(await verifyPassword(body.pin, pinHash))) {
        return Response.json({ error: "PIN is incorrect" }, { status: 401 });
      }
    } else {
      return Response.json({ error: "Enter the 6-digit PIN" }, { status: 400 });
    }

    await unlockTerminal(user.id);
    return Response.json({ hasPin: true, lockedAt: null }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not unlock the terminal";
    return Response.json({ error: message }, { status: 500 });
  }
}
