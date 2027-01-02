"use client";

import { useState } from "react";
import {
  ABSORPTION_KEYS,
  ABSORPTION_LIMITS,
  ABSORPTION_RATIO_PRESETS,
  ABSORPTION_SHARE_PRESETS,
  ABSORPTION_SLACK_OPTIONS,
  ABSORPTION_WARMUP_PRESETS,
  ABSORPTION_WINDOW_PRESETS,
  DEFAULT_ABSORPTION,
} from "@/lib/engine/microstructure";
import {
  DEFAULT_IMBALANCE,
  DEFAULT_SR_STYLE,
  IMBALANCE_KEYS,
  IMBALANCE_MIN_VOLUME_LIMITS,
  IMBALANCE_MIN_VOLUME_PRESETS,
  SR_STYLE_KEYS,
  ZONE_BORDER_WIDTHS,
  type ImbalanceMode,
  type ZoneBorderStyle,
} from "@/lib/engine/imbalance";
import {
  CANDLE_VA_BORDER_WIDTHS,
  CANDLE_VA_KEYS,
  CANDLE_VA_OPACITY_LIMITS,
  CANDLE_VA_PCT_LIMITS,
  CANDLE_VA_PCT_PRESETS,
  DEFAULT_CANDLE_VA,
  type CandleVaBorderColorMode,
  type CandleVaBorderStyle,
  type CandleVaColorMode,
} from "@/lib/engine/candleValueArea";
import {
  BIG_TRADE_AGE_MAX,
  BIG_TRADE_AGE_MIN,
  BIG_TRADE_AGE_PRESETS,
  DEFAULT_CANDLE_POC_COLOR,
  DEFAULT_INDICATORS,
  IMBALANCE_RATIO_MAX,
  IMBALANCE_RATIO_MIN,
  IMBALANCE_RATIO_PRESETS,
  IMBALANCE_RATIO_STEP,
  ORDER_FLOW_INDICATOR_KEYS,
  clampBigTradeMaxAgeSec,
  clampImbalanceRatio,
  formatBubbleAge,
  formatActivePaneLabel,
  getActivePaneId,
  selectPaneAbsorption,
  selectPaneCandleVa,
  selectPaneImbalance,
  selectPaneIndicators,
  selectPaneSrStyle,
  useUIStore,
  type IndicatorSettings,
} from "@/lib/store/uiStore";
import { displaySymbol } from "@/lib/config/stocks";
import { Icon } from "@/components/ui/Icons";
import { FitLabel, Menu, MenuCheckbox, MenuSection, Segmented, type InfoTipContent } from "@/components/ui/Primitives";

