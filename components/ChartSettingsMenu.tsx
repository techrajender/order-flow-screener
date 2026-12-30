"use client";

import { useState } from "react";
import { DEFAULT_CHART_CANDLES, HISTORY_CANDLE_OPTIONS, MAX_CHART_CANDLES, MIN_CHART_CANDLES, sanitizeHistoryCandles } from "@/lib/engine/ohlcHistory";
import {
  CHART_INDICATOR_KEYS,
  DEFAULT_INDICATORS,
  TEXT_MAX_SIZES,
  TEXT_MIN_SIZES,
  useUIStore,
  type IndicatorSettings,
} from "@/lib/store/uiStore";
import { displaySymbol } from "@/lib/config/stocks";
import { Icon } from "@/components/ui/Icons";
import { Menu, MenuCheckbox, MenuSection, Segmented } from "@/components/ui/Primitives";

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
  const ind = useUIStore((s) => s.indicators);
  const set = useUIStore((s) => s.setIndicator);
  const reset = useUIStore((s) => s.resetChartIndicators);
  const activeScript = useUIStore((s) => s.activeScript);
  const historyCandles = useUIStore((s) => s.historyCandles);
  const setHistoryCandles = useUIStore((s) => s.setHistoryCandles);
  const scriptLabel = displaySymbol(activeScript);
  const toggle = (key: keyof IndicatorSettings, label: string, hint?: string) => (
    <MenuCheckbox checked={Boolean(ind[key])} onChange={(v) => set(key, v as never)} label={label} hint={hint} />
  );
  const changed = CHART_INDICATOR_KEYS.filter((key) => {
    if (!ind.scaleTextWithZoom && (key === "textSize" || key === "textMinSize" || key === "textMaxSize")) return false;
    return ind[key] !== DEFAULT_INDICATORS[key];
  }).length + (historyCandles !== DEFAULT_CHART_CANDLES ? 1 : 0);

  return (
    <Menu
      buttonClassName="chip"
      hint="Chart settings"
      label={
        <>
          <Icon.Settings />
          Chart
          {changed > 0 && <span className="chip-count">{changed}</span>}
        </>
      }
    >
      <div className="indicators-menu">
        <div className="menu-scope">
          <span>Saved for</span>
          <strong>{scriptLabel}</strong>
        </div>
        <MenuSection title="Display" collapsible>
          {toggle("ohlcStrip", "Candlestick", "Centred in Bid × Ask; on the left in Delta, Δ Delta and Volume")}
          {toggle("summaryRows", "Summary rows", "Volume, delta, CVD and trades per candle")}
          {toggle("candleFooter", "Candle footer", "Delta / Cum Δ above and Total Sell / Buy below each candle (Cluster & Profile)")}
          {toggle("lastPrice", "Last price line")}
          {toggle("backgroundGrid", "Background grid", "Small boxes behind the chart")}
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
