"use client";

import { useState } from "react";
import { DEFAULT_CHART_CANDLES, HISTORY_CANDLE_OPTIONS, MAX_CHART_CANDLES, MIN_CHART_CANDLES, sanitizeHistoryCandles } from "@/lib/engine/ohlcHistory";
import { CANDLE_STYLE_KEYS, CANDLE_WIDTH_PRESETS, DEFAULT_CANDLE_STYLE } from "@/lib/engine/candleStyle";
import {
  DEFAULT_CHART_WATERMARK,
  sameChartWatermark,
} from "@/lib/engine/chartWatermark";
import {
  CHART_INDICATOR_KEYS,
  DEFAULT_INDICATORS,
  TEXT_MAX_SIZES,
  TEXT_MIN_SIZES,
  formatActivePaneLabel,
  getActivePaneId,
  selectPaneCandleStyle,
  selectPaneIndicators,
  useUIStore,
  type ChartSplitMode,
  type FootprintView,
  type IndicatorSettings,
} from "@/lib/store/uiStore";

const SPLIT_MODES: { value: ChartSplitMode; label: string; title: string }[] = [
  { value: "off", label: "Off", title: "Single chart" },
  { value: "side", label: "Side", title: "Footprint + Candles side by side" },
  { value: "stack", label: "Stack", title: "Footprint + Candles stacked" },
];

const CHART_VIEWS: { value: FootprintView; label: string; title: string }[] = [
  { value: "cluster", label: "Cluster", title: "Equal-width footprint cells" },
  { value: "profile", label: "Profile", title: "Volume-profile width footprint cells" },
  { value: "candle", label: "Candles", title: "Plain candlestick chart only" },
];
import { displaySymbol } from "@/lib/config/stocks";
import { Icon } from "@/components/ui/Icons";
import { FitLabel, Menu, MenuCheckbox, MenuSection, Segmented } from "@/components/ui/Primitives";

const CANDLE_SWATCHES = [null, "#2fd897", "#3ecf8e", "#4f8cff", "#f5a524", "#ff5c74", "#f4566b", "#f2f3f5"] as const;

