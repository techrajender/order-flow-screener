import { unauthorizedIfAnonymous } from "@/lib/auth/dal";
import { deleteExchange, getExchange } from "@/lib/db/exchangesDb";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await unauthorizedIfAnonymous();
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const current = await getExchange(id);
    if (!current) return Response.json({ error: "Exchange not found" }, { status: 404 });
    await deleteExchange(id);
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not delete the exchange";
    return Response.json({ error: message }, { status: 400 });
  }
}
