/**
 * @jest-environment node
 */
import {
  LAYOUT_BUNDLE_FORMAT,
  LAYOUT_BUNDLE_VERSION,
  layoutFilename,
  parseLayoutBundle,
} from "@/lib/layout/layoutBundle";

describe("layoutBundle & full layout save/open/export/import", () => {
  it("generates safe filenames and validates layout bundle JSON", () => {
    expect(layoutFilename("BTC SMC Split (15m)")).toBe("btc-smc-split-15m.oflayout.json");
    expect(layoutFilename("   ")).toBe("order-flow-layout.oflayout.json");

    expect(parseLayoutBundle("not json").ok).toBe(false);
    expect(parseLayoutBundle({ format: "wrong", version: 1, name: "X" }).ok).toBe(false);
    expect(parseLayoutBundle({ format: LAYOUT_BUNDLE_FORMAT, version: 99, name: "X" }).ok).toBe(false);
    expect(parseLayoutBundle({ format: LAYOUT_BUNDLE_FORMAT, version: LAYOUT_BUNDLE_VERSION, name: "  " }).ok).toBe(false);
  });

  it("saves, exports, clears, imports, and restores split tree + per-pane SMC & settings", async () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => { map.set(key, String(value)); },
      removeItem: (key: string) => { map.delete(key); },
    };
    const origWindow = (globalThis as { window?: unknown }).window;
    const origLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;
    try {
      (globalThis as { window?: unknown }).window = { localStorage: storage };
      (globalThis as { localStorage?: unknown }).localStorage = storage;
      jest.resetModules();

      const uiMod = await import("@/lib/store/uiStore");
      const layoutMod = await import("@/lib/store/layoutStore");
      uiMod.hydrateUIPreferences();

      // Configure a split layout with independent SMC & indicator settings on pane-2.
      uiMod.useUIStore.getState().setSplitView("side");
      uiMod.useUIStore.getState().setActivePaneId("pane-2");
      uiMod.useUIStore.getState().setSmcSetting("enabled", true);
      uiMod.useUIStore.getState().setSmcSetting("swingLength", 9);
      uiMod.useUIStore.getState().setIndicator("backgroundGrid", false);
      uiMod.useUIStore.getState().updateChartPane("pane-2", { timeframe: "15m" });
      layoutMod.useLayoutStore.getState().setMode("grid");

      const id = layoutMod.useLayoutStore.getState().saveAs("My SMC Setup");
      expect(id).toBeTruthy();

      // Export portable JSON string.
      const bundle = layoutMod.useLayoutStore.getState().exportBundle(id!);
      const jsonText = JSON.stringify(bundle);

      // Reset everything to single classic defaults.
      uiMod.useUIStore.getState().setSplitView("off");
      uiMod.useUIStore.getState().setIndicator("backgroundGrid", true);
      layoutMod.useLayoutStore.getState().setMode("classic");
      layoutMod.useLayoutStore.getState().remove(id!);
      expect(uiMod.useUIStore.getState().chartLayout.type).toBe("leaf");

      // Import the JSON file back and confirm everything restores cleanly.
      const imported = layoutMod.useLayoutStore.getState().importBundle(jsonText);
      expect(imported.ok).toBe(true);
      if (imported.ok) expect(imported.name).toBe("My SMC Setup");

      const ui = uiMod.useUIStore.getState();
      expect(layoutMod.useLayoutStore.getState().mode).toBe("grid");
      expect(ui.chartLayout.type).toBe("split");
      expect(uiMod.selectPaneSmc(ui, "pane-2")).toMatchObject({ enabled: true, swingLength: 9 });
      expect(uiMod.selectPaneSmc(ui, "pane-main").enabled).toBe(false);
      expect(uiMod.selectPaneIndicators(ui, "pane-2").backgroundGrid).toBe(false);
      expect(uiMod.selectPaneIndicators(ui, "pane-main").backgroundGrid).toBe(true);
    } finally {
      if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else (globalThis as { window?: unknown }).window = origWindow;
      if (origLocalStorage === undefined) delete (globalThis as { localStorage?: unknown }).localStorage;
      else (globalThis as { localStorage?: unknown }).localStorage = origLocalStorage;
      jest.resetModules();
    }
  });
});
