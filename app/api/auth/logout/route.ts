import { endSession } from "@/lib/auth/session";

export async function POST() {
  try {
    await endSession();
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not sign out";
    return Response.json({ error: message }, { status: 500 });
  }
}