const ORDER_FLOW_INFO: Partial<Record<keyof IndicatorSettings, InfoTipContent>> = {
  vwap: {
    title: "Session VWAP",
    summary: "Volume-weighted average price calculated across the current UTC session.",
    strategy: "Institutional fair-value benchmark. Above VWAP favors buyers on pullbacks; below VWAP favors sellers on retests.",
  },
  vwapBands: {
    title: "VWAP Deviation Bands (±1σ / ±2σ)",
    summary: "Standard-deviation envelopes around Session VWAP showing how stretched price is.",
    strategy: "In ranges, ±2σ often marks mean-reversion extremes back toward VWAP. In strong trends, price walks along ±1σ.",
  },
  sessionPoc: {
    title: "Session Point of Control (POC)",
    summary: "The single price level with the highest executed volume in the current session.",
    strategy: "Acts as a magnet when price is balancing and a key flip level when price breaks away with delta.",
  },
  valueArea: {
    title: "Session Value Area (VAH / VAL)",
    summary: "Price range holding 60%, 70%, or 80% of the session's total volume.",
    strategy: "Mean reversion looks for failed breaks outside VAH/VAL returning to POC; acceptance outside suggests trend continuation.",
  },
  sessionHighLow: {
    title: "Session High / Low",
    summary: "Current session extreme high and low reference lines.",
    strategy: "Stops and liquidity cluster just beyond session extremes — watch for sweeps + absorption or clean breakouts.",
  },
  supportResistance: {
    title: "Support / Resistance Zones",
    summary: "Zones projected from stacked imbalances until a later candle trades through them. Broken zones fade.",
    strategy: "Fresh active zones mark aggressive demand/supply. Look for absorption or rejection when price retests an unbroken zone.",
  },
  imbalances: {
    title: "Imbalance Highlights",
    summary: "Highlights bid or ask volume when one side dominates by your configured ratio (e.g. 3×).",
    strategy: "Shows aggressive conviction. Imbalances that immediately fail (price reverses through them) often signal trapped traders.",
  },
  stackedImbalances: {
    title: "Stacked Imbalances",
    summary: "Marks 2+ consecutive price levels dominated by the same aggressive side inside one candle.",
    strategy: "Strong directional push. Often acts as short-term support (buy stack) or resistance (sell stack) on pullback.",
  },
  candlePoc: {
    title: "Candle POC",
    summary: "Outlines each candle's busiest individual price level.",
    strategy: "POC near a wick extreme often shows trapped breakout traders or absorption; rising POCs confirm bullish control.",
  },
  deltaChange: {
    title: "Change in Delta (Δ Delta)",
    summary: "Current candle's delta minus the previous candle's delta, shown above each candle.",
    strategy: "Tracks momentum acceleration. A sharp flip from negative to positive delta signals buyers seizing control.",
  },
  bigTrades: {
    title: "Big Prints",
    summary: "Bubbles marking single aggressive market orders far larger than the average print, sized by notional.",
    strategy: "Watch reaction: big prints at highs/lows that fail to move price signal passive absorption; big prints breaking levels confirm impulse.",
  },
  liquidations: {
    title: "Liquidations (Long & Short) — How It Works",
    summary:
      "Yes — price can go down after a short liquidation cluster, though during the liquidation itself the forced orders push price up (and vice versa for longs).",
    steps: [
      {
        heading: "1. During the Short Liquidation (Fuel Up)",
        bullets: [
          "A short trader borrowed/sold high and needs to buy back to close.",
          "When price spikes into their liquidation price, the exchange submits a forced market BUY.",
          "That buying pushes price up (green liquidation bubbles). Long liquidations are the mirror: forced market SELLs pushing price down (red bubbles).",
        ],
      },
      {
        heading: "2. What Happens After the Shorts Are Wiped Out",
        bullets: [
          "Watch reaction, not just the bubble — compare exhaustion vs continuation below.",
        ],
      },
    ],
    table: [
      {
        scenario: "Exhaustion / Sweep (Price drops)",
        tone: "sell",
        footprint:
          "Big green short-liq bubbles print above a prior high or swing high → heavy selling absorption (ABS) holds the price → candles leave a top wick → delta turns negative / close drops back below the level",
        direction:
          "Price goes down (the forced buyers are spent; smart sellers filled their shorts into the squeeze)",
      },
      {
        scenario: "Continuation / Squeeze (Price keeps going up)",
        tone: "buy",
        footprint:
          "Green short-liq bubbles keep printing and candles keep closing higher with strong positive delta and thin selling",
        direction:
          "Price stays up / pushes higher (still triggering more shorts & breakout buyers)",
      },
    ],
    note: "Hide after timer: 30s suits scalping fresh flow · 5m (300s) keeps recent flush clusters visible for context · Off keeps all loaded bubbles. Mirror the same logic for long liquidations (red).",
  },
  absorption: {
    title: "Absorption",
    summary: "Flags heavy aggressive buying or selling hitting a single level that refuses to break.",
    strategy: "Bid absorption at support suggests buyers absorbing sellers (potential bounce); offer absorption at resistance suggests capped upside.",
  },
  icebergs: {
    title: "Icebergs",
    summary: "Diamond markers showing a resting order level that kept refilling far beyond its displayed book size.",
    strategy: "Signals hidden institutional limit orders defending a price. Trade with the defending side once aggressive flow slows.",
  },
  priorDay: {
    title: "Previous Day Levels",
    summary: "Yesterday's UTC session POC, VAH, VAL, and VWAP reference lines.",
    strategy: "High-timeframe magnets and bounce/rejection levels — especially pPOC and pVAH/pVAL at the new day open.",
  },
  nakedPocs: {
    title: "Naked POCs",
    summary: "Older daily POCs that price has never traded back to touch.",
    strategy: "Price often gravitates back to fill untested liquidity at naked POCs; watch for reactions on first touch.",
  },
};

const CANDLE_VA_INFO: InfoTipContent = {
  title: "Candle Value Area",
  summary: "Highlights the price band containing your chosen percentage (default 70%) of each candle's volume.",
  strategy: "Shows where most business happened inside each bar. Breakouts away from overlapping value areas signal imbalance and trend.",
};

const SWATCHES = [null, "#1e40af", "#a68bff", "#4f8cff", "#2fd897", "#ff9f43", "#ff5c74", "#f2f3f5"] as const;