function CandleColorRow({
  label,
  value,
  fallback,
  onChange,
}: {
  label: string;
  value: string | null;
  fallback: string;
  onChange: (value: string | null) => void;
}) {
  const pickerValue = value && /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#4f8cff";
  const isCustom = Boolean(value && !(CANDLE_SWATCHES as readonly (string | null)[]).includes(value));
  return (
    <div className="menu-row">
      <span>{label}</span>
      <div className="swatches" role="radiogroup" aria-label={label}>
        {CANDLE_SWATCHES.map((color) => (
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
        <label
          className={`swatch swatch-picker ${isCustom ? "is-active" : ""}`}
          style={{ background: isCustom ? pickerValue : undefined }}
          title="Pick custom colour"
        >
          <input
            type="color"
            aria-label={`Custom ${label.toLowerCase()}`}
            value={pickerValue}
            onChange={(event) => onChange(event.target.value)}
          />
        </label>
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

function HistoryCandlesControl({ value, onChange }: { value: number; onChange: (limit: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  const [committed, setCommitted] = useState(String(value));
  if (String(value) !== committed) {
    setCommitted(String(value));
    setDraft(String(value));
  }

  const commit = (raw: string) => {
    const parsed = Number(raw.replaceAll(",", "").trim());
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const next = sanitizeHistoryCandles(parsed);
    onChange(next);
    setDraft(String(next));
  };

  return (
    <div className="menu-row menu-row-stack">
      <div className="ratio-controls">
        <span>History candles</span>
        <div className="stepper">
          <button
            type="button"
            aria-label="Decrease history candles"
            disabled={value <= MIN_CHART_CANDLES}
            onClick={() => onChange(sanitizeHistoryCandles(value - 50))}
          >
            −
          </button>
          <label className="stepper-value">
            <input
              type="text"
              inputMode="numeric"
              aria-label="Custom history candles"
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
          </label>
          <button
            type="button"
            aria-label="Increase history candles"
            disabled={value >= MAX_CHART_CANDLES}
            onClick={() => onChange(sanitizeHistoryCandles(value + 50))}
          >
            +
          </button>
        </div>
      </div>
      <Segmented
        size="xs"
        value={value}
        onChange={onChange}
        options={HISTORY_CANDLE_OPTIONS.map((n) => ({ value: n, label: n.toLocaleString() }))}
        ariaLabel="Maximum candles to load"
      />
    </div>
  );
}

/** Chart appearance, layout, text scaling, and history settings (separate from Order Flow analytics). */
export default function ChartSettingsMenu() {
  const activePaneId = useUIStore((s) => getActivePaneId(s));
  const paneLabel = useUIStore((s) => formatActivePaneLabel(s));
  const ind = useUIStore((s) => selectPaneIndicators(s, activePaneId));
  const set = useUIStore((s) => s.setIndicator);
  const reset = useUIStore((s) => s.resetChartIndicators);
  const activeScript = useUIStore((s) => s.activeScript);
  const footprintView = useUIStore((s) => s.footprintView);
  const setFootprintView = useUIStore((s) => s.setFootprintView);
  const splitView = useUIStore((s) => s.splitView);
  const setSplitView = useUIStore((s) => s.setSplitView);
  const splitSyncCrosshair = useUIStore((s) => s.splitSyncCrosshair);
  const setSplitSyncCrosshair = useUIStore((s) => s.setSplitSyncCrosshair);
  const splitSyncInterval = useUIStore((s) => s.splitSyncInterval);
  const setSplitSyncInterval = useUIStore((s) => s.setSplitSyncInterval);
  const isCandleChart = splitView === "off" && footprintView === "candle";
  const historyCandles = useUIStore((s) => s.historyCandles);
  const setHistoryCandles = useUIStore((s) => s.setHistoryCandles);
  const candleStyle = useUIStore((s) => selectPaneCandleStyle(s, activePaneId));
  const setCandleStyle = useUIStore((s) => s.setCandleStyle);
  const resetCandleStyle = useUIStore((s) => s.resetCandleStyle);
  const watermark = useUIStore((s) => s.chartWatermark);
  const setWatermark = useUIStore((s) => s.setChartWatermark);
  const scriptLabel = paneLabel ? `${displaySymbol(activeScript)} · ${paneLabel}` : displaySymbol(activeScript);
  const toggle = (key: keyof IndicatorSettings, label: string, hint?: string) => (
    <MenuCheckbox checked={Boolean(ind[key])} onChange={(v) => set(key, v as never)} label={label} hint={hint} />
  );
  const candleStyleChanged = CANDLE_STYLE_KEYS.filter((key) => candleStyle[key] !== DEFAULT_CANDLE_STYLE[key]).length;
  const changed = CHART_INDICATOR_KEYS.filter((key) => {
    if (!ind.scaleTextWithZoom && (key === "textSize" || key === "textMinSize" || key === "textMaxSize")) return false;
    return ind[key] !== DEFAULT_INDICATORS[key];
  }).length + candleStyleChanged + (historyCandles !== DEFAULT_CHART_CANDLES ? 1 : 0) + (sameChartWatermark(watermark, DEFAULT_CHART_WATERMARK) ? 0 : 1);

  return (
    <Menu
      buttonClassName="chip"
      hint="Chart settings"
      label={
        <>
          <FitLabel icon={<Icon.Settings />}>Chart</FitLabel>
          {changed > 0 && <span className="chip-count">{changed}</span>}
        </>
      }
    >
      <div className="indicators-menu">
        <div className="menu-scope">
          <span>Saved for</span>
          <strong>{scriptLabel}</strong>
        </div>
        <div className="menu-row menu-row-stack">
          <span>Chart type</span>
          <Segmented
            size="xs"
            value={footprintView}
            onChange={setFootprintView}
            options={CHART_VIEWS}
            ariaLabel="Chart type"
          />
        </div>
        <MenuSection title="Candles" collapsible>
          <div className="menu-subgroup">
            <div className="menu-subgroup-header">
              <span>Candle style</span>
              <button
                type="button"
                className="ui-button menu-inline-reset"
                onClick={resetCandleStyle}
                disabled={!candleStyleChanged}
              >
                Default
              </button>
            </div>
            <CandleColorRow
              label="Bullish body"
              value={candleStyle.upColor}
              fallback="var(--buy)"
              onChange={(v) => setCandleStyle("upColor", v)}
            />
            <CandleColorRow
              label="Bearish body"
              value={candleStyle.downColor}
              fallback="var(--sell)"
              onChange={(v) => setCandleStyle("downColor", v)}
            />
            <CandleColorRow
              label="Bullish wick"
              value={candleStyle.wickUpColor}
              fallback={candleStyle.upColor ?? "var(--buy)"}
              onChange={(v) => setCandleStyle("wickUpColor", v)}
            />
            <CandleColorRow
              label="Bearish wick"
              value={candleStyle.wickDownColor}
              fallback={candleStyle.downColor ?? "var(--sell)"}
              onChange={(v) => setCandleStyle("wickDownColor", v)}
            />
            <Row label="Body width">
              <Segmented
                size="xs"
                value={candleStyle.widthPct}
                onChange={(v) => setCandleStyle("widthPct", v)}
                options={CANDLE_WIDTH_PRESETS.map((n) => ({ value: n, label: `${n}%` }))}
                ariaLabel="Candlestick body width"
              />
            </Row>
            <MenuCheckbox
              checked={candleStyle.showWicks}
              onChange={(v) => setCandleStyle("showWicks", v)}
              label="Show wicks"
            />
            <MenuCheckbox
              checked={candleStyle.hollowBull}
              onChange={(v) => setCandleStyle("hollowBull", v)}
              label="Hollow bullish candles"
            />
          </div>
        </MenuSection>

        <MenuSection title="Split View" collapsible>
          <Row label="Layout">
            <Segmented<ChartSplitMode>
              size="xs"
              value={splitView}
              onChange={setSplitView}
              options={SPLIT_MODES}
              ariaLabel="Split chart layout"
            />
          </Row>
          <MenuCheckbox
            checked={splitSyncCrosshair}
            onChange={setSplitSyncCrosshair}
            label="Sync crosshair"
            hint="Mirror time & price cursor across both panes"
          />
          <MenuCheckbox
            checked={splitSyncInterval}
            onChange={setSplitSyncInterval}
            label="Sync interval"
            hint="Off lets Candles aggregate to a higher timeframe"
          />
          <div className="menu-row">
            <span>Symbol</span>
            <span style={{ color: "var(--text-muted)", fontSize: 11 }}>Always shared ({scriptLabel})</span>
          </div>
        </MenuSection>

        <MenuSection title="Display" collapsible>
          {!isCandleChart && toggle("ohlcStrip", "Candlestick", "Centred in Bid × Ask; on the left in Delta, Δ Delta and Volume")}
          {!isCandleChart && toggle("summaryRows", "Summary rows", "Volume, delta, CVD and trades per candle")}
          {!isCandleChart && toggle("candleFooter", "Candle footer", "Delta / Cum Δ above and Total Sell / Buy below each candle (Cluster & Profile)")}
          {toggle("lastPrice", "Last price line")}
          {toggle("backgroundGrid", "Background grid", "Small boxes behind the chart")}
        </MenuSection>

        <MenuSection title="Watermark" collapsible>
          <MenuCheckbox
            checked={watermark.enabled}
            onChange={(v) => setWatermark("enabled", v)}
            label="Enable watermark"
            hint="Shared across every chart pane and script"
          />
          <MenuCheckbox
            checked={watermark.script}
            onChange={(v) => setWatermark("script", v)}
            label="Script"
            hint="Show the chart symbol"
          />
          <MenuCheckbox
            checked={watermark.interval}
            onChange={(v) => setWatermark("interval", v)}
            label="Interval"
            hint="Show the chart timeframe"
          />
          <MenuCheckbox
            checked={watermark.timestamp}
            onChange={(v) => setWatermark("timestamp", v)}
            label="Timestamp"
            hint="Show the current date and time"
          />
          <MenuCheckbox
            checked={watermark.logo}
            onChange={(v) => setWatermark("logo", v)}
            label="Logo branding"
            hint="rapoX mark and wordmark"
          />
          <CandleColorRow
            label="Colour"
            value={watermark.color}
            fallback="var(--text-primary)"
            onChange={(v) => setWatermark("color", v)}
          />
        </MenuSection>

        <MenuSection title="Text & Zoom" collapsible>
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
        </MenuSection>

        <MenuSection title="Data" collapsible>
          <HistoryCandlesControl value={historyCandles} onChange={setHistoryCandles} />
        </MenuSection>

        <div className="menu-footer">
          <button type="button" className="ui-button chip" onClick={reset} disabled={!changed}>
            Reset chart
          </button>
        </div>
      </div>
    </Menu>
  );
}
