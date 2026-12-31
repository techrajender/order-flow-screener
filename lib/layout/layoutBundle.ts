// ============================================================
// PORTABLE WORKSPACE LAYOUT BUNDLE
// Pure JSON serializer & validator for saving/opening complete
// chart + split/stack + per-pane SMC/settings + Grid layouts.
// ============================================================

import { sanitizeLayout, fitToScreen, type GridItem } from "@/lib/layout/gridPanels";

export const LAYOUT_BUNDLE_FORMAT = "order-flow-layout";
export const LAYOUT_BUNDLE_VERSION = 1;

export type BundleLayoutMode = "classic" | "grid";

export interface WorkspaceLayoutBundle<TChart = unknown> {
  format: typeof LAYOUT_BUNDLE_FORMAT;
  version: typeof LAYOUT_BUNDLE_VERSION;
  name: string;
  savedAt: number;
  mode: BundleLayoutMode;
  grid: GridItem[];
  chart?: TChart;
}

export function cleanLayoutName(raw: string, maxLen = 32): string {
  return raw.trim().replace(/\s+/g, " ").slice(0, maxLen);
}

export function layoutFilename(name: string): string {
  const slug = cleanLayoutName(name, 48)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "order-flow-layout"}.oflayout.json`;
}

export function buildLayoutBundle<TChart>(
  name: string,
  mode: BundleLayoutMode,
  grid: GridItem[],
  chart: TChart,
  savedAt = Date.now()
): WorkspaceLayoutBundle<TChart> {
  return {
    format: LAYOUT_BUNDLE_FORMAT,
    version: LAYOUT_BUNDLE_VERSION,
    name: cleanLayoutName(name) || "Untitled layout",
    savedAt,
    mode,
    grid: grid.map((item) => ({ ...item })),
    chart,
  };
}

export function parseLayoutBundle(
  raw: unknown
): { ok: true; bundle: WorkspaceLayoutBundle<unknown> } | { ok: false; error: string } {
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return { ok: false, error: "File is not valid JSON." };
    }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return { ok: false, error: "Invalid layout file structure." };
  }
  const data = obj as Partial<WorkspaceLayoutBundle<unknown>>;
  if (data.format !== LAYOUT_BUNDLE_FORMAT) {
    return { ok: false, error: "Not an Order Flow layout file." };
  }
  if (typeof data.version !== "number" || data.version !== LAYOUT_BUNDLE_VERSION) {
    return { ok: false, error: `Unsupported layout version (${String(data.version)}).` };
  }
  const name = typeof data.name === "string" ? cleanLayoutName(data.name) : "";
  if (!name) {
    return { ok: false, error: "Layout file is missing a name." };
  }
  const grid = Array.isArray(data.grid) ? fitToScreen(sanitizeLayout(data.grid)) : [];
  const mode: BundleLayoutMode = data.mode === "grid" ? "grid" : "classic";
  const savedAt = typeof data.savedAt === "number" && Number.isFinite(data.savedAt) ? data.savedAt : Date.now();
  return {
    ok: true,
    bundle: {
      format: LAYOUT_BUNDLE_FORMAT,
      version: LAYOUT_BUNDLE_VERSION,
      name,
      savedAt,
      mode,
      grid,
      chart: data.chart,
    },
  };
}
