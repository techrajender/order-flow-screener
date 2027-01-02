let cached: string | null | undefined;

/** Signed-in user id for client stores that keep per-user records. */
export async function currentUserId(): Promise<string | null> {
  if (cached !== undefined) return cached;
  try {
    const response = await fetch("/api/auth/me", { cache: "no-store" });
    if (!response.ok) {
      cached = null;
      return null;
    }
    const body = (await response.json()) as { user?: { id?: string } };
    cached = body.user?.id ?? null;
    return cached;
  } catch {
    return null;
  }
}

export function clearCurrentUserId(): void {
  cached = undefined;
}
