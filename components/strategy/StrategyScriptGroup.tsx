"use client";

import type { ReactNode } from "react";
import { StrategyInfoTip } from "./StrategyInfoTip";

/** Titled block of scripts with a count and a select-all shortcut for the bulk bar. */
export function StrategyScriptGroup({
  title,
  count,
  info,
  empty,
  allSelected,
  onSelectAll,
  className,
  children,
}: {
  title: string;
  count: number;
  info?: string;
  empty: string;
  allSelected: boolean;
  onSelectAll: (selected: boolean) => void;
  className: string;
  children: ReactNode;
}) {
  return (
    <section className="sm-script-group" aria-label={`${title} scripts`}>
      <div className="sm-script-group-head">
        <strong>{title}</strong>
        <span className="sm-script-count">{count}</span>
        {info ? <StrategyInfoTip text={info} label={title} /> : null}
        {count ? (
          <button
            type="button"
            className="sm-link"
            aria-label={`${allSelected ? "Clear" : "Select"} all ${title.toLowerCase()} scripts`}
            onClick={() => onSelectAll(!allSelected)}
          >
            {allSelected ? "Clear selection" : "Select all"}
          </button>
        ) : null}
      </div>
      {count ? <div className={className}>{children}</div> : <p className="sm-script-empty">{empty}</p>}
    </section>
  );
}
