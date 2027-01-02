/** A user as shown to super admins. Never includes the password or PIN hash. */
export interface ManagedUser {
  id: string;
  username: string;
  email: string | null;
  role: "superadmin" | "user";
  createdAt: number;
  active: boolean;
  signedIn: boolean;
  hasPin: boolean;
  locked: boolean;
  strategies: string[];
}

/** One page of users, with totals for the whole list. */
export interface ManagedUserPage {
  users: ManagedUser[];
  page: number;
  /** Users matching the search. */
  total: number;
  counts: { users: number; active: number; withoutStrategies: number };
}

export const USERS_PAGE_SIZE = 10;

/** Trimmed username, or null when it is not allowed. */
export function cleanUsername(value: unknown): string | null {
  const username = typeof value === "string" ? value.trim() : "";
  return /^[A-Za-z0-9._-]{3,32}$/.test(username) ? username : null;
}

/** Lower-case email, null when left empty, or undefined when it is not valid. */
export function cleanEmail(value: unknown): string | null | undefined {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!email) return null;
  return email.length <= 254 && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email) ? email : undefined;
}

export const EMAIL_HELP = "Enter a valid email address, or leave it empty";

export const USERNAME_HELP = "Username must be 3 to 32 letters, numbers, dots, dashes, or underscores";

export const USER_ACTIONS = ["details", "activate", "deactivate", "password", "pin", "removePin", "unlock", "signOut"] as const;

export type UserAction = (typeof USER_ACTIONS)[number];

/** `value` is the new password or PIN; username and email go with "details". */
export interface UserActionInput {
  value?: string;
  username?: string;
  email?: string;
}
