import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { limitProfilesToAccess } from "@/lib/auth/strategyAccess";
import {
  DEFAULT_SMC_STRATEGY_SETTINGS,
  sanitizeSavedAlgo,
  sanitizeSmcStrategySettings,
  sanitizeStrategyBook,
  type SavedAlgo,
  type SmcStrategySettings,
} from "@/lib/engine/smcStrategy";
import {
  defaultStrategyProfiles,
  sanitizeStrategyProfiles,
  type StrategyManagerMode,
  type StrategyManagerPreset,
  type StrategyProfile,
} from "@/lib/engine/strategyProfiles";

export interface StrategyRuntime {
  lastScanAt: number | null;
  lastMessage: string;
  lastSymbol: string;
  busy: boolean;
}

interface StrategyStore {
  enabled: boolean;
  settings: SmcStrategySettings;
  algos: SavedAlgo[];
  selectedAlgoId: string | null;
  profiles: StrategyProfile[];
  selectedStrategyId: string;
  scripts: string[];
  globalRiskPct: number;
  managerMode: StrategyManagerMode;
  managerPreset: StrategyManagerPreset;
  orderIds: string[];
  lastEntryAt: Record<string, number>;
  runtime: StrategyRuntime;
  /** True once the signed-in user's own settings have loaded. Never saved. */
  accountReady: boolean;
  setAccountReady: (ready: boolean) => void;
  /** Built-in strategies a super admin assigned to this user. Never saved. */
  allowedStrategies: string[];
  setAllowedStrategies: (ids: string[]) => void;
  setEnabled: (enabled: boolean) => void;
  setSetting: <K extends Exclude<keyof SmcStrategySettings, "enabled" | "scripts">>(key: K, value: SmcStrategySettings[K]) => void;
  setScripts: (scripts: string[]) => void;
  toggleScript: (symbol: string) => void;
  toggleStrategy: (id: SmcStrategySettings["strategies"][number]) => void;
  selectAlgo: (id: string) => void;
  createAlgo: (name: string) => void;
  saveAlgo: (name?: string) => void;
  toggleAlgo: (id: string) => void;
  deleteAlgo: (id: string) => void;
  saveManager: (next: {
    enabled: boolean;
    profiles: StrategyProfile[];
    selectedStrategyId: string;
    scripts: string[];
    globalRiskPct: number;
    managerMode: StrategyManagerMode;
    managerPreset: StrategyManagerPreset;
  }) => void;
  rememberOrder: (orderId: string, key: string) => void;
  forgetOrder: (orderId: string) => void;
  setRuntime: (patch: Partial<StrategyRuntime>) => void;
}

const EMPTY_RUNTIME: StrategyRuntime = {
  lastScanAt: null,
  lastMessage: "Strategy is off",
  lastSymbol: "",
  busy: false,
};

