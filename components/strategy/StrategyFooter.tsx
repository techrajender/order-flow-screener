"use client";

import { useState } from "react";
import { displaySymbol } from "@/lib/config/stocks";
import { Icon } from "@/components/ui/Icons";
import { StrategyTile } from "./StrategySection";

export function StrategyFooter({
  scripts,
  available,
  onToggle,
  onCancel,
  onSave,
}: {
  scripts: string[];
  available: string[];
  onToggle: (symbol: string) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const unused = available.filter((symbol) => !scripts.includes(symbol));

  return (
    <footer className="sm-footer">
      <div className="sm-footer-scripts">
        <StrategyTile icon="Layers" />
        <div className="sm-text">
          <strong>Scripts</strong>
          <span className="sm-meta">{scripts.length} selected</span>
        </div>
        <div className="sm-chips">
          {scripts.map((symbol) => (
            <button key={symbol} type="button" className="sm-chip is-on" aria-label={`Remove ${displaySymbol(symbol)}`} onClick={() => onToggle(symbol)}>
              {displaySymbol(symbol)}
              <Icon.Close />
            </button>
          ))}
        </div>
        <div className="sm-add-scripts">
          <button type="button" className="sm-ghost" aria-expanded={adding} onClick={() => setAdding((open) => !open)}>
            <Icon.Plus /> Add Scripts
          </button>
          {adding ? (
            <div className="sm-script-menu">
              {unused.length ? (
                unused.map((symbol) => (
                  <button
                    key={symbol}
                    type="button"
                    onClick={() => {
                      onToggle(symbol);
                    }}
                  >
                    {displaySymbol(symbol)}
                  </button>
                ))
              ) : (
                <span>All watchlist scripts are selected.</span>
              )}
            </div>
          ) : null}
        </div>
      </div>
      <div className="sm-footer-actions">
        <button type="button" className="sm-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="sm-save" onClick={onSave}>
          <Icon.Check /> Save Changes
        </button>
      </div>
    </footer>
  );
}
