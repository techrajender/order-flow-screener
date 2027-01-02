import { getCurrentUser } from "@/lib/auth/dal";
import { findTerminalLock, findUserProfile, findUserStrategies } from "@/lib/db/usersDb";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ error: "Sign in required" }, { status: 401, headers: { "cache-control": "no-store" } });
  }
  const profile = (await findUserProfile(user.id)) ?? { ...user, createdAt: 0 };
  const lock = await findTerminalLock(user.id);
  const strategies = await findUserStrategies(user);
  return Response.json({ user: { ...profile, ...lock, strategies } }, { headers: { "cache-control": "no-store" } });
}