function Swatches({
  value,
  onChange,
  label,
  fallback,
  allowTheme = true,
  allowCustomPicker = false,
  showPalette = true,
  opacity,
  onOpacityChange,
  opacityLabel,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  label: string;
  fallback: string;
  allowTheme?: boolean;
  allowCustomPicker?: boolean;
  showPalette?: boolean;
  opacity?: number;
  onOpacityChange?: (opacity: number) => void;
  opacityLabel?: string;
}) {
  const colors = allowTheme ? SWATCHES : SWATCHES.filter((color) => color !== null);
  const pickerValue = value && /^#[0-9a-fA-F]{6}$/.test(value) ? value : (DEFAULT_CANDLE_VA.color ?? "#4f8cff");
  const isCustomColor = Boolean(value && !(colors as readonly (string | null)[]).includes(value));
  const hasOpacity = opacity !== undefined && onOpacityChange !== undefined;
  const opacityPct = hasOpacity ? Math.round(opacity * 100) : 100;
  return (
    <div className={hasOpacity ? "menu-row menu-row-stack" : "menu-row"}>
      {showPalette && (
        <div className={hasOpacity ? "ratio-controls" : undefined} style={hasOpacity ? undefined : { display: "contents" }}>
          <span>{label}</span>
          <div className="swatches" role="radiogroup" aria-label={label}>
            {colors.map((color) => (
              <button
                key={color ?? "theme"}
                type="button"
                role="radio"
                aria-checked={value === color}
                aria-label={color ?? "Theme default"}
                title={color ?? "Theme default"}
                className={`swatch ${value === color ? "is-active" : ""} ${color === null ? "is-theme" : ""}`}
                style={{ background: color ?? fallback }}
                onClick={() => onChange(color)}
              />
            ))}
            {allowCustomPicker && (
              <label
                className={`swatch swatch-picker ${isCustomColor ? "is-active" : ""}`}
                style={{ background: isCustomColor ? pickerValue : undefined }}
                title="Pick custom colour"
              >
                <input
                  type="color"
                  aria-label={`Custom ${label.toLowerCase()}`}
                  value={pickerValue}
                  onChange={(event) => onChange(event.target.value)}
                />
              </label>
            )}
          </div>
        </div>
      )}
      {hasOpacity && (
        <div className="opacity-control opacity-control-full">
          <span>{showPalette ? "Opacity" : `${label} opacity`}</span>
          <input
            type="range"
            min={Math.round(CANDLE_VA_OPACITY_LIMITS.min * 100)}
            max={Math.round(CANDLE_VA_OPACITY_LIMITS.max * 100)}
            step={Math.round(CANDLE_VA_OPACITY_LIMITS.step * 100)}
            value={opacityPct}
            onChange={(event) => onOpacityChange(Number(event.target.value) / 100)}
            aria-label={opacityLabel ?? `${label} opacity`}
          />
          <span className="opacity-value">{opacityPct}%</span>
        </div>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="menu-row">
      <span>{label}</span>
      {children}
    </div>
  );
}

function formatNumber(value: number, decimals = 1): string {
  return Number.isInteger(value) ? String(value) : Number(value.toFixed(decimals)).toString();
}

function NumberStepper({
  value,
  min,
  max,
  step,
  suffix = "",
  label,
  onChange,
  decimals = 1,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  label: string;
  onChange: (value: number) => void;
  decimals?: number;
}) {
  const clamp = (raw: number) => {
    const snapped = Math.round(raw / step) * step;
    return Math.min(max, Math.max(min, Number(snapped.toFixed(decimals))));
  };
  const formatted = formatNumber(value, decimals);
  const [draft, setDraft] = useState(formatted);
  const [committed, setCommitted] = useState(formatted);
  if (formatted !== committed) {
    setCommitted(formatted);
    setDraft(formatted);
  }

  const commit = (raw: string) => {
    const cleaned = suffix ? raw.replaceAll(suffix, "") : raw;
    const parsed = Number(cleaned.trim());
    if (!Number.isFinite(parsed)) {
      setDraft(formatNumber(value, decimals));
      return;
    }
    const next = clamp(parsed);
    onChange(next);
    setDraft(formatNumber(next, decimals));
  };

  return (
    <div className="stepper">
      <button
        type="button"
        aria-label={`Decrease ${label.toLowerCase()}`}
        disabled={value <= min}
        onClick={() => onChange(clamp(value - step))}
      >
        −
      </button>
      <label className="stepper-value">
        <input
          type="text"
          inputMode={step >= 1 ? "numeric" : "decimal"}
          aria-label={label}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => commit(draft)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit(draft);
            }
          }}
        />
        {suffix && <span aria-hidden="true">{suffix}</span>}
      </label>
      <button
        type="button"
        aria-label={`Increase ${label.toLowerCase()}`}
        disabled={value >= max}
        onClick={() => onChange(clamp(value + step))}
      >
        +
      </button>
    </div>
  );
}

function SettingsSubgroup({
  title,
  onReset,
  resetDisabled,
  children,
}: {
  title: string;
  onReset?: () => void;
  resetDisabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="menu-subgroup">
      <div className="menu-subgroup-header">
        <span>{title}</span>
        {onReset && (
          <button
            type="button"
            className="ui-button menu-inline-reset"
            onClick={onReset}
            disabled={resetDisabled}
          >
            Default
          </button>
        )}
      </div>
      {children}
    </div>
  );
}

function HideAfterControl({
  label,
  value,
  ariaLabel,
  onChange,
}: {
  label: string;
  value: number;
  ariaLabel: string;
  onChange: (seconds: number) => void;
}) {
  return (
    <div className="menu-row menu-row-stack">
      <div className="ratio-controls">
        <span>{label}</span>
        <NumberStepper
          value={value}
          min={BIG_TRADE_AGE_MIN}
          max={BIG_TRADE_AGE_MAX}
          step={1}
          suffix="s"
          decimals={0}
          label={ariaLabel}
          onChange={(v) => onChange(clampBigTradeMaxAgeSec(v))}
        />
      </div>
      <Segmented
        size="xs"
        value={value}
        onChange={onChange}
        options={BIG_TRADE_AGE_PRESETS.map((n) => ({ value: n, label: formatBubbleAge(n) }))}
        ariaLabel={`${ariaLabel} presets`}
      />
    </div>
  );
}

