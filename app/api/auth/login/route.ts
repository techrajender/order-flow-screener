import { verifyPassword } from "@/lib/auth/password";
import { startSession } from "@/lib/auth/session";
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

    const user = await findUserByUsername(username);
    const ok = user ? await verifyPassword(password, user.password_hash) : false;
    if (!user || !ok) {
      return Response.json({ error: "Invalid username or password" }, { status: 401 });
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
