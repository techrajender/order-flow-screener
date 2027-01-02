import { requireApiSuperAdmin } from "@/lib/auth/dal";
import { sanitizeStrategyIds } from "@/lib/auth/strategyAccess";
import { findUserById, setUserStrategies } from "@/lib/db/usersDb";

/** Replace the strategies assigned to one user. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiSuperAdmin();
  if ("response" in auth) return auth.response;
  try {
    const { id } = await params;
    const body = (await request.json().catch(() => null)) as { strategies?: unknown } | null;
    if (!body || !Array.isArray(body.strategies)) {
      return Response.json({ error: "Choose the strategies to assign" }, { status: 400 });
    }
    const user = await findUserById(id);
    if (!user) return Response.json({ error: "User not found" }, { status: 404 });
    if (user.role === "superadmin") {
      return Response.json({ error: "Super admins always have every strategy" }, { status: 400 });
    }
    const strategies = sanitizeStrategyIds(body.strategies);
    await setUserStrategies(id, strategies);
    return Response.json({ strategies }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not update strategies";
    return Response.json({ error: message }, { status: 500 });
  }
}
