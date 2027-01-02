"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useSessionStore } from "@/lib/session/SessionContext";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";
import { useStrategyStore } from "@/lib/store/strategyStore";
import { useUIStore } from "@/lib/store/uiStore";
import {
  applyStrategyPreset,
  catalogItem,
  defaultStrategyProfile,
  sanitizeStrategyProfile,
  type StrategyGroup,
  type StrategyManagerMode,
  type StrategyManagerPreset,
  type StrategyProfile,
} from "@/lib/engine/strategyProfiles";
import { StrategyDetail } from "./StrategyDetail";
import type { StrategyTab } from "./StrategyTabs";
import { StrategyFooter } from "./StrategyFooter";
import { StrategyManagerHeader } from "./StrategyManagerHeader";
import { StrategySidebar } from "./StrategySidebar";
import "./StrategyManager.css";

export function StrategyManager({ onClose }: { onClose: () => void }) {
  const savedEnabled = useStrategyStore((s) => s.enabled);
  const savedProfiles = useStrategyStore((s) => s.profiles);
  const savedSelected = useStrategyStore((s) => s.selectedStrategyId);
  const savedScripts = useStrategyStore((s) => s.scripts);
  const savedRisk = useStrategyStore((s) => s.globalRiskPct);
  const savedMode = useStrategyStore((s) => s.managerMode);
  const savedPreset = useStrategyStore((s) => s.managerPreset);
  const allowed = useStrategyStore((s) => s.allowedStrategies);
  const saveManager = useStrategyStore((s) => s.saveManager);
  const history = useChartOrderStore((s) => s.history);
  const symbol = useSessionStore((s) => s.symbol);
  const watchlist = useUIStore((s) => s.watchlist);

  const [enabled, setEnabled] = useState(savedEnabled);
  const [profiles, setProfiles] = useState(savedProfiles);
  const [selectedId, setSelectedId] = useState(savedSelected);
  const [scripts, setScripts] = useState(savedScripts.length ? savedScripts : symbol ? [symbol.toUpperCase()] : []);
  const [globalRiskPct, setGlobalRiskPct] = useState(savedRisk);
  const [mode, setMode] = useState<StrategyManagerMode>(savedMode);
  const [preset, setPreset] = useState<StrategyManagerPreset>(savedPreset);
  const [tab, setTab] = useState<StrategyTab>("details");
  const [ready, setReady] = useState(false);

  const available = useMemo(() => {
    const list = Array.from(new Set(Object.values(watchlist).flat().map((item) => item.toUpperCase())));
    if (symbol && !list.includes(symbol.toUpperCase())) list.unshift(symbol.toUpperCase());
    return list;
  }, [symbol, watchlist]);

  // Unassigned strategies stay in `profiles` so saving keeps their settings, but they are never shown.
  const visible = profiles.filter((profile) => allowed.includes(profile.baseId));
  const selected = visible.find((profile) => profile.id === selectedId) ?? visible[0];

  useEffect(() => {
    let cancelled = false;
    void useStrategyStore.persist.rehydrate().then(() => {
      if (cancelled) return;
      const state = useStrategyStore.getState();
      setEnabled(state.enabled);
      setProfiles(state.profiles);
      setSelectedId(state.selectedStrategyId);
      setScripts(state.scripts.length ? state.scripts : symbol ? [symbol.toUpperCase()] : []);
      setGlobalRiskPct(state.globalRiskPct);
      setMode(state.managerMode);
      setPreset(state.managerPreset);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  const markCustom = () => setPreset("custom");

  const patchSelected = (patch: Partial<StrategyProfile>) => {
    if (!selected) return;
    markCustom();
    setProfiles((current) => current.map((profile) => (profile.id === selected.id ? sanitizeStrategyProfile({ ...profile, ...patch }, profile) : profile)));
  };

  const addStrategy = () => {
    const base = selected;
    if (!base || profiles.length >= 20) return;
    const next = sanitizeStrategyProfile({
      ...base,
      id: `custom-${Date.now().toString(36)}`,
      name: `${base.name} copy`,
      custom: true,
      enabled: false,
    });
    setProfiles((current) => [...current, next]);
    setSelectedId(next.id);
    markCustom();
  };

  const resetSelected = () => {
    if (!selected) return;
    const catalog = catalogItem(selected.baseId);
    if (!catalog) return;
    patchSelected({ ...defaultStrategyProfile(catalog, selected.enabled), id: selected.id, name: selected.name, custom: selected.custom });
  };

  if (!ready || !selected) return null;

  return createPortal(
    <div className="sm-root">
      <div className="sm-shell" role="dialog" aria-modal="false" aria-labelledby="strategy-manager-title">
        <div id="strategy-manager-title" className="sm-sr">
          Strategy Manager
        </div>
        <StrategyManagerHeader
          enabled={enabled}
          profiles={visible}
          globalRiskPct={globalRiskPct}
          mode={mode}
          preset={preset}
          onEnabled={setEnabled}
          onRisk={(value) => {
            setGlobalRiskPct(value);
            markCustom();
            setProfiles((current) =>
              current.map((profile) =>
                sanitizeStrategyProfile(
                  {
                    ...profile,
                    slPct: value,
                    scriptRisk: Object.fromEntries(
                      Object.entries(profile.scriptRisk).map(([symbol, risk]) => [symbol, { ...risk, slPct: value }])
                    ),
                  },
                  profile
                )
              )
            );
          }}
          onMode={setMode}
          onPreset={(next) => {
            setPreset(next);
            if (next === "custom") return;
            setProfiles((current) => current.map((profile) => applyStrategyPreset(profile, next)));
          }}
          onAdd={addStrategy}
          onReset={resetSelected}
          onClose={onClose}
        />
        <div className="sm-body">
          <StrategySidebar
            profiles={visible}
            selectedId={selected.id}
            onSelect={setSelectedId}
            onToggle={(id) =>
              setProfiles((current) => current.map((profile) => (profile.id === id ? { ...profile, enabled: !profile.enabled } : profile)))
            }
            onToggleGroup={(group: StrategyGroup, next) =>
              setProfiles((current) => current.map((profile) => (profile.group === group && allowed.includes(profile.baseId) ? { ...profile, enabled: next } : profile)))
            }
            onConfigure={(id) => {
              setSelectedId(id);
              setTab("setup");
            }}
          />
          <StrategyDetail
            profile={selected}
            tab={tab}
            scripts={available}
            history={history}
            onTab={setTab}
            onChange={patchSelected}
            onCopy={addStrategy}
            onReset={resetSelected}
            onDelete={() => {
              if (!selected.custom) return;
              const next = profiles.filter((profile) => profile.id !== selected.id);
              setProfiles(next);
              setSelectedId(selected.baseId);
            }}
          />
        </div>
        <StrategyFooter
          scripts={scripts}
          available={available}
          onToggle={(item) => setScripts((current) => (current.includes(item) ? current.filter((symbol) => symbol !== item) : [...current, item]))}
          onCancel={onClose}
          onSave={() => {
            saveManager({
              enabled,
              profiles,
              selectedStrategyId: selected.id,
              scripts,
              globalRiskPct,
              managerMode: mode,
              managerPreset: preset,
            });
            onClose();
          }}
        />
      </div>
    </div>,
    document.body
  );
}
