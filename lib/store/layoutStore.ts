import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import {
  DEFAULT_PRESET,
  findFreeSpot,
  fitToScreen,
  GRID_PRESETS,
  sanitizeLayout,
  type GridItem,
  type GridPanelId,
} from "@/lib/layout/gridPanels";
import {
  buildLayoutBundle,
  cleanLayoutName,
  parseLayoutBundle,
  type WorkspaceLayoutBundle,
} from "@/lib/layout/layoutBundle";
import {
  captureChartSnapshot,
  sanitizeChartSnapshot,
  useUIStore,
  type ChartSnapshot,
} from "@/lib/store/uiStore";

// Workspace layout: "classic" is the fixed terminal layout; "grid" is the
// user's own arrangement. Named layouts capture both the grid arrangement AND
// the chart split/stack tree, per-pane SMC/settings, and script settings, and
// can be saved in the browser or exported/imported as portable JSON files.

export type LayoutMode = "classic" | "grid";

export interface SavedLayout {
  id: string;
  name: string;
  mode?: LayoutMode;
  layout: GridItem[];
  chart?: ChartSnapshot;
  savedAt: number;
}

export const MAX_SAVED_LAYOUTS = 12;

export interface LayoutStore {
  mode: LayoutMode;
  editing: boolean; // not persisted
  layout: GridItem[];
  saved: SavedLayout[];
  activeId: string | null; // saved layout the working copy came from
  dirty: boolean; // working copy differs from activeId
  setMode: (mode: LayoutMode) => void;
  setEditing: (editing: boolean) => void;
  setLayout: (layout: GridItem[]) => void;
  addPanel: (id: GridPanelId) => void;
  removePanel: (id: GridPanelId) => void;
  applyPreset: (presetId: string) => void;
  saveAs: (name: string) => string | null;
  saveActive: () => void;
  load: (id: string) => void;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
  exportBundle: (id?: string) => WorkspaceLayoutBundle<ChartSnapshot>;
  importBundle: (raw: unknown) => { ok: true; id: string; name: string } | { ok: false; error: string };
}

const sameLayout = (a: GridItem[], b: GridItem[]) => {
  if (a.length !== b.length) return false;
  const key = (l: GridItem[]) => JSON.stringify([...l].sort((x, y) => x.i.localeCompare(y.i)).map(({ i, x, y, w, h }) => [i, x, y, w, h]));
  return key(a) === key(b);
};

const cleanName = (name: string) => cleanLayoutName(name, 32);

