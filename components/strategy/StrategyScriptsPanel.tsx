"use client";

import { useMemo, useState } from "react";
import {
  applyScriptRiskToSymbols,
  applyStrategyPreset,
  defaultScriptRisk,
  patchScriptRisk,
  scriptRiskFor,
  scriptRiskIsCustom,
  type StrategyManagerPreset,
  type StrategyProfile,
  type StrategyScriptRisk,
  type StrategySlTpMode,
} from "@/lib/engine/strategyProfiles";
import { StrategyScriptCard } from "./StrategyScriptCard";
import { StrategyScriptGroup } from "./StrategyScriptGroup";
import { StrategyScriptsBulkBar } from "./StrategyScriptsBulkBar";
import { StrategyScriptsToolbar } from "./StrategyScriptsToolbar";
import { StrategySection } from "./StrategySection";
import { STRATEGY_TOGGLE_HINTS } from "./strategyToggleHints";

export function StrategyScriptsPanel({
  profile,
  available,
  onChange,
}: {
  profile: StrategyProfile;
  available: string[];
  onChange: (patch: Partial<StrategyProfile>) => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [preset, setPreset] = useState<StrategyManagerPreset>("custom");
  const [bulkAction, setBulkAction] = useState<"enable" | "disable">("enable");
  const [bulkMode, setBulkMode] = useState<StrategySlTpMode>("rr");
  const [bulkReward, setBulkReward] = useState(2);
  const [bulkSl, setBulkSl] = useState(profile.slPct);
  const [bulkSlPoints, setBulkSlPoints] = useState(0);
  const [clipboard, setClipboard] = useState<StrategyScriptRisk | null>(null);

  // Enabled scripts stay listed even after they leave the watchlist, because they still trade.
  const active = [...available.filter((symbol) => profile.scripts.includes(symbol)), ...profile.scripts.filter((symbol) => !available.includes(symbol))];
  const inactive = available.filter((symbol) => !profile.scripts.includes(symbol));

  const toggleScript = (symbol: string, enabled: boolean) => {
    const key = symbol.toUpperCase();
    const scripts = enabled
      ? profile.scripts.includes(key) ? profile.scripts : [...profile.scripts, key]
      : profile.scripts.filter((item) => item !== key);
    onChange({
      scripts,
      scriptRisk: enabled && !profile.scriptRisk[key]
        ? { ...profile.scriptRisk, [key]: defaultScriptRisk(profile) }
        : profile.scriptRisk,
    });
  };

  const patchRisk = (symbol: string, patch: Partial<StrategyScriptRisk>) => {
    onChange({ scriptRisk: patchScriptRisk(profile, symbol, patch) });
    setPreset("custom");
  };

  const sourceRisk = useMemo(() => {
    const symbol = selected[0] ?? profile.scripts[0] ?? available[0];
    return symbol ? scriptRiskFor(profile, symbol) : defaultScriptRisk(profile);
  }, [available, profile, selected]);

  const applyAll = () => {
    onChange({ scriptRisk: applyScriptRiskToSymbols(profile, available, sourceRisk) });
  };

  const applyPreset = (next: StrategyManagerPreset) => {
    setPreset(next);
    if (next === "custom") return;
    const applied = applyStrategyPreset(profile, next);
    onChange({
      slPct: applied.slPct,
      tpPct: applied.tpPct,
      minLossPct: applied.minLossPct,
      maxLossPct: applied.maxLossPct,
      maxOpen: applied.maxOpen,
      scriptRisk: applyScriptRiskToSymbols(applied, available, defaultScriptRisk(applied)),
    });
  };

  const exportRisk = () => {
    const blob = new Blob([JSON.stringify({ scripts: profile.scripts, scriptRisk: profile.scriptRisk }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${profile.id}-scripts-risk.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const importRisk = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as { scripts?: unknown; scriptRisk?: unknown };
      onChange({
        scripts: Array.isArray(parsed.scripts) ? parsed.scripts.filter((item): item is string => typeof item === "string") : profile.scripts,
        scriptRisk: parsed.scriptRisk && typeof parsed.scriptRisk === "object" ? (parsed.scriptRisk as Record<string, StrategyScriptRisk>) : profile.scriptRisk,
      });
      setPreset("custom");
    } catch {
      return;
    }
  };

  const applyBulk = () => {
    if (!selected.length) return;
    const targets = selected.map((item) => item.toUpperCase());
    const scripts =
      bulkAction === "enable"
        ? Array.from(new Set([...profile.scripts, ...targets]))
        : profile.scripts.filter((item) => !targets.includes(item));
    const riskPatch =
      bulkMode === "points"
        ? { slTpMode: bulkMode, slPoints: bulkSlPoints, tpAuto: false }
        : bulkMode === "rr"
          ? { slTpMode: bulkMode, slPct: bulkSl, riskPct: bulkSl, riskReward: bulkReward, tpAuto: true }
          : { slTpMode: bulkMode, slPct: bulkSl, riskPct: bulkSl, tpAuto: false };
    onChange({
      scripts,
      scriptRisk: applyScriptRiskToSymbols(profile, targets, riskPatch),
    });
    setPreset("custom");
  };

  const selectAll = (symbols: string[], next: boolean) =>
    setSelected((current) => [...current.filter((item) => !symbols.includes(item)), ...(next ? symbols : [])]);

  const renderCard = (symbol: string, enabled: boolean) => (
    <StrategyScriptCard
      key={symbol}
      symbol={symbol}
      enabled={enabled}
      selected={selected.includes(symbol)}
      custom={scriptRiskIsCustom(profile, symbol)}
      risk={scriptRiskFor(profile, symbol)}
      onSelect={() =>
        setSelected((current) => (current.includes(symbol) ? current.filter((item) => item !== symbol) : [...current, symbol]))
      }
      onToggle={(checked) => toggleScript(symbol, checked)}
      onPatch={(patch) => patchRisk(symbol, patch)}
      onReset={() => patchRisk(symbol, defaultScriptRisk(profile))}
      onCopy={() => {
        if (clipboard && selected.includes(symbol)) {
          patchRisk(symbol, clipboard);
          return;
        }
        setClipboard(scriptRiskFor(profile, symbol));
      }}
    />
  );

  return (
    <StrategySection
      icon="Layers"
      title="Scripts & Risk"
      meta="Tickets stay open until stop loss or take profit"
      className="sm-scripts"
      action={
        <StrategyScriptsToolbar preset={preset} onPreset={applyPreset} onApplyAll={applyAll} onImport={importRisk} onExport={exportRisk} />
      }
    >
      <StrategyScriptsBulkBar
        action={bulkAction}
        mode={bulkMode}
        riskReward={bulkReward}
        slPct={bulkSl}
        slPoints={bulkSlPoints}
        selectedCount={selected.length}
        onAction={setBulkAction}
        onApply={applyBulk}
        onMode={setBulkMode}
        onRiskReward={setBulkReward}
        onSlPct={setBulkSl}
        onSlPoints={setBulkSlPoints}
      />
      <StrategyScriptGroup
        title="Active"
        count={active.length}
        info={STRATEGY_TOGGLE_HINTS.script}
        empty="No active scripts. Turn one on below to let this strategy trade it."
        allSelected={active.every((symbol) => selected.includes(symbol))}
        onSelectAll={(next) => selectAll(active, next)}
        className="sm-script-rows"
      >
        {active.map((symbol) => renderCard(symbol, true))}
      </StrategyScriptGroup>
      <StrategyScriptGroup
        title="Available"
        count={inactive.length}
        empty="Every watchlist script is active."
        allSelected={inactive.every((symbol) => selected.includes(symbol))}
        onSelectAll={(next) => selectAll(inactive, next)}
        className="sm-script-tiles"
      >
        {inactive.map((symbol) => renderCard(symbol, false))}
      </StrategyScriptGroup>
    </StrategySection>
  );
}
