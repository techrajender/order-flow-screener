"use client";

import { useState } from "react";
import { HISTORY_CANDLE_OPTIONS, MAX_CHART_CANDLES } from "@/lib/engine/ohlcHistory";
import {
  DEFAULT_CANDLE_POC_COLOR,
  DEFAULT_INDICATORS,
  IMBALANCE_RATIO_MAX,
  IMBALANCE_RATIO_MIN,
  IMBALANCE_RATIO_PRESETS,
  IMBALANCE_RATIO_STEP,
  TEXT_MAX_SIZES,
  TEXT_MIN_SIZES,
  clampImbalanceRatio,
  useUIStore,
  type IndicatorSettings,
} from "@/lib/store/uiStore";
import { Icon } from "@/components/ui/Icons";
import { Menu, MenuCheckbox, MenuSection, Segmented } from "@/components/ui/Primitives";

const SWATCHES = [null, "#1e40af", "#a68bff", "#4f8cff", "#2fd897", "#ff9f43", "#ff5c74", "#f2f3f5"] as const;

function Swatches({
  value,
  onChange,
  label,
  fallback,
  allowTheme = true,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  label: string;
  fallback: string;
  allowTheme?: boolean;
}) {
  const colors = allowTheme ? SWATCHES : SWATCHES.filter((color) => color !== null);
  return (
    <div className="menu-row">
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
      </div>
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

function formatRatio(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function RatioStepper({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const formatted = formatRatio(value);
  const [draft, setDraft] = useState(formatted);
  const [committed, setCommitted] = useState(formatted);
  if (formatted !== committed) {
    setCommitted(formatted);
    setDraft(formatted);
  }

  const commit = (raw: string) => {
    const parsed = Number(raw.replace(/×/g, "").trim());
    if (!Number.isFinite(parsed)) {
      setDraft(formatRatio(value));
      return;
    }
    const next = clampImbalanceRatio(parsed);
    onChange(next);
    setDraft(formatRatio(next));
  };

  const step = (direction: -1 | 1) => {
    onChange(clampImbalanceRatio(value + direction * IMBALANCE_RATIO_STEP));
  };

  return (
    <div className="stepper">
      <button
        type="button"
        aria-label="Decrease imbalance ratio"
        disabled={value <= IMBALANCE_RATIO_MIN}
        onClick={() => step(-1)}
      >
        −
      </button>
      <label className="stepper-value">
        <input
          type="text"
          inputMode="decimal"
          aria-label="Imbalance ratio"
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
        <span aria-hidden="true">×</span>
      </label>
      <button
        type="button"
        aria-label="Increase imbalance ratio"
        disabled={value >= IMBALANCE_RATIO_MAX}
        onClick={() => step(1)}
      >
        +
      </button>
    </div>
  );
}

export default function IndicatorsMenu() {
  const ind = useUIStore((s) => s.indicators);
  const set = useUIStore((s) => s.setIndicator);
  const reset = useUIStore((s) => s.resetIndicators);
  const historyCandles = useUIStore((s) => s.historyCandles);
  const setHistoryCandles = useUIStore((s) => s.setHistoryCandles);
  const toggle = (key: keyof IndicatorSettings, label: string, hint?: string) => (
    <MenuCheckbox checked={Boolean(ind[key])} onChange={(v) => set(key, v as never)} label={label} hint={hint} />
  );
  const changed = (Object.keys(DEFAULT_INDICATORS) as (keyof IndicatorSettings)[]).filter((key) => {
    if (!ind.scaleTextWithZoom && (key === "textSize" || key === "textMinSize" || key === "textMaxSize")) return false;
    if (!ind.candlePoc && key === "candlePocColor") return false;
    return ind[key] !== DEFAULT_INDICATORS[key];
  }).length + (historyCandles !== MAX_CHART_CANDLES ? 1 : 0);

  return (
    <Menu
      buttonClassName="chip"
      label={
        <>
          <Icon.Sliders />
          Indicators
          {changed > 0 && <span className="chip-count">{changed}</span>}
        </>
      }
    >
      <div className="indicators-menu">
        <MenuSection title="VWAP">
          {toggle("vwap", "Session VWAP", "Volume-weighted average price")}
          {toggle("vwapBands", "Deviation bands", "±1σ and ±2σ around VWAP")}
          <Swatches label="Colour" value={ind.vwapColor} onChange={(v) => set("vwapColor", v)} fallback="var(--vwap)" />
        </MenuSection>

        <MenuSection title="Session">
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

        <MenuSection title="Footprint">
          {toggle("imbalances", "Imbalance highlights", "Bold bid/ask when one side dominates")}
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
              <RatioStepper value={ind.imbalanceRatio} onChange={(v) => set("imbalanceRatio", v)} />
            </div>
          </div>
          {toggle("stackedImbalances", "Stacked imbalances", "Consecutive imbalanced levels")}
          {toggle("supportResistance", "Support / resistance", "Stacked-imbalance zones drawn to the right until price breaks them")}
          <Row label="Min stacked levels">
            <Segmented
              size="xs"
              value={ind.stackedLevels}
              onChange={(v) => set("stackedLevels", v)}
              options={[2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }))}
              ariaLabel="Minimum stacked levels"
            />
          </Row>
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
          {toggle("ohlcStrip", "Candlestick", "Centred in Bid × Ask; on the left in Delta, Δ Delta and Volume")}
          {toggle("summaryRows", "Summary rows", "Volume, delta, CVD and trades per candle")}
          {toggle("deltaChange", "Change in delta", "This candle's delta minus the previous candle, at the top-middle of every candle")}
          {toggle("lastPrice", "Last price line")}
          {toggle("backgroundGrid", "Background grid", "Small boxes behind the chart")}
          {toggle("scaleTextWithZoom", "Scale text with zoom", "Cell numbers and labels grow and shrink with candle size")}
          {ind.scaleTextWithZoom && (
            <>
              <Row label="Text size">
                <Segmented
                  size="xs"
                  value={ind.textSize}
                  onChange={(v) => set("textSize", v)}
                  options={[
                    { value: "small", label: "S" },
                    { value: "medium", label: "M" },
                    { value: "large", label: "L" },
                  ]}
                  ariaLabel="Chart text size"
                />
              </Row>
              <Row label="Min text size">
                <Segmented
                  size="xs"
                  value={ind.textMinSize}
                  onChange={(v) => set("textMinSize", v)}
                  options={TEXT_MIN_SIZES.map((n) => ({ value: n, label: String(n) }))}
                  ariaLabel="Minimum chart text size"
                />
              </Row>
              <Row label="Max text size">
                <Segmented
                  size="xs"
                  value={ind.textMaxSize}
                  onChange={(v) => set("textMaxSize", v)}
                  options={TEXT_MAX_SIZES.map((n) => ({ value: n, label: String(n) }))}
                  ariaLabel="Maximum chart text size"
                />
              </Row>
            </>
          )}
          <Row label="History candles">
            <Segmented
              size="xs"
              value={historyCandles}
              onChange={setHistoryCandles}
              options={HISTORY_CANDLE_OPTIONS.map((n) => ({ value: n, label: n.toLocaleString() }))}
              ariaLabel="Maximum candles to load"
            />
          </Row>
        </MenuSection>

        <MenuSection title="Bubbles">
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
          {toggle("liquidations", "Liquidations", "Forced closes, ringed, sized by notional (perps)")}
          {toggle("venueBadges", "Venue logos", "Show which exchange each bubble came from (multi-venue)")}
        </MenuSection>

        <MenuSection title="Microstructure">
          {toggle("absorption", "Absorption", "Heavy aggressive volume at a price that held")}
          {toggle("icebergs", "Icebergs", "A level that kept refilling after trading through its size")}
        </MenuSection>

        <MenuSection title="Prior sessions">
          {toggle("priorDay", "Previous day levels", "Yesterday's POC, VAH, VAL and VWAP (UTC day)")}
          {toggle("nakedPocs", "Naked POCs", "Earlier days' POCs that price has not traded back to")}
        </MenuSection>

        <div className="menu-footer">
          <button type="button" className="ui-button chip" onClick={reset} disabled={!changed}>
            Reset to defaults
          </button>
        </div>
      </div>
    </Menu>
  );
}
