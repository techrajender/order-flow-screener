"use client";

import { useState } from "react";
import { AssetLogo } from "@/components/AssetLogo";
import { Icon } from "@/components/ui/Icons";
import { Segmented } from "@/components/ui/Primitives";
import { displaySymbol } from "@/lib/config/stocks";
import type { PriceAlertDirection } from "@/lib/engine/chartOrders";
import { formatPriceValue, priceDecimals } from "@/lib/format";
import { useSessionStore } from "@/lib/session/SessionContext";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";

type DirectionChoice = "auto" | PriceAlertDirection;

export default function PriceAlertsMenu() {
  const symbol = useSessionStore((s) => s.symbol);
  const ticker = useSessionStore((s) => s.ticker);
  const currentCandle = useSessionStore((s) => s.currentCandle);
  const tickSize = useSessionStore((s) => s.tickSize);
  const priceAlerts = useChartOrderStore((s) => s.priceAlerts);
  const addPriceAlert = useChartOrderStore((s) => s.addPriceAlert);
  const setPriceAlertEnabled = useChartOrderStore((s) => s.setPriceAlertEnabled);
  const removePriceAlert = useChartOrderStore((s) => s.removePriceAlert);
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [direction, setDirection] = useState<DirectionChoice>("auto");

  const lastPrice = ticker?.price ?? currentCandle?.close ?? 0;
  const decimals = Math.max(2, priceDecimals(tickSize, lastPrice));
  const autoDirection: PriceAlertDirection = lastPrice > 0 && Number(price) > 0 && Number(price) < lastPrice ? "below" : "above";
  const resolved = direction === "auto" ? autoDirection : direction;

  const add = () => {
    const next = Number(price);
    if (!(next > 0)) return;
    addPriceAlert(symbol, next, note, resolved);
    setPrice("");
    setNote("");
  };

  return (
    <div className="price-alerts-menu">
      <form
        className="price-alerts-form"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <div className="price-alerts-symbol">
          <AssetLogo symbol={symbol} size={16} />
          <span>{displaySymbol(symbol)}</span>
          <b>{lastPrice > 0 ? formatPriceValue(lastPrice, decimals) : "—"}</b>
        </div>
        <label>
          <span>Price</span>
          <input
            aria-label="Alert price"
            type="number"
            step="any"
            value={price}
            placeholder={lastPrice > 0 ? formatPriceValue(lastPrice, decimals) : "Price"}
            onChange={(event) => setPrice(event.target.value)}
          />
        </label>
        <div className="price-alerts-direction">
          <span>Fire when</span>
          <Segmented
            size="xs"
            value={direction}
            onChange={setDirection}
            options={[
              { value: "auto", label: "Auto" },
              { value: "above", label: "Above" },
              { value: "below", label: "Below" },
            ]}
            ariaLabel="Price alert direction"
          />
        </div>
        <label>
          <span>Note</span>
          <input
            aria-label="Alert note"
            value={note}
            placeholder="Optional"
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        <p className="price-alerts-hint">
          Alerts when {displaySymbol(symbol)} goes {resolved} {price ? formatPriceValue(Number(price), decimals) : "this price"}.
        </p>
        <button type="submit" className="ui-button chip">
          Add alert
        </button>
      </form>
      <div className="price-alerts-list">
        {priceAlerts.length === 0 ? (
          <div className="menu-empty">No price alerts yet.</div>
        ) : (
          priceAlerts.map((alert) => {
            const side = alert.direction ?? "above";
            return (
              <div key={alert.id} className={`price-alerts-row ${alert.triggeredAt ? "is-triggered" : ""}`}>
                <AssetLogo symbol={alert.symbol} size={16} />
                <div className="price-alerts-copy">
                  <strong>
                    {displaySymbol(alert.symbol)} · {side === "above" ? "Above" : "Below"} {formatPriceValue(alert.price, decimals)}
                  </strong>
                  <small>
                    {alert.triggeredAt ? "Triggered" : alert.enabled === false ? "Paused" : "Watching"}
                    {alert.note ? ` · ${alert.note}` : ""}
                  </small>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={alert.enabled !== false}
                  aria-label="Toggle price alert"
                  className={`price-alerts-switch ${alert.enabled === false ? "" : "is-on"}`}
                  onClick={() => setPriceAlertEnabled(alert.id, alert.enabled === false)}
                >
                  <span />
                </button>
                <button type="button" className="ui-button chip icon-only" aria-label="Remove price alert" onClick={() => removePriceAlert(alert.id)}>
                  <Icon.Close />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
