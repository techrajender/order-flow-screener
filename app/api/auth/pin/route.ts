import { isValidPin } from "@/lib/auth/pin";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { getCurrentUser } from "@/lib/auth/dal";
import { findUserPinHash, setUserPinHash } from "@/lib/db/usersDb";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return Response.json({ error: "Sign in required" }, { status: 401, headers: { "cache-control": "no-store" } });
    }

    const body = await request.json();
    if (!isRecord(body) || typeof body.pin !== "string") {
      return Response.json({ error: "Enter a 6-digit PIN" }, { status: 400 });
    }

    const pin = body.pin;
    if (!isValidPin(pin)) {
      return Response.json({ error: "PIN must be 6 digits" }, { status: 400 });
    }

    const existing = await findUserPinHash(user.id);
    if (existing && (await verifyPassword(pin, existing))) {
      return Response.json({ error: "Choose a new PIN that is different from the current one" }, { status: 400 });
    }

    await setUserPinHash(user.id, await hashPassword(pin));
    return Response.json({ hasPin: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save the PIN";
    return Response.json({ error: message }, { status: 500 });
  }
}
