import { requireApiSuperAdmin } from "@/lib/auth/dal";
import { cleanEmail, cleanUsername, EMAIL_HELP, USERNAME_HELP } from "@/lib/auth/managedUser";
import { hashPassword } from "@/lib/auth/password";
import { sanitizeStrategyIds } from "@/lib/auth/strategyAccess";
import { createUserWithStrategies, emailTaken, listUsers, usernameTaken } from "@/lib/db/usersDb";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export async function GET(request: Request) {
  const auth = await requireApiSuperAdmin();
  if ("response" in auth) return auth.response;
  try {
    const query = new URL(request.url).searchParams;
    const list = await listUsers({ page: Number(query.get("page")) || 1, search: query.get("search") ?? "" });
    return Response.json(list, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load users";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireApiSuperAdmin();
  if ("response" in auth) return auth.response;
  try {
    const body = await request.json().catch(() => null);
    if (!isRecord(body) || typeof body.password !== "string") {
      return Response.json({ error: "Enter a username and password" }, { status: 400 });
    }
    const username = cleanUsername(body.username);
    if (!username) return Response.json({ error: USERNAME_HELP }, { status: 400 });
    const email = cleanEmail(body.email);
    if (email === undefined) return Response.json({ error: EMAIL_HELP }, { status: 400 });
    if (body.password.length < 8) {
      return Response.json({ error: "Password must be at least 8 characters" }, { status: 400 });
    }
    if (await usernameTaken(username)) {
      return Response.json({ error: "That username is already taken" }, { status: 409 });
    }
    if (email && (await emailTaken(email))) {
      return Response.json({ error: "Another user already has that email" }, { status: 409 });
    }
    const user = await createUserWithStrategies({
      username,
      email,
      passwordHash: await hashPassword(body.password),
      strategies: sanitizeStrategyIds(body.strategies),
    });
    return Response.json({ user }, { status: 201, headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create the user";
    return Response.json({ error: message }, { status: 500 });
  }
}
