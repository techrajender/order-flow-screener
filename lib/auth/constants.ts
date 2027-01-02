export const PIN_LENGTH = 6;
export const SESSION_COOKIE = "rapox_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const DEFAULT_ADMIN_USER = "admin";
export const DEFAULT_ADMIN_PASSWORD = "rapox-admin";

export function adminUsername(): string {
  const value = process.env.AUTH_ADMIN_USER?.trim();
  return value || DEFAULT_ADMIN_USER;
}

export function adminPassword(): string {
  const value = process.env.AUTH_ADMIN_PASSWORD;
  return value && value.length > 0 ? value : DEFAULT_ADMIN_PASSWORD;
}
