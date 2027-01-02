"use client";

import { useState } from "react";
import { displaySymbol } from "@/lib/config/stocks";
import {
  DEFAULT_SMC_SETTINGS,
  SMC_SETTING_KEYS,
  type SmcBreakMode,
  type SmcFvgMitigationMode,
  type SmcLabelAlign,
  type SmcLabelAlignOverride,
  type SmcLineStyle,
  type SmcPresetId,
  type SmcSettings,
} from "@/lib/engine/smc";
import { formatActivePaneLabel, getActivePaneId, selectPaneSmc, useUIStore } from "@/lib/store/uiStore";
import { Icon } from "@/components/ui/Icons";
import { FitLabel, Menu, MenuCheckbox, MenuSection, Segmented, type InfoTipContent } from "@/components/ui/Primitives";

const SMC_INFO: Partial<Record<keyof SmcSettings, InfoTipContent>> = {
  enabled: {
    title: "SMC Market Structure",
    summary: "Causal (non-repainting) Smart Money Concepts overlay for Candlestick panes: structure breaks, liquidity, FVG, OB, P/D, and projection.",
    strategy: "Read top-down: external trend for bias, liquidity sweeps for entries, FVG/OB zones for refined retests, and CHoCH for trend shifts.",
  },
  showExternal: {
    title: "External Structure",
    summary: "Major swing highs/lows, BOS, CHoCH, and main Order Blocks defining the dominant trend.",
    strategy: "Align trades with external bias; avoid fighting fresh external BOS moves without a sweep and confirmation.",
  },
  showBos: {
    title: "Break of Structure (BOS)",
    summary: "Price breaks a swing high in an uptrend (or low in a downtrend), confirming trend continuation.",
    strategy: "Look for pullbacks into the OB or FVG created by the BOS leg to join the trend.",
  },
  showChoch: {
    title: "Change of Character (CHoCH)",
    summary: "First break against the current trend's protected swing high/low.",
    strategy: "Early warning of a potential reversal — strongest when it follows a liquidity sweep (BSL× / SSL×) at a key zone.",
  },
  showInternal: {
    title: "Internal Structure",
    summary: "Faster minor swings (iBOS / iCHoCH) inside the larger external leg.",
    strategy: "Helps time earlier pullback completions and entries inside an external trend.",
  },
  showLiquidityPools: {
    title: "Equal Highs / Lows (EQH / EQL)",
    summary: "Clusters of similar swing highs or lows where stop orders accumulate.",
    strategy: "Price is drawn to take resting stops above EQH or below EQL before committing to the next leg.",
  },
  showLiquiditySweeps: {
    title: "Liquidity Sweeps (BSL× / SSL×)",
    summary: "Marks wicks that spike past a liquidity pool and close back inside.",
    strategy: "Classic stop-hunt signal. Wait for rejection / CHoCH after BSL× (bearish bias) or SSL× (bullish bias).",
  },
  showFvg: {
    title: "Fair Value Gaps (FVG)",
    summary: "Three-candle imbalance left by rapid displacement where price didn't trade both sides.",
    strategy: "Acts as a pullback magnet. Price often fills 50% (midpoint) or the full gap before resuming in the displacement direction.",
  },
  showOrderBlocks: {
    title: "Order Blocks (+OB / -OB)",
    summary: "The last opposing candle before a strong displacement break of structure.",
    strategy: "Marks institutional origin zones. Look for price to retest the OB with declining momentum or rejection wicks.",
  },
  showPremiumDiscount: {
    title: "Premium / Discount / EQ 50%",
    summary: "Splits the active swing range at the 50% equilibrium line: upper half = Premium, lower half = Discount.",
    strategy: "Look for buys in Discount (below 50%) and sells in Premium (above 50%) for better risk-to-reward.",
  },
  showPredictionCandle: {
    title: "Projected Next Candle",
    summary: "Heuristic confluence candle (not ML) combining trend, sweeps, FVG/OB proximity, and momentum.",
    strategy: "Use only as a quick directional bias check alongside actual price action and confirmation.",
  },
  showPredictionHistory: {
    title: "Historical Ghosts & Accuracy",
    summary: "Causal past projections plotted with ✓ / × and overall hit rate (ACC).",
    strategy: "Check recent ACC% on your symbol/timeframe before relying on the projection bias.",
  },
};

