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
import { StrategyScriptsBulkBar } from "./StrategyScriptsBulkBar";
import { StrategyScriptsToolbar } from "./StrategyScriptsToolbar";
import { StrategySection } from "./StrategySection";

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

  const enabledCount = profile.scripts.length;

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

  return (
    <StrategySection icon="Layers" title="Scripts & Risk" meta="Size, stop and target for each script" className="sm-scripts">
      <p>Quantity, stop, target, and max open are set on each enabled script. Tickets stay open until stop loss or take profit.</p>
      <StrategyScriptsToolbar
        total={available.length}
        enabled={enabledCount}
        preset={preset}
        onPreset={applyPreset}
        onApplyAll={applyAll}
        onImport={importRisk}
        onExport={exportRisk}
      />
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
      <div className="sm-script-risk">
        {available.map((symbol) => (
          <StrategyScriptCard
            key={symbol}
            symbol={symbol}
            enabled={profile.scripts.includes(symbol)}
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
        ))}
      </div>
    </StrategySection>
  );
}
