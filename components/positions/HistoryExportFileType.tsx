"use client";

import { Icon } from "@/components/ui/Icons";
import type { HistoryExportFormat } from "@/lib/export/historyExport";

const FILE_TYPES = [
  { value: "csv" as const, label: "CSV", hint: "Spreadsheet text", mark: "CSV" },
  { value: "excel" as const, label: "Excel", hint: "Workbook file", mark: "X" },
];

export function HistoryExportFileType({
  value,
  onChange,
}: {
  value: HistoryExportFormat;
  onChange: (value: HistoryExportFormat) => void;
}) {
  return (
    <div className="history-export-files" role="radiogroup" aria-label="Export file type">
      {FILE_TYPES.map((item) => {
        const active = value === item.value;
        return (
          <button
            key={item.value}
            type="button"
            role="radio"
            aria-checked={active}
            className={active ? "is-active" : ""}
            onClick={() => onChange(item.value)}
          >
            <span className={`history-export-file-icon is-${item.value}`}>{item.mark}</span>
            <span>
              <b>{item.label}</b>
              <small>{item.hint}</small>
            </span>
            <span className="history-export-file-check" aria-hidden>
              {active ? <Icon.Check /> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