function nextAlgoId(): string {
  return `algo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function editorFromAlgo(algo: SavedAlgo | undefined): SmcStrategySettings {
  return sanitizeSmcStrategySettings(algo ?? DEFAULT_SMC_STRATEGY_SETTINGS);
}

export const useStrategyStore = create<StrategyStore>()(
  persist(
    (set) => ({
      enabled: false,
      settings: DEFAULT_SMC_STRATEGY_SETTINGS,
      algos: [],
      selectedAlgoId: null,
      profiles: defaultStrategyProfiles(),
      selectedStrategyId: "chochReversal",
      scripts: [],
      globalRiskPct: 0.5,
      managerMode: "smc-ict",
      managerPreset: "custom",
      orderIds: [],
      lastEntryAt: {},
      runtime: EMPTY_RUNTIME,
      accountReady: false,
      setAccountReady: (accountReady) => set({ accountReady }),
      allowedStrategies: [],
      setAllowedStrategies: (ids) =>
        set((state) => {
          if (ids.join() === state.allowedStrategies.join()) return state;
          return { allowedStrategies: ids, profiles: limitProfilesToAccess(state.profiles, ids) };
        }),
      setEnabled: (enabled) =>
        set((state) => ({
          enabled,
          runtime: {
            ...state.runtime,
            lastMessage: enabled
              ? state.algos.some((algo) => algo.enabled)
                ? "Watching enabled algos"
                : "Turn on a saved algo"
              : "Strategy is off",
          },
        })),
      setSetting: (key, value) =>
        set((state) => ({ settings: sanitizeSmcStrategySettings({ ...state.settings, [key]: value }) })),
      setScripts: (scripts) => set((state) => ({ settings: sanitizeSmcStrategySettings({ ...state.settings, scripts }) })),
      toggleStrategy: (id) =>
        set((state) => {
          const strategies = state.settings.strategies.includes(id)
            ? state.settings.strategies.filter((item) => item !== id)
            : [...state.settings.strategies, id];
          return { settings: sanitizeSmcStrategySettings({ ...state.settings, strategies }) };
        }),
      toggleScript: (symbol) =>
        set((state) => {
          const key = symbol.trim().toUpperCase();
          const scripts = state.settings.scripts.includes(key)
            ? state.settings.scripts.filter((item) => item !== key)
            : [...state.settings.scripts, key];
          return { settings: sanitizeSmcStrategySettings({ ...state.settings, scripts }) };
        }),
      selectAlgo: (id) =>
        set((state) => {
          const algo = state.algos.find((item) => item.id === id);
          if (!algo) return state;
          return { selectedAlgoId: algo.id, settings: editorFromAlgo(algo) };
        }),
      createAlgo: (name) =>
        set((state) => {
          if (state.algos.length >= 20) return state;
          const algo = sanitizeSavedAlgo({
            ...state.settings,
            id: nextAlgoId(),
            name: name.trim() || `Algo ${state.algos.length + 1}`,
            enabled: false,
          });
          return {
            algos: [...state.algos, algo],
            selectedAlgoId: algo.id,
            settings: editorFromAlgo(algo),
            runtime: { ...state.runtime, lastMessage: `${algo.name} saved` },
          };
        }),
      saveAlgo: (name) =>
        set((state) => {
          const selected = state.algos.find((algo) => algo.id === state.selectedAlgoId);
          if (!selected) {
            if (state.algos.length >= 20) return state;
            const algo = sanitizeSavedAlgo({
              ...state.settings,
              id: nextAlgoId(),
              name: name?.trim() || `Algo ${state.algos.length + 1}`,
              enabled: false,
            });
            return {
              algos: [...state.algos, algo],
              selectedAlgoId: algo.id,
              settings: editorFromAlgo(algo),
              runtime: { ...state.runtime, lastMessage: `${algo.name} saved` },
            };
          }
          const next = sanitizeSavedAlgo({
            ...selected,
            ...state.settings,
            id: selected.id,
            name: name?.trim() || selected.name,
            enabled: selected.enabled,
          });
          return {
            algos: state.algos.map((algo) => (algo.id === next.id ? next : algo)),
            settings: editorFromAlgo(next),
            runtime: { ...state.runtime, lastMessage: `${next.name} saved` },
          };
        }),
      toggleAlgo: (id) =>
        set((state) => {
          const algos = state.algos.map((algo) => (algo.id === id ? { ...algo, enabled: !algo.enabled } : algo));
          const target = algos.find((algo) => algo.id === id);
          return {
            algos,
            runtime: {
              ...state.runtime,
              lastMessage: target
                ? `${target.name} is ${target.enabled ? "on" : "off"}. Open trades still wait for stop loss or take profit.`
                : state.runtime.lastMessage,
            },
          };
        }),
      saveManager: (next) =>
        set((state) => ({
          enabled: next.enabled,
          profiles: limitProfilesToAccess(sanitizeStrategyProfiles(next.profiles), state.allowedStrategies),
          selectedStrategyId: next.selectedStrategyId,
          scripts: next.scripts,
          globalRiskPct: next.globalRiskPct,
          managerMode: next.managerMode === "smc-ict" ? "smc-ict" : "smc-ict",
          managerPreset:
            next.managerPreset === "conservative" || next.managerPreset === "balanced" || next.managerPreset === "aggressive"
              ? next.managerPreset
              : "custom",
          runtime: {
            ...state.runtime,
            lastMessage: next.enabled
              ? next.profiles.some((profile) => profile.enabled)
                ? "Watching enabled strategies"
                : "Turn on a strategy"
              : "Strategy is off",
          },
        })),
      deleteAlgo: (id) =>
        set((state) => {
          const algos = state.algos.filter((algo) => algo.id !== id);
          const selectedAlgoId = state.selectedAlgoId === id ? algos[0]?.id ?? null : state.selectedAlgoId;
          const selected = algos.find((algo) => algo.id === selectedAlgoId);
          return {
            algos,
            selectedAlgoId,
            settings: editorFromAlgo(selected),
            runtime: { ...state.runtime, lastMessage: "Algo removed. Open trades still wait for stop loss or take profit." },
          };
        }),
      rememberOrder: (orderId, key) =>
        set((state) => ({
          orderIds: state.orderIds.includes(orderId) ? state.orderIds : [...state.orderIds, orderId],
          lastEntryAt: { ...state.lastEntryAt, [key]: Date.now() },
        })),
      forgetOrder: (orderId) => set((state) => ({ orderIds: state.orderIds.filter((id) => id !== orderId) })),
      setRuntime: (patch) => set((state) => ({ runtime: { ...state.runtime, ...patch } })),
    }),
    {
      name: "oft-strategy",
      version: 2,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (state) => ({
        enabled: state.enabled,
        settings: state.settings,
        algos: state.algos,
        selectedAlgoId: state.selectedAlgoId,
        profiles: state.profiles,
        selectedStrategyId: state.selectedStrategyId,
        scripts: state.scripts,
        globalRiskPct: state.globalRiskPct,
        managerMode: state.managerMode,
        managerPreset: state.managerPreset,
        orderIds: state.orderIds,
        lastEntryAt: state.lastEntryAt,
      }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<StrategyStore> & { settings?: SmcStrategySettings };
        const book = sanitizeStrategyBook(saved);
        const selected = book.algos.find((algo) => algo.id === book.selectedAlgoId);
        const profiles = sanitizeStrategyProfiles(saved.profiles, saved.settings?.strategies ?? book.algos[0]?.strategies);
        const selectedStrategyId =
          typeof saved.selectedStrategyId === "string" && profiles.some((profile) => profile.id === saved.selectedStrategyId)
            ? saved.selectedStrategyId
            : profiles[0]?.id ?? "chochReversal";
        return {
          ...current,
          enabled: book.enabled,
          algos: book.algos,
          selectedAlgoId: book.selectedAlgoId,
          profiles,
          selectedStrategyId,
          scripts: Array.isArray(saved.scripts) ? saved.scripts.filter((item) => typeof item === "string") : saved.settings?.scripts ?? [],
          globalRiskPct: typeof saved.globalRiskPct === "number" ? saved.globalRiskPct : 0.5,
          managerMode: "smc-ict",
          managerPreset:
            saved.managerPreset === "conservative" || saved.managerPreset === "balanced" || saved.managerPreset === "aggressive"
              ? saved.managerPreset
              : "custom",
          settings: selected ? editorFromAlgo(selected) : sanitizeSmcStrategySettings(saved.settings),
          orderIds: Array.isArray(saved.orderIds) ? saved.orderIds.filter((id) => typeof id === "string") : [],
          lastEntryAt: saved.lastEntryAt && typeof saved.lastEntryAt === "object" ? saved.lastEntryAt : {},
        };
      },
    }
  )
);

export function snapshotStrategyPreferences(): Record<string, unknown> {
  const state = useStrategyStore.getState();
  return {
    enabled: state.enabled,
    settings: state.settings,
    algos: state.algos,
    selectedAlgoId: state.selectedAlgoId,
    profiles: state.profiles,
    selectedStrategyId: state.selectedStrategyId,
    scripts: state.scripts,
    globalRiskPct: state.globalRiskPct,
    managerMode: state.managerMode,
    managerPreset: state.managerPreset,
    orderIds: state.orderIds,
    lastEntryAt: state.lastEntryAt,
  };
}

export function applyStrategyPreferences(saved: unknown): void {
  const current = useStrategyStore.getState();
  const merged = useStrategyStore.persist.getOptions().merge?.(saved, current) ?? current;
  useStrategyStore.setState(merged);
}

export function resetStrategyPreferences(): void {
  applyStrategyPreferences({
    enabled: false,
    settings: DEFAULT_SMC_STRATEGY_SETTINGS,
    algos: [],
    selectedAlgoId: null,
    profiles: defaultStrategyProfiles(),
    selectedStrategyId: "chochReversal",
    scripts: [],
    globalRiskPct: 0.5,
    managerMode: "smc-ict",
    managerPreset: "custom",
    orderIds: [],
    lastEntryAt: {},
  });
}
