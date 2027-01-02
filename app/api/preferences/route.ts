import { requireApiUser } from "@/lib/auth/dal";
import { cacheDel, cachedJson } from "@/lib/cache/cached";
import { cacheKeys } from "@/lib/cache/keys";
import { readUserPreferences, writeUserPreferences } from "@/lib/db/userPreferencesDb";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export async function GET() {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  try {
    const prefs = await cachedJson(cacheKeys.preferences(auth.user.id), 30, () => readUserPreferences(auth.user.id));
    return Response.json(prefs, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read settings";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  try {
    const body = await request.json();
    if (!isRecord(body)) return Response.json({ error: "Invalid settings" }, { status: 400 });
    const saved = await writeUserPreferences(auth.user.id, {
      ui: body.ui,
      layouts: body.layouts,
      alerts: body.alerts,
      strategy: body.strategy,
    });
    await cacheDel(cacheKeys.preferences(auth.user.id));
    return Response.json(saved, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save settings";
    return Response.json({ error: message }, { status: 500 });
  }
}
