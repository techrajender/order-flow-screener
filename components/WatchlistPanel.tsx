"use client";

import { useMemo, useState } from "react";
import MarketSwitch from "@/components/MarketSwitch";
import { AssetLogo, VenueLogo } from "@/components/AssetLogo";
import { Icon } from "@/components/ui/Icons";
import { Picker } from "@/components/ui/Picker";
import { Button, Panel } from "@/components/ui/Primitives";
import { useMarketSwitch } from "@/hooks/useMarketSwitch";
import { useWatchlistQuotes } from "@/hooks/useWatchlistQuotes";
import { displaySymbol } from "@/lib/config/stocks";
import { formatPercent, formatPriceValue, priceDecimals } from "@/lib/format";
import { useSessionStore } from "@/lib/session/SessionContext";
import { useUIStore } from "@/lib/store/uiStore";
import { venueSupports } from "@/lib/adapters/capabilities";
import {
  WATCHLIST_TABS,
  marketTypeForTab,
  watchlistTabFor,
  type WatchlistTab,
} from "@/lib/watchlist/watchlist";
import type { Venue, VenueSelection } from "@/lib/types/market";
import "./WatchlistPanel.css";

function quoteDecimals(price: number): number {
  return priceDecimals(price >= 1000 ? 0.1 : price >= 1 ? 0.01 : 0.00001, price);
}

