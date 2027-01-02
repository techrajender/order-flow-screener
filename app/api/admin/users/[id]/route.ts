import { requireApiSuperAdmin } from "@/lib/auth/dal";
import { cleanEmail, cleanUsername, EMAIL_HELP, USER_ACTIONS, USERNAME_HELP } from "@/lib/auth/managedUser";
import { hashPassword } from "@/lib/auth/password";
import { isValidPin } from "@/lib/auth/pin";
import { bumpUserSessionRev } from "@/lib/auth/session";
import {
  clearUserPin,
  deleteUser,
  deleteUserSessions,
  emailTaken,
  findManagedUser,
  findUserById,
  setUserActive,
  setUserPinHash,
  unlockTerminal,
  updateUserDetails,
  updateUserPassword,
  usernameTaken,
} from "@/lib/db/usersDb";

/** Run one account action on a normal user. Super admins manage their own account in Account settings. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiSuperAdmin();
  if ("response" in auth) return auth.response;
  try {
    const { id } = await params;
    const body = (await request.json().catch(() => null)) as {
      action?: unknown;
      value?: unknown;
      username?: unknown;
      email?: unknown;
    } | null;
    const action = USER_ACTIONS.find((item) => item === body?.action);
    const value = typeof body?.value === "string" ? body.value : "";
    if (!action) return Response.json({ error: "Unknown action" }, { status: 400 });

    const user = await findUserById(id);
    if (!user) return Response.json({ error: "User not found" }, { status: 404 });
    if (user.role === "superadmin") {
      return Response.json({ error: "Super admin accounts can't be changed here" }, { status: 400 });
    }
    if (action === "details") {
      const username = cleanUsername(body?.username);
      const email = cleanEmail(body?.email);
      if (!username) return Response.json({ error: USERNAME_HELP }, { status: 400 });
      if (email === undefined) return Response.json({ error: EMAIL_HELP }, { status: 400 });
      if (await usernameTaken(username, undefined, id)) {
        return Response.json({ error: "That username is already taken" }, { status: 409 });
      }
      if (email && (await emailTaken(email, undefined, id))) {
        return Response.json({ error: "Another user already has that email" }, { status: 409 });
      }
      await updateUserDetails(id, { username, email });
      await bumpUserSessionRev(id);
    }
    if (action === "password" && value.length < 8) {
      return Response.json({ error: "Password must be at least 8 characters" }, { status: 400 });
    }
    if (action === "pin" && !isValidPin(value)) {
      return Response.json({ error: "PIN must be 6 digits" }, { status: 400 });
    }

    if (action === "activate") await setUserActive(id, true);
    if (action === "deactivate") await setUserActive(id, false);
    if (action === "password") await updateUserPassword(id, await hashPassword(value));
    if (action === "pin") await setUserPinHash(id, await hashPassword(value));
    if (action === "removePin") await clearUserPin(id);
    if (action === "unlock") await unlockTerminal(id);
    if (action === "deactivate" || action === "password" || action === "signOut") {
      await deleteUserSessions(id);
      await bumpUserSessionRev(id);
    }

    return Response.json({ user: await findManagedUser(id) }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not update the user";
    return Response.json({ error: message }, { status: 500 });
  }
}

/** Delete a normal user. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiSuperAdmin();
  if ("response" in auth) return auth.response;
  try {
    const { id } = await params;
    const user = await findUserById(id);
    if (!user) return Response.json({ error: "User not found" }, { status: 404 });
    if (user.role === "superadmin") {
      return Response.json({ error: "Super admin accounts can't be deleted here" }, { status: 400 });
    }
    await deleteUser(id);
    await bumpUserSessionRev(id);
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not delete the user";
    return Response.json({ error: message }, { status: 500 });
  }
}
