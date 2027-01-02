import { STRATEGY_CATALOG } from "@/lib/engine/strategyProfiles";

export const ALL_STRATEGY_IDS: string[] = STRATEGY_CATALOG.map((item) => item.id);

/** Known strategy ids in catalog order, without duplicates. */
export function sanitizeStrategyIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return ALL_STRATEGY_IDS.filter((id) => value.includes(id));
}

/**
 * Turn off every strategy the user is not assigned, including copies of it.
 * Their settings are kept, so assigning it again only needs switching back on.
 */
export function limitProfilesToAccess<T>(profiles: T[], allowed: readonly string[]): T[] {
  return profiles.map((profile) => {
    const item = profile as { id?: unknown; baseId?: unknown; enabled?: unknown } | null;
    if (!item || typeof item !== "object" || item.enabled !== true) return profile;
    return allowed.includes(String(item.baseId ?? item.id)) ? profile : { ...profile, enabled: false };
  });
}

/** Apply the same limit to a saved strategy settings object of unknown shape. */
export function limitStrategyPreferences(strategy: unknown, allowed: readonly string[]): unknown {
  if (!strategy || typeof strategy !== "object" || Array.isArray(strategy)) return strategy;
  const saved = strategy as Record<string, unknown>;
  return Array.isArray(saved.profiles) ? { ...saved, profiles: limitProfilesToAccess(saved.profiles, allowed) } : saved;
}
