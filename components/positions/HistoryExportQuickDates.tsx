"use client";

import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icons";
import { HISTORY_QUICK_RANGES, type HistoryQuickRangeId } from "@/lib/export/historyExport";

const RANGE_ICONS: Record<HistoryQuickRangeId, ReactNode> = {
  today: <Icon.CalendarDays />,
  yesterday: <Icon.CalendarClock />,
  last3: <Icon.Calendar />,
  last5: <Icon.CalendarRange />,
  lastWeek: <Icon.Calendar />,
  lastMonth: <Icon.CalendarDays />,
};

export function HistoryExportQuickDates({
  value,
  onChange,
}: {
  value: HistoryQuickRangeId | "custom";
  onChange: (id: HistoryQuickRangeId) => void;
}) {
  return (
    <div className="history-export-quick" role="group" aria-label="Quick dates">
      {HISTORY_QUICK_RANGES.map((range) => (
        <button
          key={range.id}
          type="button"
          className={value === range.id ? "is-active" : ""}
          aria-pressed={value === range.id}
          onClick={() => onChange(range.id)}
        >
          {RANGE_ICONS[range.id]}
          {range.label}
        </button>
      ))}
    </div>
  );
}
