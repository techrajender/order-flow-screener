"use client";

import { useLayoutEffect, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { displaySymbol } from "@/lib/config/stocks";
import { useUIStore, type FootprintMode, type FootprintView, type IndicatorSettings } from "@/lib/store/uiStore";
import { MenuCheckbox, MenuSection, Segmented } from "@/components/ui/Primitives";

const MARGIN = 10;

const MODES: { value: FootprintMode; label: string }[] = [
  { value: "bidask", label: "Bid×Ask" },
  { value: "delta", label: "Delta" },
  { value: "deltachange", label: "Δ" },
  { value: "volume", label: "Vol" },
];

const VIEWS: { value: FootprintView; label: string }[] = [
  { value: "cluster", label: "Cluster" },
  { value: "profile", label: "Profile" },
  { value: "candle", label: "Candles" },
];

const SETTING_GROUPS: { title: string; items: { key: keyof IndicatorSettings | "candleValueArea"; label: string }[] }[] = [
  {
    title: "VWAP",
    items: [
      { key: "vwap", label: "Session VWAP" },
      { key: "vwapBands", label: "VWAP bands" },
    ],
  },
  {
    title: "Session",
    items: [
      { key: "sessionPoc", label: "Point of control" },
      { key: "valueArea", label: "Value area" },
      { key: "sessionHighLow", label: "Session high / low" },
    ],
  },
  {
    title: "Imbalance",
    items: [
      { key: "imbalances", label: "Imbalance highlights" },
      { key: "stackedImbalances", label: "Stacked imbalances" },
      { key: "supportResistance", label: "Support / resistance" },
    ],
  },
  {
    title: "Candle",
    items: [
      { key: "candlePoc", label: "Candle POC" },
      { key: "candleValueArea", label: "Candle value area" },
      { key: "deltaChange", label: "Change in delta" },
      { key: "candleFooter", label: "Candle footer" },
    ],
  },
  {
    title: "Bubbles",
    items: [
      { key: "bigTrades", label: "Big prints" },
      { key: "liquidations", label: "Liquidations" },
      { key: "venueBadges", label: "Venue logos" },
    ],
  },
  {
    title: "Microstructure",
    items: [
      { key: "absorption", label: "Absorption" },
      { key: "icebergs", label: "Icebergs" },
    ],
  },
  {
    title: "Prior Sessions",
    items: [
      { key: "priorDay", label: "Previous day levels" },
      { key: "nakedPocs", label: "Naked POCs" },
    ],
  },
  {
    title: "Chart Display",
    items: [
      { key: "ohlcStrip", label: "Candlestick" },
      { key: "summaryRows", label: "Summary rows" },
      { key: "lastPrice", label: "Last price line" },
      { key: "backgroundGrid", label: "Background grid" },
      { key: "scaleTextWithZoom", label: "Scale text with zoom" },
    ],
  },
];

const OVERLAY_OFF_KEYS: (keyof IndicatorSettings)[] = [
  "vwap", "vwapBands", "sessionPoc", "valueArea", "sessionHighLow",
  "imbalances", "stackedImbalances", "supportResistance", "candlePoc",
  "deltaChange", "bigTrades", "liquidations", "absorption", "icebergs",
  "priorDay", "nakedPocs",
];

interface ChartContextMenuProps {
  position: { x: number; y: number } | null;
  replaying: boolean;
  onClose: () => void;
  onResetView: () => void;
  onResetChart: () => void;
  onReloadData: () => void;
}

/** Right-click quick actions menu on the Footprint chart for toggling settings and chart actions. */
export default function ChartContextMenu({
  position,
  replaying,
  onClose,
  onResetView,
  onResetChart,
  onReloadData,
}: ChartContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties | null>(null);

  const activeScript = useUIStore((s) => s.activeScript);
  const ind = useUIStore((s) => s.indicators);
  const setIndicator = useUIStore((s) => s.setIndicator);
  const candleVa = useUIStore((s) => s.candleValueArea);
  const setCandleVa = useUIStore((s) => s.setCandleValueArea);
  const mode = useUIStore((s) => s.footprintMode);
  const setMode = useUIStore((s) => s.setFootprintMode);
  const view = useUIStore((s) => s.footprintView);
  const setView = useUIStore((s) => s.setFootprintView);
  const showProfile = useUIStore((s) => s.panels.volumeProfile);
  const showHeatmap = useUIStore((s) => s.heatmap.tradedVolume);
  const showLiquidity = useUIStore((s) => s.heatmap.restingLiquidity);
  const setPanelVisible = useUIStore((s) => s.setPanelVisible);
  const setHeatmapVisible = useUIStore((s) => s.setHeatmapVisible);
  const resetIndicators = useUIStore((s) => s.resetIndicators);

  useLayoutEffect(() => {
    if (!position) return;
    const el = menuRef.current;
    const width = el?.offsetWidth ?? 272;
    const height = Math.min(el?.scrollHeight ?? 480, window.innerHeight - MARGIN * 2);
    const left = Math.max(
      MARGIN,
      Math.min(position.x, window.innerWidth - width - MARGIN)
    );
    const top = Math.max(
      MARGIN,
      Math.min(position.y, window.innerHeight - height - MARGIN)
    );
    setStyle({
      position: "fixed",
      left,
      top,
      maxHeight: Math.max(180, window.innerHeight - MARGIN * 2),
      maxWidth: `calc(100vw - ${MARGIN * 2}px)`,
    });
  }, [position]);

  useEffect(() => {
    if (!position) return;
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const onCloseEvent = () => onClose();
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onCloseEvent);
    window.addEventListener("blur", onCloseEvent);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onCloseEvent);
      window.removeEventListener("blur", onCloseEvent);
    };
  }, [position, onClose]);

  if (!position || typeof document === "undefined") return null;

  const turnAllOff = () => {
    for (const key of OVERLAY_OFF_KEYS) {
      if (ind[key]) setIndicator(key, false as never);
    }
    if (candleVa.enabled) setCandleVa("enabled", false);
    if (showProfile) setPanelVisible("volumeProfile", false);
    if (showHeatmap) setHeatmapVisible("tradedVolume", false);
    if (showLiquidity) setHeatmapVisible("restingLiquidity", false);
  };

  const runAction = (action: () => void) => {
    action();
    onClose();
  };

  return createPortal(
    <div
      ref={menuRef}
      className="menu-popover is-portal chart-context-menu"
      role="menu"
      aria-label="Chart quick actions"
      style={style ?? { position: "fixed", left: position.x, top: position.y, visibility: "hidden" }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="menu-scope">
        <span>Quick actions</span>
        <strong>{displaySymbol(activeScript)}</strong>
      </div>

      <MenuSection title="Actions" collapsible>
        <div className="context-actions-row">
          <button type="button" className="ui-button chip" onClick={() => runAction(onResetView)}>
            ⟲ Live
          </button>
          <button type="button" className="ui-button chip" onClick={() => runAction(onResetChart)}>
            Reset zoom
          </button>
          <button type="button" className="ui-button chip" disabled={replaying} onClick={() => runAction(onReloadData)}>
            Reload
          </button>
        </div>
      </MenuSection>

      <MenuSection title="View & Overlays" collapsible>
        <div className="menu-row">
          <span>Mode</span>
          <Segmented size="xs" value={mode} options={MODES} onChange={setMode} ariaLabel="Footprint cell mode" />
        </div>
        <div className="menu-row">
          <span>View</span>
          <Segmented size="xs" value={view} options={VIEWS} onChange={setView} ariaLabel="Footprint view" />
        </div>
        <MenuCheckbox
          checked={showProfile}
          onChange={(v) => setPanelVisible("volumeProfile", v)}
          label="Session profile"
        />
        <MenuCheckbox
          checked={showHeatmap}
          onChange={(v) => setHeatmapVisible("tradedVolume", v)}
          label="Volume heatmap"
        />
        <MenuCheckbox
          checked={showLiquidity}
          onChange={(v) => setHeatmapVisible("restingLiquidity", v)}
          label="Resting liquidity"
        />
      </MenuSection>

      {SETTING_GROUPS.map((group) => (
        <MenuSection key={group.title} title={group.title} collapsible>
          {group.items.map((item) => {
            const { key, label } = item;
            if (key === "candleValueArea") {
              return (
                <MenuCheckbox
                  key={key}
                  checked={candleVa.enabled}
                  onChange={(v) => setCandleVa("enabled", v)}
                  label={label}
                />
              );
            }
            return (
              <MenuCheckbox
                key={key}
                checked={Boolean(ind[key])}
                onChange={(v) => setIndicator(key, v as never)}
                label={label}
              />
            );
          })}
        </MenuSection>
      ))}

      <div className="menu-footer context-menu-footer">
        <button type="button" className="ui-button chip" onClick={turnAllOff}>
          All off
        </button>
        <button type="button" className="ui-button chip" onClick={resetIndicators}>
          Reset defaults
        </button>
      </div>
    </div>,
    document.body
  );
}
