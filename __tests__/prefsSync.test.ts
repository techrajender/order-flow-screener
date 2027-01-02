import { PREFS_USER_HEADER, createPreferencesSync } from "@/lib/auth/prefsSync";

type Prefs = { strategy: string };
const DEFAULTS: Prefs = { strategy: "default" };

/** In-memory stand-in for the signed-in session and the user_preferences table. */
function fakeServer(initial: Record<string, Prefs> = {}) {
  const rows = new Map(Object.entries(initial));
  const server = { rows, session: "", role: "user", failLoad: false, failSave: false, puts: 0, fetcher: undefined as unknown as (url: string, init?: RequestInit) => Promise<Response> };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  server.fetcher = async (url, init) => {
    if (url === "/api/auth/me") return json({ user: { id: server.session, role: server.role } });
    const expected = (init?.headers as Record<string, string>)[PREFS_USER_HEADER];
    if (expected !== server.session) return json({}, 409);
    if (init?.method === "PUT") {
      server.puts += 1;
      if (server.failSave) return json({}, 500);
      rows.set(server.session, JSON.parse(String(init.body)) as Prefs);
      return json({});
    }
    if (server.failLoad) return json({}, 500);
    const row = rows.get(server.session);
    return json(row ? { ...row, empty: false } : { empty: true });
  };
  return server;
}

function openPage(server: ReturnType<typeof fakeServer>, cacheOwner: string | null, cached: Prefs) {
  const page = { state: cached, readyFor: "", reloaded: false, signedOut: false };
  const sync = createPreferencesSync({
    cacheOwner,
    fetcher: server.fetcher,
    snapshot: () => ({ ...page.state }),
    applyRemote: (remote) => (page.state = { strategy: String(remote.strategy) }),
    reset: () => (page.state = DEFAULTS),
    onReady: (id) => (page.readyFor = id),
    onUserChanged: () => (page.reloaded = true),
    onSignedOut: () => (page.signedOut = true),
  });
  return { page, sync, edit: (strategy: string) => ((page.state = { strategy }), sync.changed()) };
}

describe("per-user settings sync", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("keeps two users on one browser separate", async () => {
    const server = fakeServer();
    server.session = "a";
    const a = openPage(server, null, DEFAULTS);
    await a.sync.load();
    a.edit("A's plan");
    await jest.advanceTimersByTimeAsync(300);
    a.sync.stop();

    server.session = "b";
    const b = openPage(server, "a", a.page.state);
    await b.sync.load();
    expect(b.page.state).toEqual(DEFAULTS);
    b.edit("B's plan");
    await jest.advanceTimersByTimeAsync(300);
    b.sync.stop();

    expect(server.rows.get("a")).toEqual({ strategy: "A's plan" });
    expect(server.rows.get("b")).toEqual({ strategy: "B's plan" });

    server.session = "a";
    const again = openPage(server, "b", b.page.state);
    await again.sync.load();
    expect(again.page.state).toEqual({ strategy: "A's plan" });
  });

  it("does not copy an unowned cache into a new user's account", async () => {
    const server = fakeServer();
    server.session = "b";
    const b = openPage(server, null, { strategy: "left behind" });
    await b.sync.load();
    await jest.advanceTimersByTimeAsync(300);
    expect(server.rows.get("b")).toEqual(DEFAULTS);
  });

  it("never saves before the user's own settings load, then retries", async () => {
    const server = fakeServer({ b: { strategy: "B's plan" } });
    server.session = "b";
    server.failLoad = true;
    const b = openPage(server, "a", { strategy: "A's plan" });
    await b.sync.load();
    b.sync.changed();
    b.sync.flush();
    await jest.advanceTimersByTimeAsync(4000);
    expect(server.puts).toBe(0);
    expect(b.page.readyFor).toBe("");

    server.failLoad = false;
    await jest.advanceTimersByTimeAsync(2000);
    expect(b.page.readyFor).toBe("b");
    expect(b.page.state).toEqual({ strategy: "B's plan" });
  });

  it("retries a failed save", async () => {
    const server = fakeServer({ a: { strategy: "old" } });
    server.session = "a";
    const a = openPage(server, "a", DEFAULTS);
    await a.sync.load();
    server.failSave = true;
    a.edit("new");
    await jest.advanceTimersByTimeAsync(300);
    expect(server.rows.get("a")).toEqual({ strategy: "old" });
    server.failSave = false;
    await jest.advanceTimersByTimeAsync(5100);
    expect(server.rows.get("a")).toEqual({ strategy: "new" });
  });

  it("stops an old tab from saving into the next user's account", async () => {
    const server = fakeServer({ a: { strategy: "A's plan" }, b: { strategy: "B's plan" } });
    server.session = "a";
    const a = openPage(server, "a", DEFAULTS);
    await a.sync.load();
    server.session = "b";
    a.edit("A's late edit");
    await jest.advanceTimersByTimeAsync(300);
    expect(a.page.reloaded).toBe(true);
    expect(server.rows.get("b")).toEqual({ strategy: "B's plan" });
  });

  it("leaves the page once the session has ended, without retrying", async () => {
    const fetcher = jest.fn(async () => new Response("{}", { status: 401 }));
    const { page, sync } = openPage({ ...fakeServer({}), fetcher }, null, DEFAULTS);
    await sync.load();
    await jest.advanceTimersByTimeAsync(20_000);
    expect(page.signedOut).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