const SMC_SWATCHES = ["#10b981", "#34d399", "#06b6d4", "#4f8cff", "#f59e0b", "#f97316", "#ef4444", "#fb7185", "#94a3b8"] as const;

const LINE_STYLE_OPTIONS: { value: SmcLineStyle; label: string }[] = [
  { value: "solid", label: "Solid" },
  { value: "dashed", label: "Dash" },
  { value: "dotted", label: "Dot" },
];

const WIDTH_OPTIONS = [1, 2, 3, 4].map((n) => ({ value: n, label: `${n}px` }));

const ALIGN_OPTIONS: { value: SmcLabelAlign; label: string }[] = [
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
];

const ALIGN_OVERRIDE_OPTIONS: { value: SmcLabelAlignOverride; label: string }[] = [
  { value: "default", label: "Auto" },
  { value: "left", label: "L" },
  { value: "center", label: "C" },
  { value: "right", label: "R" },
];

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="menu-row">
      <span>{label}</span>
      {children}
    </div>
  );
}

function SmcColorRow({
  label,
  value,
  allowEmpty = false,
  fallback,
  onChange,
}: {
  label: string;
  value: string;
  allowEmpty?: boolean;
  fallback?: string;
  onChange: (value: string) => void;
}) {
  const effective = value || fallback || "#94a3b8";
  const pickerValue = /^#[0-9a-fA-F]{6}$/.test(effective) ? effective : "#94a3b8";
  const isCustom = Boolean(value && !(SMC_SWATCHES as readonly string[]).includes(value));
  return (
    <div className="menu-row">
      <span>{label}</span>
      <div className="swatches" role="radiogroup" aria-label={label}>
        {allowEmpty && (
          <button
            type="button"
            role="radio"
            aria-checked={value === ""}
            title="Auto / inherit"
            className={`swatch is-theme ${value === "" ? "is-active" : ""}`}
            style={{ background: fallback || "#94a3b8" }}
            onClick={() => onChange("")}
          />
        )}
        {SMC_SWATCHES.slice(0, allowEmpty ? 5 : 6).map((color) => (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={value === color}
            title={color}
            className={`swatch ${value === color ? "is-active" : ""}`}
            style={{ background: color }}
            onClick={() => onChange(color)}
          />
        ))}
        <label
          className={`swatch swatch-picker ${isCustom ? "is-active" : ""}`}
          style={{ background: isCustom ? pickerValue : undefined }}
          title="Pick custom colour"
        >
          <input
            type="color"
            aria-label={`Custom ${label.toLowerCase()}`}
            value={pickerValue}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>
      </div>
    </div>
  );
}