/** Order-flow analytics and signal settings (VWAP, session levels, imbalances, bubbles, microstructure). */
export default function IndicatorsMenu() {
  const activePaneId = useUIStore((s) => getActivePaneId(s));
  const paneLabel = useUIStore((s) => formatActivePaneLabel(s));
  const ind = useUIStore((s) => selectPaneIndicators(s, activePaneId));
  const set = useUIStore((s) => s.setIndicator);
  const absorption = useUIStore((s) => selectPaneAbsorption(s, activePaneId));
  const setAbsorption = useUIStore((s) => s.setAbsorption);
  const resetAbsorption = useUIStore((s) => s.resetAbsorption);
  const imbalance = useUIStore((s) => selectPaneImbalance(s, activePaneId));
  const setImbalance = useUIStore((s) => s.setImbalance);
  const resetImbalance = useUIStore((s) => s.resetImbalance);
  const srStyle = useUIStore((s) => selectPaneSrStyle(s, activePaneId));
  const setSrStyle = useUIStore((s) => s.setSupportResistanceStyle);
  const resetSrStyle = useUIStore((s) => s.resetSupportResistanceStyle);
  const candleVa = useUIStore((s) => selectPaneCandleVa(s, activePaneId));
  const setCandleVa = useUIStore((s) => s.setCandleValueArea);
  const resetCandleVa = useUIStore((s) => s.resetCandleValueArea);
  const activeScript = useUIStore((s) => s.activeScript);
  const reset = useUIStore((s) => s.resetOrderFlowIndicators);
  const scriptLabel = paneLabel ? `${displaySymbol(activeScript)} · ${paneLabel}` : displaySymbol(activeScript);
  const toggle = (key: keyof IndicatorSettings, label: string, hint?: string) => (
    <MenuCheckbox
      checked={Boolean(ind[key])}
      onChange={(v) => set(key, v as never)}
      label={label}
      hint={hint}
      info={ORDER_FLOW_INFO[key]}
    />
  );
  const anyImbalance = ind.imbalances || ind.stackedImbalances || ind.supportResistance;
  const imbOptChanged = IMBALANCE_KEYS.filter((key) => imbalance[key] !== DEFAULT_IMBALANCE[key]).length;
  const imbChanged =
    imbOptChanged +
    (ind.imbalanceRatio !== DEFAULT_INDICATORS.imbalanceRatio ? 1 : 0) +
    (ind.stackedLevels !== DEFAULT_INDICATORS.stackedLevels ? 1 : 0);
  const vaChanged = CANDLE_VA_KEYS.filter((key) => candleVa[key] !== DEFAULT_CANDLE_VA[key]).length;
  const srChanged = SR_STYLE_KEYS.filter((key) => srStyle[key] !== DEFAULT_SR_STYLE[key]).length;
  const absChanged =
    ABSORPTION_KEYS.filter((key) => absorption[key] !== DEFAULT_ABSORPTION[key]).length +
    (ind.absorptionMaxAgeSec !== DEFAULT_INDICATORS.absorptionMaxAgeSec ? 1 : 0);
  const iceChanged = ind.icebergMaxAgeSec !== DEFAULT_INDICATORS.icebergMaxAgeSec ? 1 : 0;
  const changed = ORDER_FLOW_INDICATOR_KEYS.filter((key) => {
    if (!ind.candlePoc && key === "candlePocColor") return false;
    if (!anyImbalance && (key === "imbalanceRatio" || key === "stackedLevels")) return false;
    if (!ind.bigTrades && key === "bigTradeMaxAgeSec") return false;
    if (!ind.liquidations && (key === "longLiquidationMaxAgeSec" || key === "shortLiquidationMaxAgeSec")) return false;
    if (!ind.absorption && key === "absorptionMaxAgeSec") return false;
    if (!ind.icebergs && key === "icebergMaxAgeSec") return false;
    return ind[key] !== DEFAULT_INDICATORS[key];
  }).length
    + (ind.absorption ? ABSORPTION_KEYS.filter((key) => absorption[key] !== DEFAULT_ABSORPTION[key]).length : 0)
    + (anyImbalance ? imbOptChanged : 0)
    + (ind.supportResistance ? srChanged : 0)
    + (candleVa.enabled ? vaChanged : 1);

  return (
    <Menu
      buttonClassName="chip"
      hint="Order flow settings"
      label={
        <>
          <FitLabel icon={<Icon.Sliders />}>Order Flow</FitLabel>
          {changed > 0 && <span className="chip-count">{changed}</span>}
        </>
      }
    >
      <div className="indicators-menu">
        <div className="menu-scope">
          <span>Saved for</span>
          <strong>{scriptLabel}</strong>
        </div>
        <MenuSection title="VWAP" collapsible>
          {toggle("vwap", "Session VWAP", "Volume-weighted average price")}
          {toggle("vwapBands", "Deviation bands", "±1σ and ±2σ around VWAP")}
          <Swatches label="Colour" value={ind.vwapColor} onChange={(v) => set("vwapColor", v)} fallback="var(--vwap)" />
        </MenuSection>

        <MenuSection title="Session" collapsible>
          {toggle("sessionPoc", "Point of control", "Highest-volume price of the session")}
          {toggle("valueArea", "Value area", "VAH / VAL lines and shading")}
          <Row label="Value area size">
            <Segmented
              size="xs"
              value={ind.valueAreaPct}
              onChange={(v) => set("valueAreaPct", v)}
              options={[{ value: 0.6, label: "60%" }, { value: 0.7, label: "70%" }, { value: 0.8, label: "80%" }]}
              ariaLabel="Value area size"
            />
          </Row>
          {toggle("sessionHighLow", "Session high / low")}
          <Swatches label="POC colour" value={ind.pocColor} onChange={(v) => set("pocColor", v)} fallback="var(--poc)" />
        </MenuSection>

        <MenuSection title="Support / Resistance" collapsible>
          {toggle("supportResistance", "Support / resistance", "Stacked-imbalance zones drawn to the right until price breaks them")}
          {ind.supportResistance && (
            <SettingsSubgroup title="S/R zone style" onReset={resetSrStyle} resetDisabled={!srChanged}>
              <Swatches
                label="Live support"
                value={srStyle.supportColor}
                onChange={(v) => setSrStyle("supportColor", v)}
                fallback={imbalance.buyColor ?? "var(--buy)"}
                allowCustomPicker
              />
              <Swatches
                label="Live resistance"
                value={srStyle.resistanceColor}
                onChange={(v) => setSrStyle("resistanceColor", v)}
                fallback={imbalance.sellColor ?? "var(--sell)"}
                allowCustomPicker
              />
              <Swatches
                label="Live fill"
                value={null}
                onChange={() => {}}
                fallback="var(--buy)"
                showPalette={false}
                opacity={srStyle.liveOpacity}
                onOpacityChange={(v) => setSrStyle("liveOpacity", v)}
                opacityLabel="Live support and resistance fill opacity"
              />
              <div className="menu-row menu-row-stack">
                <span>Live border</span>
                <Segmented<ZoneBorderStyle>
                  size="xs"
                  value={srStyle.liveBorderStyle}
                  onChange={(v) => setSrStyle("liveBorderStyle", v)}
                  options={[
                    { value: "solid", label: "Solid" },
                    { value: "dashed", label: "Dashed" },
                    { value: "dotted", label: "Dotted" },
                    { value: "none", label: "None" },
                  ]}
                  ariaLabel="Live support and resistance border style"
                />
              </div>
              {srStyle.liveBorderStyle !== "none" && (
                <Swatches
                  label="Live border"
                  value={null}
                  onChange={() => {}}
                  fallback="var(--buy)"
                  showPalette={false}
                  opacity={srStyle.liveBorderOpacity}
                  onOpacityChange={(v) => setSrStyle("liveBorderOpacity", v)}
                  opacityLabel="Live support and resistance border opacity"
                />
              )}
              <Swatches
                label="Completed support"
                value={srStyle.completedSupportColor}
                onChange={(v) => setSrStyle("completedSupportColor", v)}
                fallback={srStyle.supportColor ?? imbalance.buyColor ?? "var(--buy)"}
                allowCustomPicker
              />
              <Swatches
                label="Completed resistance"
                value={srStyle.completedResistanceColor}
                onChange={(v) => setSrStyle("completedResistanceColor", v)}
                fallback={srStyle.resistanceColor ?? imbalance.sellColor ?? "var(--sell)"}
                allowCustomPicker
              />
              <Swatches
                label="Completed fill"
                value={null}
                onChange={() => {}}
                fallback="var(--buy)"
                showPalette={false}
                opacity={srStyle.completedOpacity}
                onOpacityChange={(v) => setSrStyle("completedOpacity", v)}
                opacityLabel="Completed support and resistance fill opacity"
              />
              <div className="menu-row menu-row-stack">
                <span>Completed border</span>
                <Segmented<ZoneBorderStyle>
                  size="xs"
                  value={srStyle.completedBorderStyle}
                  onChange={(v) => setSrStyle("completedBorderStyle", v)}
                  options={[
                    { value: "solid", label: "Solid" },
                    { value: "dashed", label: "Dashed" },
                    { value: "dotted", label: "Dotted" },
                    { value: "none", label: "None" },
                  ]}
                  ariaLabel="Completed support and resistance border style"
                />
              </div>
              {srStyle.completedBorderStyle !== "none" && (
                <Swatches
                  label="Completed border"
                  value={null}
                  onChange={() => {}}
                  fallback="var(--buy)"
                  showPalette={false}
                  opacity={srStyle.completedBorderOpacity}
                  onOpacityChange={(v) => setSrStyle("completedBorderOpacity", v)}
                  opacityLabel="Completed support and resistance border opacity"
                />
              )}
              {(srStyle.liveBorderStyle !== "none" || srStyle.completedBorderStyle !== "none") && (
                <Row label="Border width">
                  <Segmented
                    size="xs"
                    value={srStyle.borderWidth}
                    onChange={(v) => setSrStyle("borderWidth", v)}
                    options={ZONE_BORDER_WIDTHS.map((n) => ({ value: n, label: `${n}px` }))}
                    ariaLabel="Support and resistance border width"
                  />
                </Row>
              )}
            </SettingsSubgroup>
          )}
        </MenuSection>

        <MenuSection title="Imbalance" collapsible>
          {toggle("imbalances", "Imbalance highlights", "Bold bid/ask when one side dominates")}
          {toggle("stackedImbalances", "Stacked imbalances", "Consecutive imbalanced levels")}
          {anyImbalance && (
            <SettingsSubgroup title="Imbalance settings" onReset={resetImbalance} resetDisabled={!imbChanged}>
              <Row label="Comparison">
                <Segmented<ImbalanceMode>
                  size="xs"
                  value={imbalance.mode}
                  onChange={(v) => setImbalance("mode", v)}
                  options={[
                    { value: "horizontal", label: "Horizontal" },
                    { value: "diagonal", label: "Diagonal" },
                  ]}
                  ariaLabel="Imbalance comparison mode"
                />
              </Row>
              <div className="menu-row menu-row-stack">
                <span>Imbalance ratio</span>
                <div className="ratio-controls">
                  <Segmented
                    size="xs"
                    value={ind.imbalanceRatio}
                    onChange={(v) => set("imbalanceRatio", v)}
                    options={IMBALANCE_RATIO_PRESETS.map((n) => ({ value: n, label: `${n}×` }))}
                    ariaLabel="Imbalance ratio presets"
                  />
                  <NumberStepper
                    value={ind.imbalanceRatio}
                    min={IMBALANCE_RATIO_MIN}
                    max={IMBALANCE_RATIO_MAX}
                    step={IMBALANCE_RATIO_STEP}
                    suffix="×"
                    label="Imbalance ratio"
                    onChange={(v) => set("imbalanceRatio", clampImbalanceRatio(v))}
                  />
                </div>
              </div>
              <Row label="Min stacked levels">
                <Segmented
                  size="xs"
                  value={ind.stackedLevels}
                  onChange={(v) => set("stackedLevels", v)}
                  options={[2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }))}
                  ariaLabel="Minimum stacked levels"
                />
              </Row>
              <div className="menu-row menu-row-stack">
                <span>Min volume</span>
                <div className="ratio-controls">
                  <Segmented
                    size="xs"
                    value={imbalance.minVolume}
                    onChange={(v) => setImbalance("minVolume", v)}
                    options={IMBALANCE_MIN_VOLUME_PRESETS.map((n) => ({ value: n, label: n === 0 ? "Off" : String(n) }))}
                    ariaLabel="Imbalance minimum volume presets"
                  />
                  <NumberStepper
                    value={imbalance.minVolume}
                    min={IMBALANCE_MIN_VOLUME_LIMITS.min}
                    max={IMBALANCE_MIN_VOLUME_LIMITS.max}
                    step={IMBALANCE_MIN_VOLUME_LIMITS.step}
                    label="Imbalance minimum volume"
                    onChange={(v) => setImbalance("minVolume", v)}
                  />
                </div>
              </div>
              <MenuCheckbox
                checked={imbalance.zeroAsImbalance}
                onChange={(v) => setImbalance("zeroAsImbalance", v)}
                label="Zero opposite counts"
                hint="Flag volume when the opposite side is 0"
              />
              <Swatches
                label="Buy colour"
                value={imbalance.buyColor}
                onChange={(v) => setImbalance("buyColor", v)}
                fallback="var(--buy)"
              />
              <Swatches
                label="Sell colour"
                value={imbalance.sellColor}
                onChange={(v) => setImbalance("sellColor", v)}
                fallback="var(--sell)"
              />
            </SettingsSubgroup>
          )}
        </MenuSection>

        <MenuSection title="Candle" collapsible>
          {toggle("candlePoc", "Candle POC", "Outline each candle's busiest level")}
          {ind.candlePoc && (
            <Swatches
              label="Candle POC colour"
              value={ind.candlePocColor ?? DEFAULT_CANDLE_POC_COLOR}
              onChange={(v) => set("candlePocColor", v ?? DEFAULT_CANDLE_POC_COLOR)}
              fallback={DEFAULT_CANDLE_POC_COLOR}
              allowTheme={false}
            />
          )}
          <MenuCheckbox
            checked={candleVa.enabled}
            onChange={(v) => setCandleVa("enabled", v)}
            label="Candle value area"
            info={CANDLE_VA_INFO}
            hint="Per-candle VAH / VAL band around each candle's POC"
          />
          {candleVa.enabled && (
            <SettingsSubgroup title="Candle VA settings" onReset={resetCandleVa} resetDisabled={!vaChanged}>
              <div className="menu-row menu-row-stack">
                <span>Value area %</span>
                <div className="ratio-controls">
                  <Segmented
                    size="xs"
                    value={candleVa.pct}
                    onChange={(v) => setCandleVa("pct", v)}
                    options={CANDLE_VA_PCT_PRESETS.map((n) => ({ value: n, label: `${n}%` }))}
                    ariaLabel="Candle value area percentage presets"
                  />
                  <NumberStepper
                    value={candleVa.pct}
                    min={CANDLE_VA_PCT_LIMITS.min}
                    max={CANDLE_VA_PCT_LIMITS.max}
                    step={CANDLE_VA_PCT_LIMITS.step}
                    suffix="%"
                    label="Candle value area percentage"
                    decimals={0}
                    onChange={(v) => setCandleVa("pct", v)}
                  />
                </div>
              </div>
              <div className="menu-row menu-row-stack">
                <span>Colour by</span>
                <Segmented<CandleVaColorMode>
                  size="xs"
                  value={candleVa.colorMode}
                  onChange={(v) => setCandleVa("colorMode", v)}
                  options={[
                    { value: "candle", label: "Candle" },
                    { value: "delta", label: "Delta" },
                    { value: "custom", label: "Custom" },
                  ]}
                  ariaLabel="Candle value area colour mode"
                />
              </div>
              <Swatches
                label="Colour"
                value={candleVa.color}
                onChange={(v) => setCandleVa("color", v)}
                fallback="var(--poc)"
                allowCustomPicker
                showPalette={candleVa.colorMode === "custom"}
                opacity={candleVa.opacity}
                onOpacityChange={(v) => setCandleVa("opacity", v)}
                opacityLabel="Candle value area opacity"
              />
              <div className="menu-row menu-row-stack">
                <span>Border</span>
                <Segmented<CandleVaBorderStyle>
                  size="xs"
                  value={candleVa.borderStyle}
                  onChange={(v) => setCandleVa("borderStyle", v)}
                  options={[
                    { value: "solid", label: "Solid" },
                    { value: "dashed", label: "Dashed" },
                    { value: "dotted", label: "Dotted" },
                    { value: "none", label: "None" },
                  ]}
                  ariaLabel="Candle value area border style"
                />
              </div>
              {candleVa.borderStyle !== "none" && (
                <>
                  <Row label="Border width">
                    <Segmented
                      size="xs"
                      value={candleVa.borderWidth}
                      onChange={(v) => setCandleVa("borderWidth", v)}
                      options={CANDLE_VA_BORDER_WIDTHS.map((n) => ({ value: n, label: `${n}px` }))}
                      ariaLabel="Candle value area border width"
                    />
                  </Row>
                  <div className="menu-row menu-row-stack">
                    <span>Border colour by</span>
                    <Segmented<CandleVaBorderColorMode>
                      size="xs"
                      value={candleVa.borderColorMode}
                      onChange={(v) => setCandleVa("borderColorMode", v)}
                      options={[
                        { value: "same", label: "Same" },
                        { value: "candle", label: "Candle" },
                        { value: "delta", label: "Delta" },
                        { value: "custom", label: "Custom" },
                      ]}
                      ariaLabel="Candle value area border colour mode"
                    />
                  </div>
                  <Swatches
                    label="Border"
                    value={candleVa.borderColor}
                    onChange={(v) => setCandleVa("borderColor", v)}
                    fallback={candleVa.color ?? "var(--poc)"}
                    allowCustomPicker
                    showPalette={candleVa.borderColorMode === "custom"}
                    opacity={candleVa.borderOpacity}
                    onOpacityChange={(v) => setCandleVa("borderOpacity", v)}
                    opacityLabel="Candle value area border opacity"
                  />
                </>
              )}
            </SettingsSubgroup>
          )}
          {toggle("deltaChange", "Change in delta", "This candle's delta minus the previous candle, at the top-middle of every candle")}
        </MenuSection>

        <MenuSection title="Bubbles" collapsible>
          {toggle("bigTrades", "Big prints", "Large executed trades, sized by notional")}
          <Row label="Minimum size">
            <Segmented
              size="xs"
              value={ind.bigTradeRatio}
              onChange={(v) => set("bigTradeRatio", v)}
              options={[5, 10, 20, 50].map((n) => ({ value: n, label: `${n}×` }))}
              ariaLabel="Minimum big print size versus the average print"
            />
          </Row>
          {ind.bigTrades && (
            <HideAfterControl
              label="Hide after"
              value={ind.bigTradeMaxAgeSec}
              ariaLabel="Big print hide seconds"
              onChange={(v) => set("bigTradeMaxAgeSec", v)}
            />
          )}
          {toggle("liquidations", "Liquidations", "Forced closes, ringed, sized by notional (perps)")}
          {ind.liquidations && (
            <div className="menu-subgroup">
              <HideAfterControl
                label="Long hide after"
                value={ind.longLiquidationMaxAgeSec}
                ariaLabel="Long liquidation hide seconds"
                onChange={(v) => set("longLiquidationMaxAgeSec", v)}
              />
              <HideAfterControl
                label="Short hide after"
                value={ind.shortLiquidationMaxAgeSec}
                ariaLabel="Short liquidation hide seconds"
                onChange={(v) => set("shortLiquidationMaxAgeSec", v)}
              />
            </div>
          )}
          {toggle("venueBadges", "Venue logos", "Show which exchange each bubble came from (multi-venue)")}
        </MenuSection>

        <MenuSection title="Microstructure" collapsible>
          {toggle("absorption", "Absorption", "Heavy aggressive volume at a price that held")}
          {ind.absorption && (
            <SettingsSubgroup title="Absorption settings" onReset={resetAbsorption} resetDisabled={!absChanged}>
              <div className="menu-row menu-row-stack">
                <span>Window</span>
                <div className="ratio-controls">
                  <Segmented
                    size="xs"
                    value={Math.round(absorption.windowMs / 1000)}
                    onChange={(sec) => setAbsorption("windowMs", sec * 1000)}
                    options={ABSORPTION_WINDOW_PRESETS.map((sec) => ({ value: sec, label: `${sec}s` }))}
                    ariaLabel="Absorption window presets"
                  />
                  <NumberStepper
                    value={Math.round(absorption.windowMs / 1000)}
                    min={ABSORPTION_LIMITS.windowMs.min / 1000}
                    max={ABSORPTION_LIMITS.windowMs.max / 1000}
                    step={ABSORPTION_LIMITS.windowMs.step / 1000}
                    suffix="s"
                    label="Absorption window seconds"
                    decimals={0}
                    onChange={(sec) => setAbsorption("windowMs", sec * 1000)}
                  />
                </div>
              </div>
              <div className="menu-row menu-row-stack">
                <span>Min ratio</span>
                <div className="ratio-controls">
                  <Segmented
                    size="xs"
                    value={absorption.minRatio}
                    onChange={(v) => setAbsorption("minRatio", v)}
                    options={ABSORPTION_RATIO_PRESETS.map((n) => ({ value: n, label: `${n}×` }))}
                    ariaLabel="Absorption minimum ratio presets"
                  />
                  <NumberStepper
                    value={absorption.minRatio}
                    min={ABSORPTION_LIMITS.minRatio.min}
                    max={ABSORPTION_LIMITS.minRatio.max}
                    step={ABSORPTION_LIMITS.minRatio.step}
                    suffix="×"
                    label="Absorption minimum ratio"
                    onChange={(v) => setAbsorption("minRatio", v)}
                  />
                </div>
              </div>
              <div className="menu-row menu-row-stack">
                <span>Min side share</span>
                <div className="ratio-controls">
                  <Segmented
                    size="xs"
                    value={Math.round(absorption.minShare * 100)}
                    onChange={(pct) => setAbsorption("minShare", pct / 100)}
                    options={ABSORPTION_SHARE_PRESETS.map((share) => ({
                      value: Math.round(share * 100),
                      label: `${Math.round(share * 100)}%`,
                    }))}
                    ariaLabel="Absorption minimum side share presets"
                  />
                  <NumberStepper
                    value={Math.round(absorption.minShare * 100)}
                    min={Math.round(ABSORPTION_LIMITS.minShare.min * 100)}
                    max={Math.round(ABSORPTION_LIMITS.minShare.max * 100)}
                    step={Math.round(ABSORPTION_LIMITS.minShare.step * 100)}
                    suffix="%"
                    label="Absorption minimum side share"
                    decimals={0}
                    onChange={(pct) => setAbsorption("minShare", pct / 100)}
                  />
                </div>
              </div>
              <Row label="Price slack (ticks)">
                <Segmented
                  size="xs"
                  value={absorption.slackTicks}
                  onChange={(v) => setAbsorption("slackTicks", v)}
                  options={ABSORPTION_SLACK_OPTIONS.map((n) => ({ value: n, label: String(n) }))}
                  ariaLabel="Absorption price slack ticks"
                />
              </Row>
              <div className="menu-row menu-row-stack">
                <span>Warm-up windows</span>
                <div className="ratio-controls">
                  <Segmented
                    size="xs"
                    value={absorption.warmupWindows}
                    onChange={(v) => setAbsorption("warmupWindows", v)}
                    options={ABSORPTION_WARMUP_PRESETS.map((n) => ({ value: n, label: String(n) }))}
                    ariaLabel="Absorption warm-up window presets"
                  />
                  <NumberStepper
                    value={absorption.warmupWindows}
                    min={ABSORPTION_LIMITS.warmupWindows.min}
                    max={ABSORPTION_LIMITS.warmupWindows.max}
                    step={ABSORPTION_LIMITS.warmupWindows.step}
                    label="Absorption warm-up windows"
                    decimals={0}
                    onChange={(v) => setAbsorption("warmupWindows", v)}
                  />
                </div>
              </div>
              <HideAfterControl
                label="Hide after"
                value={ind.absorptionMaxAgeSec}
                ariaLabel="Absorption hide seconds"
                onChange={(v) => set("absorptionMaxAgeSec", v)}
              />
            </SettingsSubgroup>
          )}
          {toggle("icebergs", "Icebergs", "A level that kept refilling after trading through its size")}
          {ind.icebergs && (
            <SettingsSubgroup
              title="Iceberg settings"
              onReset={() => set("icebergMaxAgeSec", DEFAULT_INDICATORS.icebergMaxAgeSec)}
              resetDisabled={!iceChanged}
            >
              <HideAfterControl
                label="Hide after"
                value={ind.icebergMaxAgeSec}
                ariaLabel="Iceberg hide seconds"
                onChange={(v) => set("icebergMaxAgeSec", v)}
              />
            </SettingsSubgroup>
          )}
        </MenuSection>

        <MenuSection title="Prior sessions" collapsible>
          {toggle("priorDay", "Previous day levels", "Yesterday's POC, VAH, VAL and VWAP (UTC day)")}
          {toggle("nakedPocs", "Naked POCs", "Earlier days' POCs that price has not traded back to")}
        </MenuSection>

        <div className="menu-footer">
          <button type="button" className="ui-button chip" onClick={reset} disabled={!changed}>
            Reset order flow
          </button>
        </div>
      </div>
    </Menu>
  );
}
