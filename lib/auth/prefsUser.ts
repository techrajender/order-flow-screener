export const PREFS_USER_KEY = "rapox-prefs-user";
const USER_KEY = PREFS_USER_KEY;

let captured: string | null | undefined;

/** Remember which signed-in user owns the local settings cache. */
export function capturedPrefsUser(): string | null {
  if (typeof window === "undefined") return null;
  if (captured === undefined) captured = window.localStorage.getItem(USER_KEY);
  return captured;
}

export function rememberPrefsUser(userId: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(USER_KEY, userId);
  captured = userId;
}

export function forgetPrefsUser(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(USER_KEY);
  captured = null;
}

export function prefsBelongToOtherUser(userId: string | undefined): boolean {
  const previous = capturedPrefsUser();
  return Boolean(userId && previous && previous !== userId);
}

/** Local order cache may be copied into an empty ledger only for its owner. */
export function canImportLocalOrders(userId: string | undefined, role?: string): boolean {
  if (!userId) return false;
  const previous = capturedPrefsUser();
  if (previous) return previous === userId;
  return role === "superadmin";
}
