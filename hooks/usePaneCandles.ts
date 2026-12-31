"use client";

import { useEffect, useMemo, useState } from "react";
import { useSessionStore } from "@/lib/session/SessionContext";
import { useUIStore } from "@/lib/store/uiStore";
import { useMarketNow } from "@/hooks/useMarketNow";
import { TIMEFRAME_MS, createEmptyCandle } from "@/lib/engine/orderFlowEngine";
import { fetchOhlcKlines } from "@/lib/engine/history";
import { candleFromOhlc } from "@/lib/engine/ohlcHistory";
import { resampleCandles } from "@/lib/render/priceChart";
import type { FootprintCandle, Timeframe } from "@/lib/types/market";

export interface PaneCandlesResult {
  allCandles: FootprintCandle[];
  effectiveTf: Timeframe;
  ownLoading: boolean;
  ownOhlcCount: number;
  /** True when the pane uses a different timeframe than the main live order-flow session. */
  isDetached: boolean;
  /** True when the pane fell back to resampled OHLC candles (no independent order-flow ladder). */
  isOhlcFallback: boolean;
  now: number;
}

/**
 * Provides candle data for any split/stack pane.
 * - When following the main session timeframe, reuses the live Footprint candles (0 extra requests).
 * - When set to a different timeframe, loads independent OHLC history in the background (with
 *   single-flight deduplication and 30s auto-refresh) and merges live ticker updates.
 */
export function usePaneCandles(paneTimeframe: Timeframe | null): PaneCandlesResult {
  const symbol = useSessionStore((s) => s.symbol);
  const venue = useSessionStore((s) => s.venue);
  const marketType = useSessionStore((s) => s.marketType);
  const candles = useSessionStore((s) => s.candles);
  const currentCandle = useSessionStore((s) => s.currentCandle);
  const ticker = useSessionStore((s) => s.ticker);
  const mainTimeframe = useSessionStore((s) => s.timeframe);
  const replaying = useSessionStore((s) => s.replay !== null);
  const historyCandles = useUIStore((s) => s.historyCandles);

  const effectiveTf: Timeframe = paneTimeframe ?? mainTimeframe;
  const isDetached = effectiveTf !== mainTimeframe;
  const useOwnData = isDetached && marketType !== "forex" && !replaying;

  const [ownCandles, setOwnCandles] = useState<FootprintCandle[]>([]);
  const [ownLoadedKey, setOwnLoadedKey] = useState("");
  const [ownLoadedScope, setOwnLoadedScope] = useState("");
  const ownScopeKey = `${symbol}|${marketType}|${effectiveTf}|${venue}`;
  const ownRequestKey = `${ownScopeKey}|${historyCandles}`;
  const ownLoading = useOwnData && ownLoadedKey !== ownRequestKey;
  const now = useMarketNow(250);

  useEffect(() => {
    if (!useOwnData || !symbol) return;
    const controller = new AbortController();
    let cancelled = false;
    const sourceVenue = venue === "all-perps" || venue === "all-spot" ? undefined : venue;
    const run = () => {
      fetchOhlcKlines(symbol, marketType, effectiveTf, Date.now(), Math.min(1000, historyCandles), controller.signal, sourceVenue)
        .then((bars) => {
          if (cancelled) return;
          if (bars.length > 0) {
            const converted = bars
              .sort((a, b) => a.openTime - b.openTime)
              .map((bar, idx) => ({
                ...candleFromOhlc(bar, effectiveTf),
                complete: idx < bars.length - 1,
              }));
            setOwnCandles(converted);
            setOwnLoadedScope(ownScopeKey);
          }
          setOwnLoadedKey(ownRequestKey);
        })
        .catch(() => {
          if (!cancelled) setOwnLoadedKey(ownRequestKey);
        });
    };
    run();
    const onTick = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      run();
    };
    const id = window.setInterval(onTick, 30_000);
    document.addEventListener("visibilitychange", onTick);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onTick);
      controller.abort();
    };
  }, [useOwnData, symbol, marketType, effectiveTf, historyCandles, venue, ownRequestKey, ownScopeKey]);

  const rawCandles = useMemo(
    () => (currentCandle ? [...candles, currentCandle] : candles),
    [candles, currentCandle]
  );

  const allCandles = useMemo(() => {
    if (!useOwnData) {
      return isDetached ? resampleCandles(rawCandles, effectiveTf) : rawCandles;
    }
    if (ownCandles.length === 0 || ownLoadedScope !== ownScopeKey) {
      return resampleCandles(rawCandles, effectiveTf);
    }
    const livePx = ticker?.price ?? rawCandles[rawCandles.length - 1]?.close;
    if (!(livePx && livePx > 0) || !(now > 0)) return ownCandles;
    const bucketMs = TIMEFRAME_MS[effectiveTf];
    const bucketOpen = Math.floor(now / bucketMs) * bucketMs;
    const last = ownCandles[ownCandles.length - 1];
    if (last.openTime === bucketOpen) {
      return [
        ...ownCandles.slice(0, -1),
        {
          ...last,
          high: Math.max(last.high, livePx),
          low: Math.min(last.low, livePx),
          close: livePx,
          complete: false,
        },
      ];
    }
    if (bucketOpen > last.openTime) {
      return [
        ...ownCandles.slice(0, -1),
        { ...last, complete: true },
        {
          ...createEmptyCandle(bucketOpen, effectiveTf),
          open: last.close,
          high: Math.max(last.close, livePx),
          low: Math.min(last.close, livePx),
          close: livePx,
          complete: false,
          ohlcOnly: true,
        },
      ];
    }
    return ownCandles;
  }, [useOwnData, isDetached, effectiveTf, rawCandles, ownCandles, ownLoadedScope, ownScopeKey, ticker?.price, now]);

  return {
    allCandles,
    effectiveTf,
    ownLoading,
    ownOhlcCount: ownCandles.length,
    isDetached,
    isOhlcFallback: isDetached,
    now,
  };
}
