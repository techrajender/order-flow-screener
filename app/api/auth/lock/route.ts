import { getCurrentUser } from "@/lib/auth/dal";
import { findTerminalLock, findUserPinHash, lockTerminal } from "@/lib/db/usersDb";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ error: "Sign in required" }, { status: 401, headers: { "cache-control": "no-store" } });
  }
  return Response.json(await findTerminalLock(user.id), { headers: { "cache-control": "no-store" } });
}

export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return Response.json({ error: "Sign in required" }, { status: 401, headers: { "cache-control": "no-store" } });
    }
    const pinHash = await findUserPinHash(user.id);
    if (!pinHash) {
      return Response.json({ error: "Set a PIN in account settings first" }, { status: 400 });
    }
    const lockedAt = await lockTerminal(user.id, Date.now());
    return Response.json({ hasPin: true, lockedAt }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not lock the terminal";
    return Response.json({ error: message }, { status: 500 });
  }
}
