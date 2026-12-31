"use client";

import { useRef, useState } from "react";
import { useLayoutStore, MAX_SAVED_LAYOUTS } from "@/lib/store/layoutStore";
import { countLeaves } from "@/lib/engine/chartLayout";
import { GRID_PRESETS } from "@/lib/layout/gridPanels";
import { layoutFilename } from "@/lib/layout/layoutBundle";
import { Icon } from "@/components/ui/Icons";
import { Menu, MenuSection, Segmented } from "@/components/ui/Primitives";

// Layout mode, presets, saved layouts, and portable JSON export/import.
// Saved layouts persist in this browser AND include the split/stack tree,
// per-pane SMC/indicator/style overrides, and Grid panel arrangement.

export default function LayoutMenu() {
  const mode = useLayoutStore((s) => s.mode);
  const editing = useLayoutStore((s) => s.editing);
  const saved = useLayoutStore((s) => s.saved);
  const activeId = useLayoutStore((s) => s.activeId);
  const dirty = useLayoutStore((s) => s.dirty);
  const setMode = useLayoutStore((s) => s.setMode);
  const setEditing = useLayoutStore((s) => s.setEditing);
  const applyPreset = useLayoutStore((s) => s.applyPreset);
  const saveAs = useLayoutStore((s) => s.saveAs);
  const saveActive = useLayoutStore((s) => s.saveActive);
  const load = useLayoutStore((s) => s.load);
  const remove = useLayoutStore((s) => s.remove);
  const exportBundle = useLayoutStore((s) => s.exportBundle);
  const importBundle = useLayoutStore((s) => s.importBundle);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const active = saved.find((s) => s.id === activeId);
  const isGrid = mode === "grid";

  const flashStatus = (msg: string) => {
    setError(null);
    setStatus(msg);
  };

  const submit = () => {
    if (!name.trim()) return setError("Give the layout a name");
    const exists = saved.some((s) => s.name.toLowerCase() === name.trim().toLowerCase());
    if (!exists && saved.length >= MAX_SAVED_LAYOUTS) return setError(`Up to ${MAX_SAVED_LAYOUTS} layouts; delete one first`);
    saveAs(name);
    flashStatus(`Saved “${name.trim()}”`);
    setName("");
  };

  const downloadJson = (id?: string) => {
    const bundle = exportBundle(id);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = layoutFilename(bundle.name);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    flashStatus(`Exported ${layoutFilename(bundle.name)}`);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const result = importBundle(text);
      if (!result.ok) {
        setStatus(null);
        setError(result.error);
      } else {
        flashStatus(`Opened “${result.name}”`);
      }
    } catch {
      setStatus(null);
      setError("Could not read layout file.");
    }
  };

  return (
    <Menu
      hint="Layout"
      label={
        <>
          <Icon.Grid />
          <span className="hide-compact">{active ? active.name : isGrid ? "Grid" : "Layout"}</span>
          {dirty && <span className="layout-dirty" aria-label="Unsaved changes" />}
        </>
      }
    >
      <div className="layout-menu">
        <div className="layout-menu-row">
          <Segmented
            size="xs"
            value={mode}
            onChange={setMode}
            options={[
              { value: "classic", label: "Classic", title: "Fixed terminal layout" },
              { value: "grid", label: "Grid", title: "Your own arrangement of panels" },
            ]}
            ariaLabel="Layout mode"
          />
          {isGrid && (
            <button type="button" className={`ui-button chip ${editing ? "is-active" : ""}`} onClick={() => setEditing(!editing)}>
              {editing ? "Done editing" : "Edit layout"}
            </button>
          )}
        </div>

        {isGrid && (
          <MenuSection title="Start from a preset">
            <div className="layout-presets">
              {GRID_PRESETS.map((preset) => (
                <button key={preset.id} type="button" className="layout-preset" onClick={() => applyPreset(preset.id)} title={`${preset.description}. Replaces the current grid.`}>
                  <PresetThumb layout={preset.layout} />
                  <span>{preset.name}</span>
                </button>
              ))}
            </div>
          </MenuSection>
        )}

        <MenuSection title={`Saved layouts · ${saved.length}/${MAX_SAVED_LAYOUTS}`}>
          {saved.length === 0 && <div className="layout-empty">Save the current split charts, SMC, settings, and panels to open later.</div>}
          {saved.map((entry) => {
            const panes = entry.chart?.chartLayout ? countLeaves(entry.chart.chartLayout) : 1;
            return (
              <div key={entry.id} className={`layout-saved ${entry.id === activeId ? "is-active" : ""}`}>
                <button
                  type="button"
                  className="layout-saved-load"
                  onClick={() => {
                    load(entry.id);
                    flashStatus(`Opened “${entry.name}”`);
                  }}
                >
                  <PresetThumb layout={entry.layout} />
                  <span className="layout-saved-name">{entry.name}</span>
                  <span className="layout-saved-meta">{panes > 1 ? `${panes} panes` : (entry.mode ?? "grid")}</span>
                  {entry.id === activeId && <small>{dirty ? "edited" : "in use"}</small>}
                </button>
                <button
                  type="button"
                  className="layout-saved-action"
                  aria-label={`Export ${entry.name}`}
                  title="Export as JSON file"
                  onClick={() => downloadJson(entry.id)}
                >
                  <Icon.Download />
                </button>
                <button type="button" className="layout-saved-delete" aria-label={`Delete ${entry.name}`} title="Delete" onClick={() => remove(entry.id)}>
                  <Icon.Close />
                </button>
              </div>
            );
          })}
          {active && (
            <button
              type="button"
              className={`ui-button chip layout-update ${dirty ? "is-primary" : ""}`}
              onClick={() => {
                saveActive();
                flashStatus(`Updated “${active.name}”`);
              }}
            >
              Update “{active.name}”
            </button>
          )}
        </MenuSection>

        <form
          className="layout-save"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input
            value={name}
            maxLength={32}
            placeholder="Name this layout"
            aria-label="Layout name"
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
              setStatus(null);
            }}
          />
          <button type="submit" className="ui-button chip">Save as</button>
        </form>

        <div className="layout-file-actions">
          <button type="button" className="ui-button chip" onClick={() => downloadJson()}>
            <Icon.Download /> Export .json
          </button>
          <button type="button" className="ui-button chip" onClick={() => fileInputRef.current?.click()}>
            <Icon.Upload /> Import .json
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: "none" }}
            onChange={handleFileChange}
          />
        </div>

        {error && <div className="layout-error">{error}</div>}
        {status && <div className="layout-status">{status}</div>}
        <div className="layout-footnote">Includes split/stack panes, per-pane SMC &amp; settings, and Grid panels. Saved in browser or .json file.</div>
      </div>
    </Menu>
  );
}

/** Miniature of a layout on a 12×24 grid. */
function PresetThumb({ layout }: { layout: readonly { i: string; x: number; y: number; w: number; h: number }[] }) {
  const rows = Math.max(24, ...layout.map((item) => item.y + item.h));
  return (
    <svg className="layout-thumb" viewBox={`0 0 12 ${rows}`} preserveAspectRatio="none" aria-hidden>
      {layout.map((item) => (
        <rect
          key={item.i}
          x={item.x + 0.25}
          y={item.y + 0.4}
          width={item.w - 0.5}
          height={item.h - 0.8}
          rx={0.6}
          className={item.i === "footprint" ? "is-main" : ""}
        />
      ))}
    </svg>
  );
}