function OpacitySlider({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const pct = Math.round(value * 100);
  return (
    <div className="menu-row">
      <div className="opacity-control opacity-control-full">
        <span>{label}</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={pct}
          onChange={(e) => onChange(Number(e.target.value) / 100)}
          aria-label={label}
        />
        <span className="opacity-value">{pct}%</span>
      </div>
    </div>
  );
}

function NumInput({
  label,
  value,
  min,
  max,
  step = 1,
  decimals = 0,
  suffix = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  decimals?: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  const fmt = (v: number) => (decimals === 0 ? String(Math.round(v)) : Number(v.toFixed(decimals)).toString());
  const [draft, setDraft] = useState(fmt(value));
  const [committed, setCommitted] = useState(fmt(value));
  if (fmt(value) !== committed) {
    setCommitted(fmt(value));
    setDraft(fmt(value));
  }
  const commit = (raw: string) => {
    const parsed = Number(raw.replaceAll(suffix, "").trim());
    if (!Number.isFinite(parsed)) {
      setDraft(fmt(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, parsed));
    const next = decimals === 0 ? Math.round(clamped) : Number(clamped.toFixed(decimals));
    onChange(next);
    setDraft(fmt(next));
  };
  return (
    <Row label={label}>
      <div className="stepper">
        <button type="button" disabled={value <= min} onClick={() => onChange(Math.max(min, Number((value - step).toFixed(decimals))))}>
          −
        </button>
        <label className="stepper-value">
          <input
            type="text"
            inputMode={decimals === 0 ? "numeric" : "decimal"}
            aria-label={label}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => commit(draft)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit(draft);
              }
            }}
          />
          {suffix && <span aria-hidden="true">{suffix}</span>}
        </label>
        <button type="button" disabled={value >= max} onClick={() => onChange(Math.min(max, Number((value + step).toFixed(decimals))))}>
          +
        </button>
      </div>
    </Row>
  );
}

function LabelInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Row label={label}>
      <input
        type="text"
        maxLength={14}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width: 90,
          height: 22,
          padding: "0 6px",
          border: "1px solid var(--glass-line)",
          borderRadius: "var(--radius-sm)",
          background: "var(--bg-panel-alt)",
          color: "var(--text-primary)",
          fontFamily: "var(--font-mono)",
          fontSize: 11.5,
        }}
      />
    </Row>
  );
}

