"use client";

import { Icon } from "@/components/ui/Icons";

export function HistoryExportCustomDates({
  from,
  to,
  onFrom,
  onTo,
}: {
  from: string;
  to: string;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
}) {
  return (
    <div className="history-export-custom">
      <label>
        <span>
          <Icon.CalendarDays />
          From
        </span>
        <input
          type="date"
          value={from}
          max={to || undefined}
          onChange={(event) => onFrom(event.target.value)}
          aria-label="History export start date"
        />
      </label>
      <label>
        <span>
          <Icon.Calendar />
          To
        </span>
        <input
          type="date"
          value={to}
          min={from || undefined}
          onChange={(event) => onTo(event.target.value)}
          aria-label="History export end date"
        />
      </label>
    </div>
  );
}
