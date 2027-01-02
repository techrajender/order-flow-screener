"use client";

import { createElement } from "react";
import { useSessionStore } from "@/lib/session/SessionContext";
import { useUIStore } from "@/lib/store/uiStore";
import { venueForMarket, venuesForSelection, venueSupports } from "@/lib/adapters/capabilities";
import { ALL_ASSETS, METALS, venuesWithData } from "@/lib/config/instruments";
import { FOREX_GROUPS, FOREX_SYMBOLS } from "@/lib/config/venues";
import { DEFAULT_STOCK_SYMBOL, displaySymbol, isStockSymbol, stockSymbol, stockVenues } from "@/lib/config/stocks";
import { STOCK_LISTINGS, type StockKind } from "@/lib/config/stockListings";
import { AssetLogo, VenueLogo } from "@/components/AssetLogo";
import type { PickerOption } from "@/components/ui/Picker";
import type { Venue, VenueSelection } from "@/lib/types/market";

export type MarketChoice = "perpetual" | "spot" | "forex" | "us-perp";

export const MARKET_VENUES: Record<"perpetual" | "spot", { value: Venue; label: string }[]> = {
  perpetual: [
    { value: "binance-futures", label: "Binance" }, { value: "bybit-futures", label: "Bybit" },
    { value: "okx-futures", label: "OKX" }, { value: "hyperliquid", label: "Hyperliquid" },
    { value: "bitget-futures", label: "Bitget" }, { value: "deribit", label: "Deribit" },
    { value: "gate-futures", label: "Gate" },
    { value: "kucoin-futures", label: "KuCoin" },
    { value: "kraken-futures", label: "Kraken" },
    { value: "htx-futures", label: "HTX" },
  ],
  spot: [
    { value: "binance-spot", label: "Binance" }, { value: "coinbase-spot", label: "Coinbase" },
    { value: "okx-spot", label: "OKX" }, { value: "bybit-spot", label: "Bybit" }, { value: "bitget-spot", label: "Bitget" },
    { value: "gate-spot", label: "Gate" },
    { value: "kucoin-spot", label: "KuCoin" },
    { value: "kraken-spot", label: "Kraken" },
    { value: "htx-spot", label: "HTX" },
  ],
};

const STOCK_GROUP_ORDER: StockKind[] = ["stock", "etf", "leveraged-etf", "pre-ipo"];
const CRYPTO_DEFAULT = "BTCUSDT";
const METAL_PREFIX = "metal:";