const newId = () => `layout-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export const useLayoutStore = create<LayoutStore>()(
  persist(
    (set, get) => ({
      mode: "classic",
      editing: false,
      layout: DEFAULT_PRESET.layout.map((item) => ({ ...item })),
      saved: [],
      activeId: null,
      dirty: false,

      setMode: (mode) => set({ mode, editing: false }),
      setEditing: (editing) => set({ editing }),

      setLayout: (next) => {
        const layout = fitToScreen(sanitizeLayout(next));
        const { saved, activeId } = get();
        const active = saved.find((s) => s.id === activeId);
        set({ layout, dirty: active ? !sameLayout(active.layout, layout) : false });
      },

      addPanel: (id) => {
        const { layout } = get();
        if (layout.some((item) => item.i === id)) return;
        get().setLayout([...layout, findFreeSpot(layout, id)]);
      },

      removePanel: (id) => get().setLayout(get().layout.filter((item) => item.i !== id)),

      applyPreset: (presetId) => {
        const preset = GRID_PRESETS.find((p) => p.id === presetId);
        if (!preset) return;
        set({ layout: preset.layout.map((item) => ({ ...item })), activeId: null, dirty: false });
      },

      saveAs: (rawName) => {
        const name = cleanName(rawName);
        if (!name) return null;
        const { saved, layout, mode } = get();
        const chart = captureChartSnapshot();
        const existing = saved.find((s) => s.name.toLowerCase() === name.toLowerCase());
        if (existing) {
          // Same name overwrites, so users don't pile up near-duplicates.
          set({
            saved: saved.map((s) =>
              s.id === existing.id
                ? { ...s, mode, layout: layout.map((i) => ({ ...i })), chart, savedAt: Date.now() }
                : s
            ),
            activeId: existing.id,
            dirty: false,
          });
          return existing.id;
        }
        if (saved.length >= MAX_SAVED_LAYOUTS) return null;
        const entry: SavedLayout = {
          id: newId(),
          name,
          mode,
          layout: layout.map((i) => ({ ...i })),
          chart,
          savedAt: Date.now(),
        };
        set({ saved: [...saved, entry], activeId: entry.id, dirty: false });
        return entry.id;
      },

      saveActive: () => {
        const { activeId, saved, layout, mode } = get();
        if (!activeId) return;
        const chart = captureChartSnapshot();
        set({
          saved: saved.map((s) =>
            s.id === activeId
              ? { ...s, mode, layout: layout.map((i) => ({ ...i })), chart, savedAt: Date.now() }
              : s
          ),
          dirty: false,
        });
      },

      load: (id) => {
        const entry = get().saved.find((s) => s.id === id);
        if (!entry) return;
        if (entry.chart) useUIStore.getState().applyChartSnapshot(entry.chart);
        set({
          layout: fitToScreen(sanitizeLayout(entry.layout)),
          activeId: id,
          dirty: false,
          editing: false,
          mode: entry.mode ?? "grid",
        });
      },

      rename: (id, rawName) => {
        const name = cleanName(rawName);
        if (!name) return;
        set({ saved: get().saved.map((s) => (s.id === id ? { ...s, name } : s)) });
      },

      remove: (id) => {
        const { saved, activeId } = get();
        set({ saved: saved.filter((s) => s.id !== id), activeId: activeId === id ? null : activeId, dirty: activeId === id ? false : get().dirty });
      },

      exportBundle: (id) => {
        const { saved, activeId, mode, layout } = get();
        const entry = id ? saved.find((s) => s.id === id) : undefined;
        const fallbackName = saved.find((s) => s.id === activeId)?.name ?? "Current layout";
        if (entry) {
          return buildLayoutBundle(
            entry.name,
            entry.mode ?? "grid",
            entry.layout,
            entry.chart ?? captureChartSnapshot(),
            entry.savedAt
          );
        }
        return buildLayoutBundle(fallbackName, mode, layout, captureChartSnapshot());
      },

      importBundle: (raw) => {
        const parsed = parseLayoutBundle(raw);
        if (!parsed.ok) return parsed;
        const { bundle } = parsed;
        const { saved } = get();
        const existing = saved.find((s) => s.name.toLowerCase() === bundle.name.toLowerCase());
        if (!existing && saved.length >= MAX_SAVED_LAYOUTS) {
          return { ok: false, error: `Up to ${MAX_SAVED_LAYOUTS} saved layouts; delete one first.` };
        }
        const chart = bundle.chart ? sanitizeChartSnapshot(bundle.chart) : undefined;
        const grid = bundle.grid.length > 0 ? bundle.grid : get().layout;
        const id = existing?.id ?? newId();
        const entry: SavedLayout = {
          id,
          name: bundle.name,
          mode: bundle.mode,
          layout: grid.map((i) => ({ ...i })),
          chart,
          savedAt: Date.now(),
        };
        const nextSaved = existing
          ? saved.map((s) => (s.id === existing.id ? entry : s))
          : [...saved, entry];
        if (chart) useUIStore.getState().applyChartSnapshot(chart);
        set({
          saved: nextSaved,
          activeId: id,
          dirty: false,
          editing: false,
          mode: bundle.mode,
          layout: grid.map((i) => ({ ...i })),
        });
        return { ok: true, id, name: bundle.name };
      },
    }),
    {
      name: "oft-layouts",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      // Hydrated after mount (see Terminal) so server markup stays stable.
      skipHydration: true,
      partialize: (state) => ({
        mode: state.mode,
        layout: state.layout,
        saved: state.saved,
        activeId: state.activeId,
        dirty: state.dirty,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<LayoutStore>;
        const saved = Array.isArray(p.saved)
          ? p.saved
              .filter((s): s is SavedLayout => !!s && typeof s.id === "string" && typeof s.name === "string")
              .slice(0, MAX_SAVED_LAYOUTS)
              .map((s) => ({
                ...s,
                name: cleanName(s.name) || "Untitled",
                mode: s.mode === "classic" || s.mode === "grid" ? s.mode : "grid",
                layout: fitToScreen(sanitizeLayout(s.layout)),
                chart: s.chart ? sanitizeChartSnapshot(s.chart) : undefined,
              }))
          : [];
        const layout = fitToScreen(sanitizeLayout(p.layout));
        return {
          ...current,
          mode: p.mode === "grid" ? "grid" : "classic",
          layout: layout.length ? layout : current.layout,
          saved,
          activeId: saved.some((s) => s.id === p.activeId) ? (p.activeId as string) : null,
          dirty: Boolean(p.dirty),
        };
      },
    }
  )
);

export function snapshotLayoutPreferences(state: LayoutStore = useLayoutStore.getState()): Record<string, unknown> {
  return {
    mode: state.mode,
    layout: state.layout,
    saved: state.saved,
    activeId: state.activeId,
    dirty: state.dirty,
  };
}

export function applyLayoutPreferences(saved: unknown): void {
  const current = useLayoutStore.getState();
  const merged = useLayoutStore.persist.getOptions().merge?.(saved, current) ?? current;
  useLayoutStore.setState(merged);
}

export function resetLayoutPreferences(): void {
  applyLayoutPreferences(snapshotLayoutPreferences(useLayoutStore.getInitialState()));
}
