"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Wordmark } from "@/components/Logo";
import { HistoryExportCustomDates } from "@/components/positions/HistoryExportCustomDates";
import { HistoryExportFileType } from "@/components/positions/HistoryExportFileType";
import { HistoryExportQuickDates } from "@/components/positions/HistoryExportQuickDates";
import { HistoryExportSelection } from "@/components/positions/HistoryExportSelection";
import { Icon } from "@/components/ui/Icons";
import { Button, Select } from "@/components/ui/Primitives";
import { displaySymbol } from "@/lib/config/stocks";
import type { ClosedChartOrder } from "@/lib/engine/chartOrders";
import { downloadBlob, downloadText } from "@/lib/export/download";
import {
  filterHistory,
  historyCsv,
  historyDateBounds,
  historyExcel,
  historyExportFilename,
  historyDurationLabel,
  historyQuickRangeDates,
  historyRangeDayCount,
  historySymbols,
  type HistoryExportFormat,
  type HistoryQuickRangeId,
} from "@/lib/export/historyExport";

export function HistoryExportDrawer({
  rows,
  onClose,
}: {
  rows: ClosedChartOrder[];
  onClose: () => void;
}) {
  const bounds = useMemo(() => historyDateBounds(rows), [rows]);
  const symbols = useMemo(() => historySymbols(rows), [rows]);
  const [symbol, setSymbol] = useState("all");
  const [preset, setPreset] = useState<HistoryQuickRangeId | "custom">("custom");
  const [from, setFrom] = useState(bounds?.from ?? "");
  const [to, setTo] = useState(bounds?.to ?? "");
  const [format, setFormat] = useState<HistoryExportFormat>("csv");
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const show = () => setShown(true);
    if (document.hidden) {
      show();
      return;
    }
    const frame = requestAnimationFrame(show);
    const timer = window.setTimeout(show, 40);
    document.addEventListener("visibilitychange", show);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", show);
    };
  }, []);

  const selected = useMemo(() => filterHistory(rows, { symbol, from, to }), [rows, symbol, from, to]);
  const rangeInvalid = Boolean(from && to && from > to);
  const canExport = selected.length > 0 && !rangeInvalid;
  const symbolLabel = symbol === "all" ? "All Scripts" : displaySymbol(symbol);
  const durationDays = historyRangeDayCount(from, to);
  const durationSummary = rangeInvalid
    ? "Invalid range"
    : `${historyDurationLabel(preset)}${durationDays ? ` · ${durationDays} ${durationDays === 1 ? "day" : "days"}` : ""}`;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const applyQuickRange = (id: HistoryQuickRangeId) => {
    const range = historyQuickRangeDates(id);
    setPreset(id);
    setFrom(range.from);
    setTo(range.to);
  };

  const exportRows = () => {
    if (!canExport) return;
    const filename = historyExportFilename(from, to, format, symbol);
    if (format === "excel") {
      downloadBlob(new Blob([historyExcel(selected)], { type: "application/vnd.ms-excel" }), filename);
    } else {
      downloadText(historyCsv(selected), filename);
    }
    onClose();
  };

  return createPortal(
    <div className="history-export-drawer-root">
      <div
        className="history-export-backdrop"
        role="presentation"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      />
      <aside
        className={`history-export-drawer ${shown ? "is-open" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="history-export-title"
      >
        <header className="history-export-head">
          <div className="history-export-brand">
            <Wordmark size={22} />
            <button type="button" className="history-export-close" aria-label="Close export history" onClick={onClose}>
              <Icon.Close />
            </button>
          </div>
          <div className="history-export-title">
            <span className="history-export-title-icon">
              <Icon.Download />
            </span>
            <div>
              <h2 id="history-export-title">Export Trade History</h2>
              <p>Choose scripts, date range and file type to export.</p>
            </div>
          </div>
          <HistoryExportSelection
            preset={preset}
            from={from}
            to={to}
            symbolLabel={symbolLabel}
            format={format}
            tradeCount={selected.length}
            rangeInvalid={rangeInvalid}
          />
        </header>
        <div className="history-export-body">
          <div className="history-export-stack">
            <section className="history-export-card">
              <label className="history-export-field">
                <span className="history-export-label">
                  <Icon.Layers />
                  Scripts
                </span>
                <Select
                  value={symbol}
                  aria-label="Export scripts"
                  onChange={(event) => setSymbol(event.target.value)}
                >
                  <option value="all">All Scripts</option>
                  {symbols.map((item) => (
                    <option key={item} value={item}>
                      {displaySymbol(item)}
                    </option>
                  ))}
                </Select>
              </label>
            </section>
            <section className="history-export-card">
              <div className="history-export-field">
                <span className="history-export-label">
                  <Icon.CalendarDays />
                  Date Range
                </span>
                <HistoryExportQuickDates value={preset} onChange={applyQuickRange} />
                <p className="history-export-chosen">
                  Duration chosen: {durationSummary}
                </p>
              </div>
            </section>
            <section className="history-export-card">
              <div className="history-export-field">
                <span className="history-export-label">
                  <Icon.CalendarRange />
                  Custom Dates
                </span>
                <HistoryExportCustomDates
                  from={from}
                  to={to}
                  onFrom={(value) => {
                    setPreset("custom");
                    setFrom(value);
                  }}
                  onTo={(value) => {
                    setPreset("custom");
                    setTo(value);
                  }}
                />
                {rangeInvalid && <p className="history-export-range is-invalid">Start date is after end date</p>}
              </div>
            </section>
            <section className="history-export-card">
              <div className="history-export-field">
                <span className="history-export-label">
                  <Icon.FileText />
                  File Type
                </span>
                <HistoryExportFileType value={format} onChange={setFormat} />
              </div>
            </section>
          </div>
        </div>
        <footer className="history-export-foot">
          <span className={`history-export-count ${rangeInvalid ? "is-invalid" : ""}`}>
            {rangeInvalid
              ? "Invalid range"
              : `${selected.length} ${selected.length === 1 ? "trade" : "trades"}`}
          </span>
          <div className="history-export-actions">
            <Button onClick={onClose}>Cancel</Button>
            <Button className="is-primary" disabled={!canExport} onClick={exportRows}>
              <Icon.Download />
              Export
            </Button>
          </div>
        </footer>
      </aside>
    </div>,
    document.body
  );
}
