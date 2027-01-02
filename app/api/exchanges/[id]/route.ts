import { requireApiUser } from "@/lib/auth/dal";
import { deleteExchange, getExchange } from "@/lib/db/exchangesDb";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  try {
    const { id } = await context.params;
    const current = await getExchange(auth.user.id, id);
    if (!current) return Response.json({ error: "Exchange not found" }, { status: 404 });
    await deleteExchange(auth.user.id, id);
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not delete the exchange";
    return Response.json({ error: message }, { status: 400 });
  }
}