export default function WatchlistPanel() {
  const model = useMarketSwitch();
  const watchlist = useUIStore((s) => s.watchlist);
  const addWatchSymbol = useUIStore((s) => s.addWatchSymbol);
  const removeWatchSymbol = useUIStore((s) => s.removeWatchSymbol);
  const setPanelVisible = useUIStore((s) => s.setPanelVisible);
  const connections = useSessionStore((s) => s.connections);
  const ticker = useSessionStore((s) => s.ticker);
  const session = useSessionStore((s) => s.session);
  const [adding, setAdding] = useState(false);

  const tab = watchlistTabFor(model.symbol, model.marketType);
  const rows = watchlist[tab];
  const quotes = useWatchlistQuotes(rows, marketTypeForTab(tab) === "forex" ? "forex" : model.marketType === "spot" ? "spot" : "perpetual");

  const addOptions = useMemo(
    () => model.instrumentOptions.filter((option) => !option.value.startsWith("metal:") && !rows.includes(option.value)),
    [model.instrumentOptions, rows]
  );

  const chooseTab = (next: WatchlistTab) => {
    if (next === tab) return;
    if (next === "us-perp") {
      model.chooseMarket("us-perp");
      return;
    }
    if (next === "forex") {
      model.chooseMarket("forex");
      return;
    }
    model.chooseMarket(next === "spot" ? "spot" : "perpetual");
    const current = useSessionStore.getState().symbol;
    if (!watchlist[next].includes(current)) {
      const first = watchlist[next][0];
      if (first) model.chooseSymbol(first);
    }
  };

  const livePrice = (symbol: string) => {
    if (symbol !== model.symbol) return quotes[symbol]?.last;
    if (ticker?.symbol === symbol && Number.isFinite(ticker.price)) return ticker.price;
    if (session?.last && Number.isFinite(session.last) && session.last > 0) return session.last;
    return quotes[symbol]?.last;
  };

  const liveChange = (symbol: string) => {
    if (symbol === model.symbol && ticker?.symbol === symbol && Number.isFinite(ticker.changePct)) return ticker.changePct;
    return quotes[symbol]?.changePct;
  };

  const venueLive = (venue: Venue) => connections[venue]?.status === "live";
  const aggregateLive = model.aggregateFor(model.symbol).some((venue) => venueLive(venue));

  const selectVenue = (next: VenueSelection) => {
    if (model.replaying) return;
    model.chooseVenue(next);
  };

  return (
    <Panel
      title="Watchlist"
      panelId="watchlist"
      className="watchlist-panel"
      bodyClassName="watchlist-body"
      actions={
        <>
          <Button
            className="chip icon-only"
            aria-label="Add symbol"
            title="Add symbol"
            disabled={model.replaying}
            onClick={() => setAdding((open) => !open)}
          >
            <Icon.Plus />
          </Button>
          <Button
            className="chip icon-only"
            aria-label="Hide watchlist"
            title="Hide watchlist"
            onClick={() => setPanelVisible("watchlist", false)}
          >
            <Icon.EyeOff />
          </Button>
        </>
      }
    >
      <MarketSwitch />

      {adding && (
        <div className="watchlist-add">
          <Picker
            searchable
            className="instrument-picker"
            value=""
            options={addOptions}
            renderValue={() => <span className="picker-label">Choose a symbol</span>}
            onChange={(next) => {
              addWatchSymbol(tab, next);
              model.chooseSymbol(next);
              setAdding(false);
            }}
            ariaLabel="Add to watchlist"
            width={248}
          />
        </div>
      )}

      <section className="watchlist-exchanges" aria-label="Exchanges">
        <header className="watchlist-section-head">
          <h3>Exchanges</h3>
          {!model.isForex && (
            <button
              type="button"
              className={`watchlist-all ${model.venue === model.aggregateValue ? "is-active" : ""}`}
              onClick={() => selectVenue(model.aggregateValue)}
            >
              All
            </button>
          )}
        </header>
        {model.isForex ? (
          <button type="button" className="watchlist-venue is-active">
            <VenueLogo venue="finnhub-forex" size={18} />
            <span>Finnhub</span>
            <i className={`watchlist-dot ${connections["finnhub-forex"]?.status === "live" ? "is-live" : ""}`} />
          </button>
        ) : (
          <>
            <button
              type="button"
              className={`watchlist-venue ${model.venue === model.aggregateValue ? "is-active" : ""}`}
              onClick={() => selectVenue(model.aggregateValue)}
            >
              <VenueLogo venue={model.aggregateValue} size={18} />
              <span>{model.isStock ? "All US perps" : model.marketType === "spot" ? "All spot" : "All perps"}</span>
              <i className={`watchlist-dot ${aggregateLive ? "is-live" : ""}`} />
            </button>
            {model.venueOptions.map((item) => {
              const supported = venueSupports(item.value, model.symbol, model.marketType);
              return (
                <button
                  key={item.value}
                  type="button"
                  className={`watchlist-venue ${model.venue === item.value ? "is-active" : ""}`}
                  disabled={!supported || model.replaying}
                  title={supported ? item.label : `No ${displaySymbol(model.symbol)} market`}
                  onClick={() => selectVenue(item.value)}
                >
                  <VenueLogo venue={item.value} size={18} />
                  <span>{item.label}</span>
                  <i className={`watchlist-dot ${venueLive(item.value) ? "is-live" : ""}`} />
                </button>
              );
            })}
          </>
        )}
      </section>

      <section className="watchlist-list" aria-label="Symbols">
        <div className="watchlist-tabs" role="tablist" aria-label="Watchlist market">
          {WATCHLIST_TABS.map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={tab === item.value}
              className={tab === item.value ? "is-active" : ""}
              disabled={model.replaying}
              onClick={() => chooseTab(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="watchlist-table" role="table">
          <div className="watchlist-head" role="row">
            <span>Symbol</span>
            <span>LTP</span>
            <span>Chg%</span>
          </div>
          {rows.length === 0 ? (
            <p className="watchlist-empty">No symbols yet. Use + to add one.</p>
          ) : (
            rows.map((symbol) => {
              const price = livePrice(symbol);
              const change = liveChange(symbol);
              const up = (change ?? 0) >= 0;
              return (
                <div
                  key={symbol}
                  className={`watchlist-row ${symbol === model.symbol ? "is-active" : ""}`}
                  role="row"
                >
                  <button type="button" className="watchlist-symbol" onClick={() => model.chooseSymbol(symbol)}>
                    <AssetLogo symbol={symbol} size={16} />
                    <span>{displaySymbol(symbol)}</span>
                  </button>
                  <span className="watchlist-ltp">{price !== undefined ? formatPriceValue(price, quoteDecimals(price)) : "—"}</span>
                  <span className={`watchlist-chg ${change === undefined ? "" : up ? "is-up" : "is-down"}`}>
                    {change === undefined ? "—" : formatPercent(change)}
                  </span>
                  <button
                    type="button"
                    className="watchlist-remove"
                    aria-label={`Remove ${displaySymbol(symbol)}`}
                    title="Remove from watchlist"
                    onClick={() => removeWatchSymbol(tab, symbol)}
                  >
                    <Icon.Close />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </section>
    </Panel>
  );
}