export function useMarketSwitch() {
  const symbol = useSessionStore((s) => s.symbol);
  const venue = useSessionStore((s) => s.venue);
  const marketType = useSessionStore((s) => s.marketType);
  const setSymbol = useSessionStore((s) => s.setSymbol);
  const setVenue = useSessionStore((s) => s.setVenue);
  const setSelectedVenues = useSessionStore((s) => s.setSelectedVenues);
  const setMarketType = useSessionStore((s) => s.setMarketType);
  const replaying = useSessionStore((s) => s.replay !== null);
  const defaultVenue = useUIStore((s) => s.defaultVenue);
  const defaultMarketType = useUIStore((s) => s.defaultMarketType);
  const setDefaultExchange = useUIStore((s) => s.setDefaultExchange);

  const isForex = marketType === "forex";
  const isStock = isStockSymbol(symbol);
  const market: MarketChoice = isStock ? "us-perp" : marketType;

  const coinOption = (asset: (typeof ALL_ASSETS)[number], kind: "perpetual" | "spot"): PickerOption<string> => {
    const value = `${asset.base}USDT`;
    const venues = venuesWithData(value, kind).length;
    return {
      value,
      label: asset.kind === "metal" ? `${asset.base}/USDT` : value,
      sub: asset.name,
      keywords: `${asset.base} ${asset.name} ${asset.base}USD${asset.kind === "metal" ? ` ${asset.base}SD` : ""}`,
      icon: createElement(AssetLogo, { symbol: value, size: 22 }),
      group: asset.kind === "metal" ? "Metals" : "Crypto",
      trailing: `${venues} venue${venues === 1 ? "" : "s"}`,
    };
  };

  const stockOptions = (): PickerOption<string>[] =>
    STOCK_GROUP_ORDER.flatMap((kind) =>
      STOCK_LISTINGS.filter((stock) => stock.kind === kind).map((stock) => {
        const value = stockSymbol(stock.ticker);
        const venues = Object.keys(stock.venues).length;
        return {
          value,
          label: stock.ticker,
          sub: stock.name || (kind === "pre-ipo" ? "Pre-IPO perpetual" : "US perpetual"),
          keywords: `${stock.ticker} ${stock.name} ${stock.ticker}USDT`,
          icon: createElement(AssetLogo, { symbol: value, size: 22 }),
          group: kind === "stock" ? "Stocks" : kind === "etf" ? "ETFs" : kind === "leveraged-etf" ? "Leveraged ETFs" : "Pre-IPO",
          trailing: `${venues} venue${venues === 1 ? "" : "s"}`,
        };
      })
    );

  const instrumentOptions: PickerOption<string>[] = isStock
    ? stockOptions()
    : isForex
      ? [
          ...FOREX_SYMBOLS.map((pair) => ({
            value: pair,
            label: pair,
            sub: FOREX_GROUPS[pair] === "Majors" ? "Major" : "Cross / exotic",
            icon: createElement(AssetLogo, { symbol: pair, size: 22 }),
            group: `FX ${FOREX_GROUPS[pair] === "Majors" ? "majors" : "crosses & exotics"}`,
          })),
          ...METALS.map((metal) => ({
            value: `${METAL_PREFIX}${metal.base}USDT`,
            label: `${metal.base}/USD`,
            sub: `${metal.name} · perpetual order flow`,
            keywords: `${metal.base} ${metal.name} ${metal.base}USD ${metal.base}USDT ${metal.base}SD`,
            icon: createElement(AssetLogo, { symbol: `${metal.base}USDT`, size: 22 }),
            group: "Metals",
            trailing: `${metal.perp.length} venues`,
          })),
        ]
      : ALL_ASSETS.filter((asset) => venuesWithData(`${asset.base}USDT`, marketType).length > 0).map((asset) =>
          coinOption(asset, marketType === "spot" ? "spot" : "perpetual")
        );

  const venueOptions = marketType === "perpetual" || marketType === "spot" ? MARKET_VENUES[marketType] : [];
  const aggregateValue: VenueSelection = marketType === "perpetual" ? "all-perps" : "all-spot";
  const aggregateFor = (sym: string) =>
    venueOptions.filter((item) => venueSupports(item.value, sym, marketType)).map((item) => item.value);

  const chooseSymbol = (next: string) => {
    if (next.startsWith(METAL_PREFIX)) {
      const metal = next.slice(METAL_PREFIX.length);
      setMarketType("perpetual");
      setSymbol(metal);
      setVenue("all-perps");
      setSelectedVenues([...venuesWithData(metal, "perpetual")]);
      return;
    }
    setSymbol(next);
    if (isForex) return;
    if (venue === aggregateValue) setSelectedVenues(aggregateFor(next));
    else if (!venueSupports(venue as Venue, next, marketType)) {
      const fallback = venueOptions.find((item) => venueSupports(item.value, next, marketType));
      if (fallback) setVenue(fallback.value);
    }
  };

  const venueLabel = (value: Venue) => [...MARKET_VENUES.perpetual, ...MARKET_VENUES.spot].find((item) => item.value === value)?.label ?? value;
  const singleVenue = !isForex && venue !== "all-perps" && venue !== "all-spot" ? (venue as Venue) : null;
  const marketBlocked = (target: "perpetual" | "spot"): string | undefined => {
    const coin = isStock ? CRYPTO_DEFAULT : symbol;
    if (!singleVenue || market === target) return undefined;
    const kind = target === "spot" ? "spot" : "perpetual";
    const counterpart = venueForMarket(singleVenue, target);
    if (!counterpart) return `${venueLabel(singleVenue)} has no ${kind} market`;
    if (!venueSupports(counterpart, coin, target)) return `${venueLabel(singleVenue)} has no ${coin.replace(/USDT$/, "")} ${kind} market`;
    return undefined;
  };

  const otherMarketOnly =
    isStock ? []
    : marketType === "spot" ? MARKET_VENUES.perpetual.filter((item) => !venueForMarket(item.value, "spot"))
    : marketType === "perpetual" ? MARKET_VENUES.spot.filter((item) => !venueForMarket(item.value, "perpetual"))
    : [];

  const isDefaultExchange = venue === defaultVenue && marketType === defaultMarketType;
  const venuePickerOptions: PickerOption<VenueSelection>[] = [
    {
      value: aggregateValue,
      label: isStock ? "All US perps" : marketType === "perpetual" ? "All perps" : "All spot",
      sub: `Aggregated · ${aggregateFor(symbol).length} venues`,
      icon: createElement(VenueLogo, { venue: aggregateValue, size: 20 }),
      trailing: defaultVenue === aggregateValue && defaultMarketType === marketType ? "Default" : undefined,
    },
    ...venueOptions.map((item) => ({
      value: item.value as VenueSelection,
      label: isStock && item.value === "hyperliquid" ? "Hyperliquid (xyz)" : item.label,
      sub: venueSupports(item.value, symbol, marketType)
        ? (isStock ? "US stock perpetual" : marketType === "perpetual" ? "Perpetual" : "Spot")
        : `No ${displaySymbol(symbol)} market`,
      disabled: !venueSupports(item.value, symbol, marketType),
      icon: createElement(VenueLogo, { venue: item.value, size: 20 }),
      trailing: defaultVenue === item.value && defaultMarketType === marketType ? "Default" : undefined,
    })),
    ...otherMarketOnly.map((item) => ({
      value: item.value as VenueSelection,
      label: item.label,
      sub: marketType === "spot" ? "Perpetuals only" : "Spot only",
      disabled: true,
      icon: createElement(VenueLogo, { venue: item.value, size: 20 }),
    })),
  ];

  const chooseVenue = (next: VenueSelection) => {
    setVenue(next);
    if (next === aggregateValue) setSelectedVenues(aggregateFor(symbol));
  };

  const chooseMarket = (next: MarketChoice) => {
    if (next === market) return;
    if (next === "us-perp") {
      setMarketType("perpetual");
      setSymbol(DEFAULT_STOCK_SYMBOL);
      setVenue("all-perps");
      setSelectedVenues([...stockVenues(DEFAULT_STOCK_SYMBOL)]);
      return;
    }
    setMarketType(next);
    if (next === "forex") setSymbol("EUR/USD");
    else if (isForex || isStock || venuesWithData(symbol, next).length === 0) {
      setSymbol(CRYPTO_DEFAULT);
      const aggregate = next === "perpetual" ? "all-perps" : "all-spot";
      if (venue === "all-perps" || venue === "all-spot") setSelectedVenues(venuesForSelection(aggregate, next, CRYPTO_DEFAULT));
      else if (isStock && next === "perpetual" && !venueSupports(venue as Venue, CRYPTO_DEFAULT, next)) {
        setVenue(aggregate);
        setSelectedVenues(venuesForSelection(aggregate, next, CRYPTO_DEFAULT));
      }
    }
  };

  return {
    symbol,
    venue,
    marketType,
    market,
    isForex,
    isStock,
    replaying,
    instrumentOptions,
    venueOptions,
    venuePickerOptions,
    aggregateValue,
    aggregateFor,
    perpBlocked: marketBlocked("perpetual"),
    spotBlocked: marketBlocked("spot"),
    isDefaultExchange,
    defaultVenue,
    defaultMarketType,
    setDefaultExchange,
    chooseSymbol,
    chooseVenue,
    chooseMarket,
  };
}

export type MarketSwitchModel = ReturnType<typeof useMarketSwitch>;

