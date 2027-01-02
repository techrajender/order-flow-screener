"use client";

import { HistoryExportDrawer } from "@/components/positions/HistoryExportDrawer";
import { Icon } from "@/components/ui/Icons";
import type { ClosedChartOrder } from "@/lib/engine/chartOrders";
import "./HistoryExport.css";

export function HistoryExport({
  rows,
  open,
  onOpenChange,
}: {
  rows: ClosedChartOrder[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <>
      <button
        type="button"
        className="positions-history-export-btn"
        disabled={rows.length === 0}
        onClick={() => onOpenChange(true)}
      >
        <Icon.Download />
        Export
      </button>
      {open && rows.length > 0 && <HistoryExportDrawer rows={rows} onClose={() => onOpenChange(false)} />}
    </>
  );
}
