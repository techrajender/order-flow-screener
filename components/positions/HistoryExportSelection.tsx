"use client";

import { Icon } from "@/components/ui/Icons";
import {
  formatHistoryExportDate,
  historyDurationLabel,
  historyRangeDayCount,
  type HistoryExportFormat,
  type HistoryQuickRangeId,
} from "@/lib/export/historyExport";

export function HistoryExportSelection({
  preset,
  from,
  to,
  symbolLabel,
  format,
  tradeCount,
  rangeInvalid,
}: {
  preset: HistoryQuickRangeId | "custom";
  from: string;
  to: string;
  symbolLabel: string;
  format: HistoryExportFormat;
  tradeCount: number;
  rangeInvalid: boolean;
}) {
  const days = historyRangeDayCount(from, to);
  const duration = historyDurationLabel(preset);
  const length = days == null ? "—" : `${days} ${days === 1 ? "day" : "days"}`;
  const dates =
    from && to
      ? from === to
        ? formatHistoryExportDate(from)
        : `${formatHistoryExportDate(from)} → ${formatHistoryExportDate(to)}`
      : "Pick dates";

  return (
    <section className={`history-export-selection ${rangeInvalid ? "is-invalid" : ""}`} aria-live="polite">
      <div className="history-export-selection-main">
        <span className="history-export-selection-kicker">
          <Icon.CalendarClock />
          Duration chosen
        </span>
        <strong>{rangeInvalid ? "Invalid range" : duration}</strong>
        <span>{rangeInvalid ? "Start date is after end date" : `${length} · ${dates}`}</span>
      </div>
      <dl className="history-export-selection-meta">
        <div>
          <dt>Scripts</dt>
          <dd>{symbolLabel}</dd>
        </div>
        <div>
          <dt>File</dt>
          <dd>{format === "excel" ? "Excel" : "CSV"}</dd>
        </div>
        <div>
          <dt>Trades</dt>
          <dd>{rangeInvalid ? "—" : tradeCount}</dd>
        </div>
      </dl>
    </section>
  );
}
