/**
 * Keeps one signed-in user's settings in sync with the database.
 *
 * Nothing is uploaded until that user's own settings have loaded, so a failed
 * load or a cache left by someone else can never overwrite an account.
 */
export const PREFS_USER_HEADER = "x-prefs-user";

export interface PreferencesSyncOptions {
  /** Owner of the browser cache, read before anything else can change it. */
  cacheOwner: string | null;
  fetcher: (url: string, init?: RequestInit) => Promise<Response>;
  snapshot: () => Record<string, unknown>;
  applyRemote: (remote: Record<string, unknown>) => void;
  reset: () => void;
  onReady: (userId: string, strategies: string[]) => void;
  /** The session now belongs to a different user than this page loaded for. */
  onUserChanged: () => void;
  /** The session ended: signed out elsewhere, or deactivated by a super admin. */
  onSignedOut: () => void;
  saveDelayMs?: number;
  retryMs?: number;
}

/** An unowned cache predates per-user settings, so only the original admin may import it. */
export function canUseLocalCache(owner: string | null, userId: string, role?: string): boolean {
  return owner ? owner === userId : role === "superadmin";
}

export function createPreferencesSync(options: PreferencesSyncOptions) {
  const { fetcher, snapshot, saveDelayMs = 250, retryMs = 5000 } = options;
  let owner = options.cacheOwner;
  let userId: string | null = null;
  let ready = false;
  let stopped = false;
  let saving = false;
  let saved = "";
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let loadTimer: ReturnType<typeof setTimeout> | null = null;

  const schedule = (delay: number) => {
    if (stopped || !ready) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void save(), delay);
  };

  const userChanged = () => {
    if (stopped) return;
    stop();
    options.onUserChanged();
  };

  const signedOut = () => {
    if (stopped) return;
    stop();
    options.onSignedOut();
  };

  const put = (body: string, keepalive = false) =>
    fetcher("/api/preferences", {
      method: "PUT",
      headers: { "content-type": "application/json", [PREFS_USER_HEADER]: userId ?? "" },
      body,
      keepalive,
    });

  async function save(): Promise<void> {
    saveTimer = null;
    if (stopped || !ready || saving) return;
    const body = JSON.stringify(snapshot());
    if (body === saved) return;
    saving = true;
    let ok = false;
    try {
      const response = await put(body);
      if (response.status === 409) return userChanged();
      if (response.status === 401) return signedOut();
      ok = response.ok;
    } catch {
      ok = false;
    } finally {
      saving = false;
    }
    if (ok) saved = body;
    // Pick up edits made during the request, or try a failed save again.
    if (!ok) schedule(retryMs);
    else if (JSON.stringify(snapshot()) !== saved) schedule(saveDelayMs);
  }

  async function load(): Promise<void> {
    loadTimer = null;
    try {
      const meResponse = await fetcher("/api/auth/me", { cache: "no-store" });
      if (meResponse.status === 401) return signedOut();
      if (!meResponse.ok) throw new Error("preferences api");
      const me = (await meResponse.json()) as { user?: { id?: string; role?: string; strategies?: string[] } };
      const id = me.user?.id;
      if (!id) throw new Error("preferences api");
      if (stopped) return;
      userId = id;
      const mayUseCache = canUseLocalCache(owner, id, me.user?.role);
      if (!mayUseCache) {
        options.reset();
        owner = id;
      }
      const response = await fetcher("/api/preferences", { cache: "no-store", headers: { [PREFS_USER_HEADER]: id } });
      if (stopped) return;
      if (response.status === 409) return userChanged();
      if (response.status === 401) return signedOut();
      if (!response.ok) throw new Error("preferences api");
      const remote = (await response.json()) as Record<string, unknown> & { empty?: boolean };
      if (stopped) return;
      if (!remote.empty) {
        if (owner !== id) options.reset();
        options.applyRemote(remote);
        saved = JSON.stringify(snapshot());
      }
      owner = id;
      ready = true;
      options.onReady(id, me.user?.strategies ?? []);
      if (remote.empty) schedule(0);
    } catch {
      if (!stopped) loadTimer = setTimeout(() => void load(), retryMs);
    }
  }

  function stop(): void {
    stopped = true;
    if (saveTimer) clearTimeout(saveTimer);
    if (loadTimer) clearTimeout(loadTimer);
  }

  return {
    load,
    changed: () => schedule(saveDelayMs),
    /** Send a pending edit before the page goes away. */
    flush: () => {
      if (stopped || !ready) return;
      const body = JSON.stringify(snapshot());
      if (body === saved) return;
      void put(body, true).catch(() => undefined);
    },
    stop,
  };
}
