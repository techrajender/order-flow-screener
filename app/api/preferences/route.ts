import { requireApiUser } from "@/lib/auth/dal";
import { PREFS_USER_HEADER } from "@/lib/auth/prefsSync";
import { limitStrategyPreferences } from "@/lib/auth/strategyAccess";
import { cacheDel, cachedJson } from "@/lib/cache/cached";
import { cacheKeys } from "@/lib/cache/keys";
import { readUserPreferences, writeUserPreferences } from "@/lib/db/userPreferencesDb";
import { findUserStrategies } from "@/lib/db/usersDb";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/** A page opened by one user must not read or write another user's settings after the session changes. */
function otherUserResponse(request: Request, userId: string): Response | null {
  const expected = request.headers.get(PREFS_USER_HEADER);
  if (!expected || expected === userId) return null;
  return Response.json({ error: "Signed-in user changed" }, { status: 409, headers: { "cache-control": "no-store" } });
}

export async function GET(request: Request) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  const mismatch = otherUserResponse(request, auth.user.id);
  if (mismatch) return mismatch;
  try {
    const prefs = await cachedJson(cacheKeys.preferences(auth.user.id), 30, () => readUserPreferences(auth.user.id));
    const strategy = limitStrategyPreferences(prefs.strategy, await findUserStrategies(auth.user));
    return Response.json({ ...prefs, strategy }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read settings";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  const mismatch = otherUserResponse(request, auth.user.id);
  if (mismatch) return mismatch;
  try {
    const body = await request.json();
    if (!isRecord(body)) return Response.json({ error: "Invalid settings" }, { status: 400 });
    const saved = await writeUserPreferences(auth.user.id, {
      ui: body.ui,
      layouts: body.layouts,
      alerts: body.alerts,
      strategy: limitStrategyPreferences(body.strategy, await findUserStrategies(auth.user)),
    });
    await cacheDel(cacheKeys.preferences(auth.user.id));
    return Response.json(saved, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save settings";
    return Response.json({ error: message }, { status: 500 });
  }
}
