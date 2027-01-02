import { getCurrentUser } from "@/lib/auth/dal";
import { findUserProfile } from "@/lib/db/usersDb";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ error: "Sign in required" }, { status: 401, headers: { "cache-control": "no-store" } });
  }
  const profile = (await findUserProfile(user.id)) ?? { ...user, createdAt: 0 };
  return Response.json({ user: profile }, { headers: { "cache-control": "no-store" } });
}
