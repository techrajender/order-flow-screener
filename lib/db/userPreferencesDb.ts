import { getOrdersSql } from "@/lib/db/ordersDb";

export interface UserPreferencesSnapshot {
  ui: Record<string, unknown>;
  layouts: Record<string, unknown>;
  alerts: Record<string, unknown>;
  strategy: Record<string, unknown>;
  empty: boolean;
}

function parseObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function isEmptyObject(value: Record<string, unknown>): boolean {
  return Object.keys(value).length === 0;
}

export async function readUserPreferences(userId: string): Promise<UserPreferencesSnapshot> {
  const db = await getOrdersSql();
  const row = await db.get<{ ui: string; layouts: string; alerts: string; strategy?: string }>(
    "SELECT ui, layouts, alerts, strategy FROM user_preferences WHERE user_id = ?",
    [userId]
  );
  const ui = parseObject(row?.ui);
  const layouts = parseObject(row?.layouts);
  const alerts = parseObject(row?.alerts);
  const strategy = parseObject(row?.strategy);
  return {
    ui,
    layouts,
    alerts,
    strategy,
    empty: !row || (isEmptyObject(ui) && isEmptyObject(layouts) && isEmptyObject(alerts) && isEmptyObject(strategy)),
  };
}

export async function writeUserPreferences(
  userId: string,
  snapshot: { ui?: unknown; layouts?: unknown; alerts?: unknown; strategy?: unknown }
): Promise<UserPreferencesSnapshot> {
  const current = await readUserPreferences(userId);
  const ui = snapshot.ui && typeof snapshot.ui === "object" && !Array.isArray(snapshot.ui) ? snapshot.ui : current.ui;
  const layouts =
    snapshot.layouts && typeof snapshot.layouts === "object" && !Array.isArray(snapshot.layouts)
      ? snapshot.layouts
      : current.layouts;
  const alerts =
    snapshot.alerts && typeof snapshot.alerts === "object" && !Array.isArray(snapshot.alerts)
      ? snapshot.alerts
      : current.alerts;
  const strategy =
    snapshot.strategy && typeof snapshot.strategy === "object" && !Array.isArray(snapshot.strategy)
      ? snapshot.strategy
      : current.strategy;
  const db = await getOrdersSql();
  await db.run(
    `INSERT INTO user_preferences (user_id, ui, layouts, alerts, strategy, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       ui = excluded.ui,
       layouts = excluded.layouts,
       alerts = excluded.alerts,
       strategy = excluded.strategy,
       updated_at = excluded.updated_at`,
    [userId, JSON.stringify(ui), JSON.stringify(layouts), JSON.stringify(alerts), JSON.stringify(strategy), Date.now()]
  );
  return readUserPreferences(userId);
}
