import { verifyPassword } from "@/lib/auth/password";
import { startSession } from "@/lib/auth/session";
import { cacheKeys } from "@/lib/cache/keys";
import { clientIp, hitRateLimit, readRateLimit } from "@/lib/cache/rateLimit";
import { ensureDefaultAdmin, findUserByUsername } from "@/lib/db/usersDb";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}

export async function POST(request: Request) {
  try {
    await ensureDefaultAdmin();
    const body = await request.json();
    if (!isRecord(body) || typeof body.username !== "string" || typeof body.password !== "string") {
      return Response.json({ error: "Enter a username and password" }, { status: 400 });
    }
    const username = body.username.trim();
    const password = body.password;
    if (!username || !password) {
      return Response.json({ error: "Enter a username and password" }, { status: 400 });
    }

    const limitKey = cacheKeys.loginLimit(clientIp(request), username);
    const limit = await readRateLimit(limitKey, 10, 15 * 60);
    if (!limit.allowed) {
      return Response.json(
        { error: "Too many sign-in attempts. Try again later." },
        { status: 429, headers: { "retry-after": String(limit.retryAfterSec), "cache-control": "no-store" } }
      );
    }

    const user = await findUserByUsername(username);
    const ok = user ? await verifyPassword(password, user.password_hash) : false;
    if (!user || !ok) {
      await hitRateLimit(limitKey, 10, 15 * 60);
      return Response.json({ error: "Invalid username or password" }, { status: 401 });
    }

    // Only said after the right password, so it reveals nothing to anyone else.
    if (Number(user.active) !== 1) {
      return Response.json({ error: "This account is inactive. Contact your administrator." }, { status: 403 });
    }

    await startSession(user.id);
    return Response.json(
      { user: { id: user.id, username: user.username, role: user.role } },
      { headers: { "cache-control": "no-store" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not sign in";
    return Response.json({ error: message }, { status: 500 });
  }
}