/** SMC Market Structure settings menu — available only in Candlestick ("candle") chart view. */
export default function SmcSettingsMenu() {
  const activePaneId = useUIStore((s) => getActivePaneId(s));
  const paneLabel = useUIStore((s) => formatActivePaneLabel(s));
  const smc = useUIStore((s) => selectPaneSmc(s, activePaneId));
  const set = useUIStore((s) => s.setSmcSetting);
  const applyPreset = useUIStore((s) => s.applySmcPreset);
  const reset = useUIStore((s) => s.resetSmcSettings);
  const activeScript = useUIStore((s) => s.activeScript);
  const changed = SMC_SETTING_KEYS.filter((key) => smc[key] !== DEFAULT_SMC_SETTINGS[key]).length;
  const toggle = (key: keyof SmcSettings, label: string, hint?: string) => (
    <MenuCheckbox
      checked={Boolean(smc[key])}
      onChange={(v) => set(key, v as never)}
      label={label}
      hint={hint}
      info={SMC_INFO[key]}
    />
  );
  const preset = (id: SmcPresetId, label: string) => (
    <button type="button" className="ui-button chip" onClick={() => applyPreset(id)}>
      {label}
    </button>
  );

  return (
    <Menu
      buttonClassName={`chip ${smc.enabled ? "is-active" : ""}`}
      hint="SMC market structure settings (Candles view only)"
      label={
        <>
          <FitLabel icon={<Icon.Layers />}>SMC</FitLabel>
          {smc.enabled && <span className="chip-count">ON</span>}
        </>
      }
    >
      <div className="indicators-menu">
        <div className="menu-scope">
          <span>{paneLabel ? "SMC · Active pane" : "SMC · Candles only"}</span>
          <strong>{paneLabel ? `${displaySymbol(activeScript)} · ${paneLabel}` : displaySymbol(activeScript)}</strong>
        </div>

        {toggle("enabled", "Enable SMC Structure", "Non-repainting BOS, CHoCH, Liquidity, FVG, OB & Projection")}

        <div className="menu-row" style={{ gap: 4, flexWrap: "wrap" }}>
          {preset("allOn", "All On")}
          {preset("minimal", "Minimal")}
          {preset("liquidity", "Liquidity")}
          {preset("reset", "Reset")}
        </div>

        <MenuSection title="Structure" collapsible>
          {toggle("showExternal", "External structure", "Swing BOS / CHoCH, labels, and OBs")}
          {toggle("showBos", "Break of structure (BOS)")}
          {toggle("showChoch", "Change of character (CHoCH)")}
          {toggle("showSwingLabels", "Swing labels (HH / HL / LH / LL)")}
          {toggle("showInternal", "Internal structure (iBOS / iCHoCH)")}
          {toggle("internalSwingLabels", "Internal swing labels")}
          {toggle("internalOrderBlocks", "Internal order blocks (i±OB)")}
          <Row label="Break mode">
            <Segmented<SmcBreakMode>
              size="xs"
              value={smc.breakMode}
              onChange={(v) => set("breakMode", v)}
              options={[{ value: "close", label: "Close" }, { value: "wick", label: "Wick" }]}
              ariaLabel="SMC break confirmation mode"
            />
          </Row>
          {toggle("closedBarsOnly", "Closed bars only", "Prevent mid-bar flicker")}
          <NumInput label="Swing length" value={smc.swingLength} min={2} max={20} onChange={(v) => set("swingLength", v)} />
          <NumInput label="Internal length" value={smc.internalLength} min={1} max={10} onChange={(v) => set("internalLength", v)} />
          <NumInput label="Max breaks" value={smc.maxStructureBreaks} min={5} max={100} onChange={(v) => set("maxStructureBreaks", v)} />
          <NumInput label="Max internal breaks" value={smc.maxInternalBreaks} min={3} max={50} onChange={(v) => set("maxInternalBreaks", v)} />
        </MenuSection>

        <MenuSection title="Liquidity" collapsible>
          {toggle("showLiquidityPools", "Equal highs / lows (EQH / EQL)")}
          {toggle("showLiquiditySweeps", "Liquidity sweeps (BSL× / SSL×)")}
          <NumInput
            label="Tolerance"
            value={smc.liquidityTolerancePct}
            min={0.02}
            max={1}
            step={0.02}
            decimals={2}
            suffix="%"
            onChange={(v) => set("liquidityTolerancePct", v)}
          />
          {toggle("hideSweptLiquidity", "Hide swept pools")}
          {toggle("extendSweptLiquidity", "Extend swept pools")}
          <NumInput label="Max levels" value={smc.maxLiquidityLevels} min={2} max={40} onChange={(v) => set("maxLiquidityLevels", v)} />
        </MenuSection>

        <MenuSection title="Zones (FVG / OB / P-D)" collapsible>
          {toggle("showFvg", "Fair value gaps (FVG)")}
          {toggle("showBrokenFvg", "Keep filled FVGs")}
          {toggle("showFvgMidline", "FVG 50% midline")}
          <NumInput
            label="Min FVG size"
            value={smc.minFvgPct}
            min={0}
            max={1}
            step={0.005}
            decimals={3}
            suffix="%"
            onChange={(v) => set("minFvgPct", v)}
          />
          <Row label="FVG mitigation">
            <Segmented<SmcFvgMitigationMode>
              size="xs"
              value={smc.fvgMitigationMode}
              onChange={(v) => set("fvgMitigationMode", v)}
              options={[
                { value: "full", label: "Full" },
                { value: "midpoint", label: "50%" },
                { value: "touch", label: "Touch" },
              ]}
              ariaLabel="FVG mitigation mode"
            />
          </Row>
          {toggle("showOrderBlocks", "Order blocks (+OB / -OB)")}
          {toggle("hideMitigatedZones", "Hide mitigated OBs")}
          <NumInput label="Max zones" value={smc.maxZones} min={2} max={100} onChange={(v) => set("maxZones", v)} />
          {toggle("showPremiumDiscount", "Premium / Discount / EQ 50%")}
        </MenuSection>

        <MenuSection title="Next-Candle Projection" collapsible>
          {toggle("showPredictionCandle", "Projected next candle", "Heuristic SMC confluence (not ML)")}
          {toggle("showPredictionHistory", "Historical ghosts & ACC", "Causal past projections with ✓ / ×")}
          <NumInput label="History bars" value={smc.predictionHistoryCount} min={5} max={40} onChange={(v) => set("predictionHistoryCount", v)} />
          <SmcColorRow label="Bull fill" value={smc.predictionBullColor} onChange={(v) => set("predictionBullColor", v)} />
          <SmcColorRow label="Bear fill" value={smc.predictionBearColor} onChange={(v) => set("predictionBearColor", v)} />
          <SmcColorRow label="Flat fill" value={smc.predictionNeutralColor} onChange={(v) => set("predictionNeutralColor", v)} />
          <OpacitySlider label="Body opacity" value={smc.predictionOpacity} onChange={(v) => set("predictionOpacity", v)} />
          <SmcColorRow label="Border colour" value={smc.predictionBorderColor} allowEmpty fallback={smc.predictionBullColor} onChange={(v) => set("predictionBorderColor", v)} />
          <Row label="Border style">
            <Segmented size="xs" value={smc.predictionBorderStyle} options={LINE_STYLE_OPTIONS} onChange={(v) => set("predictionBorderStyle", v)} ariaLabel="Projection border style" />
          </Row>
          <Row label="Border width">
            <Segmented size="xs" value={smc.predictionBorderWidth} options={WIDTH_OPTIONS} onChange={(v) => set("predictionBorderWidth", v)} ariaLabel="Projection border width" />
          </Row>
          <OpacitySlider label="Border opacity" value={smc.predictionBorderOpacity} onChange={(v) => set("predictionBorderOpacity", v)} />
        </MenuSection>

        <MenuSection title="Style & Colours" collapsible>
          <SmcColorRow label="Bull colour" value={smc.bullColor} onChange={(v) => set("bullColor", v)} />
          <SmcColorRow label="Bear colour" value={smc.bearColor} onChange={(v) => set("bearColor", v)} />
          <Row label="BOS line">
            <Segmented size="xs" value={smc.bosLineStyle} options={LINE_STYLE_OPTIONS} onChange={(v) => set("bosLineStyle", v)} ariaLabel="BOS line style" />
          </Row>
          <OpacitySlider label="BOS opacity" value={smc.bosOpacity} onChange={(v) => set("bosOpacity", v)} />
          <Row label="CHoCH line">
            <Segmented size="xs" value={smc.chochLineStyle} options={LINE_STYLE_OPTIONS} onChange={(v) => set("chochLineStyle", v)} ariaLabel="CHoCH line style" />
          </Row>
          <Row label="CHoCH width">
            <Segmented size="xs" value={smc.chochLineWidth} options={WIDTH_OPTIONS} onChange={(v) => set("chochLineWidth", v)} ariaLabel="CHoCH line width" />
          </Row>
          <SmcColorRow label="Liquidity" value={smc.liquidityColor} onChange={(v) => set("liquidityColor", v)} />
          <OpacitySlider label="Swept opacity" value={smc.sweptLiquidityOpacity} onChange={(v) => set("sweptLiquidityOpacity", v)} />
          <SmcColorRow label="OB bull" value={smc.obBullColor} onChange={(v) => set("obBullColor", v)} />
          <SmcColorRow label="OB bear" value={smc.obBearColor} onChange={(v) => set("obBearColor", v)} />
          <OpacitySlider label="OB fill opacity" value={smc.obOpacity} onChange={(v) => set("obOpacity", v)} />
          <SmcColorRow label="FVG bull" value={smc.fvgBullColor} onChange={(v) => set("fvgBullColor", v)} />
          <SmcColorRow label="FVG bear" value={smc.fvgBearColor} onChange={(v) => set("fvgBearColor", v)} />
          <OpacitySlider label="FVG fill opacity" value={smc.fvgOpacity} onChange={(v) => set("fvgOpacity", v)} />
          <OpacitySlider label="Filled FVG" value={smc.brokenFvgOpacity} onChange={(v) => set("brokenFvgOpacity", v)} />
          <SmcColorRow label="Premium" value={smc.premiumColor} onChange={(v) => set("premiumColor", v)} />
          <SmcColorRow label="Discount" value={smc.discountColor} onChange={(v) => set("discountColor", v)} />
          <OpacitySlider label="P/D opacity" value={smc.pdOpacity} onChange={(v) => set("pdOpacity", v)} />
          <NumInput label="Label size" value={smc.labelSize} min={8} max={14} suffix="px" onChange={(v) => set("labelSize", v)} />
        </MenuSection>

        <MenuSection title="Labels" collapsible>
          <Row label="All labels">
            <Segmented<SmcLabelAlign>
              size="xs"
              value={smc.labelAlign}
              options={ALIGN_OPTIONS}
              onChange={(v) => set("labelAlign", v)}
              ariaLabel="Default SMC label alignment"
            />
          </Row>
          <Row label="P/D & EQ">
            <Segmented<SmcLabelAlignOverride>
              size="xs"
              value={smc.pdLabelAlign}
              options={ALIGN_OVERRIDE_OPTIONS}
              onChange={(v) => set("pdLabelAlign", v)}
              ariaLabel="Premium Discount label alignment"
            />
          </Row>
          <Row label="FVG">
            <Segmented<SmcLabelAlignOverride>
              size="xs"
              value={smc.fvgLabelAlign}
              options={ALIGN_OVERRIDE_OPTIONS}
              onChange={(v) => set("fvgLabelAlign", v)}
              ariaLabel="FVG label alignment"
            />
          </Row>
          <Row label="Order Blocks">
            <Segmented<SmcLabelAlignOverride>
              size="xs"
              value={smc.obLabelAlign}
              options={ALIGN_OVERRIDE_OPTIONS}
              onChange={(v) => set("obLabelAlign", v)}
              ariaLabel="Order Block label alignment"
            />
          </Row>
          <Row label="Liquidity">
            <Segmented<SmcLabelAlignOverride>
              size="xs"
              value={smc.liquidityLabelAlign}
              options={ALIGN_OVERRIDE_OPTIONS}
              onChange={(v) => set("liquidityLabelAlign", v)}
              ariaLabel="Liquidity pool label alignment"
            />
          </Row>
          <Row label="BOS / CHoCH">
            <Segmented<SmcLabelAlignOverride>
              size="xs"
              value={smc.structureLabelAlign}
              options={ALIGN_OVERRIDE_OPTIONS}
              onChange={(v) => set("structureLabelAlign", v)}
              ariaLabel="BOS and CHoCH label alignment"
            />
          </Row>
          <LabelInput label="BOS" value={smc.labelBos} onChange={(v) => set("labelBos", v)} />
          <LabelInput label="CHoCH" value={smc.labelChoch} onChange={(v) => set("labelChoch", v)} />
          <LabelInput label="EQH" value={smc.labelEqh} onChange={(v) => set("labelEqh", v)} />
          <LabelInput label="EQL" value={smc.labelEql} onChange={(v) => set("labelEql", v)} />
          <LabelInput label="BSL" value={smc.labelBsl} onChange={(v) => set("labelBsl", v)} />
          <LabelInput label="SSL" value={smc.labelSsl} onChange={(v) => set("labelSsl", v)} />
          <LabelInput label="FVG" value={smc.labelFvg} onChange={(v) => set("labelFvg", v)} />
          <LabelInput label="Bull OB" value={smc.labelObBull} onChange={(v) => set("labelObBull", v)} />
          <LabelInput label="Bear OB" value={smc.labelObBear} onChange={(v) => set("labelObBear", v)} />
        </MenuSection>

        <div className="menu-footer">
          <button type="button" className="ui-button chip" onClick={reset} disabled={!changed}>
            Reset SMC
          </button>
        </div>
      </div>
    </Menu>
  );
}
