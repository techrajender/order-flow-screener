"use client";

import { useEffect, useRef } from "react";
import { resolveTickSize } from "@/lib/engine/analytics";
import { fetchOhlcKlines } from "@/lib/engine/history";
import { candleFromOhlc } from "@/lib/engine/ohlcHistory";
import {
  barsFromCandles,
  decideSmcExecution,
  evaluateSmcStrategy,
  type SmcExecutionCommand,
  type SmcOpenTrade,
  type SmcStrategyBar,
  type SmcTradeSignal,
} from "@/lib/engine/smcStrategy";
import { isOpenPositionStatus } from "@/lib/engine/chartOrders";
import { executeStrategyCommand } from "@/lib/strategy/execute";
import { useSessionStoreApi } from "@/lib/session/SessionContext";
import { useAlertStore } from "@/lib/store/alertStore";
import { profileToSettings, type StrategyProfile } from "@/lib/engine/strategyProfiles";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";
import { useStrategyStore } from "@/lib/store/strategyStore";
import { useTerminalLockStore } from "@/lib/store/terminalLockStore";
import { watchlistTabFor, marketTypeForTab } from "@/lib/watchlist/watchlist";
import { displaySymbol } from "@/lib/config/stocks";
import type { FootprintCandle, MarketType, Timeframe, Venue } from "@/lib/types/market";
import type { SmcStrategyWorkerRequest } from "@/lib/workers/smcStrategy.worker";
import type { SmcExecutionWorkerRequest } from "@/lib/workers/smcExecution.worker";

function askWorker<T>(worker: Worker | null, payload: unknown, fallback: () => T): Promise<T> {
  if (!worker) return Promise.resolve(fallback());
  return new Promise((resolve) => {
    const finish = (value: T) => {
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
      clearTimeout(timer);
      resolve(value);
    };
    const onMessage = (event: MessageEvent<T & { id?: number }>) => {
      if ((payload as { id: number }).id !== event.data.id) return;
      finish(event.data);
    };
    const onError = () => finish(fallback());
    const timer = setTimeout(() => finish(fallback()), 4000);
    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
    worker.postMessage(payload);
  });
}

function sessionCandles(candles: FootprintCandle[], current: FootprintCandle | null): FootprintCandle[] {
  if (!current) return candles;
  if (!candles.length) return [current];
  const last = candles[candles.length - 1];
  if (last.openTime === current.openTime) return [...candles.slice(0, -1), current];
  return [...candles, current];
}

async function loadBars(
  symbol: string,
  timeframe: Timeframe,
  marketType: MarketType,
  venue: Venue,
  live: { symbol: string; timeframe: Timeframe; candles: FootprintCandle[] }
): Promise<FootprintCandle[]> {
  if (symbol === live.symbol && timeframe === live.timeframe && live.candles.length >= 30) {
    return live.candles;
  }
  const controller = new AbortController();
  const bars = await fetchOhlcKlines(symbol, marketType, timeframe, Date.now(), 180, controller.signal, venue);
  return bars.map((bar) => candleFromOhlc(bar, timeframe));
}

async function quoteFor(symbol: string, marketType: MarketType, fallback: number): Promise<number> {
  if (marketType === "forex") return fallback;
  try {
    const market = marketType === "spot" ? "spot" : "perpetual";
    const response = await fetch(`/api/market/tickers?market=${market}&symbols=${encodeURIComponent(symbol)}`, {
      cache: "no-store",
    });
    if (!response.ok) return fallback;
    const body = (await response.json()) as { quotes?: Record<string, { last?: number }> };
    const last = body.quotes?.[symbol]?.last;
    return last && last > 0 ? last : fallback;
  } catch {
    return fallback;
  }
}

function inTradingSession(profile: StrategyProfile, now = Date.now()): boolean {
  const hour = new Date(now).getUTCHours();
  const asian = hour >= 0 && hour < 8;
  const london = hour >= 7 && hour < 16;
  const newYork = hour >= 12 && hour < 21;
  const overlap = hour >= 12 && hour < 16;
  return (
    (profile.sessions.asian && asian) ||
    (profile.sessions.london && london) ||
    (profile.sessions.newYork && newYork) ||
    (profile.sessions.overlap && overlap)
  );
}

function pushStrategyAlert(symbol: string, title: string, body: string, tone: "buy" | "sell" | "warn") {
  useAlertStore.getState().push([
    {
      id: `strategy-${symbol}-${Date.now()}`,
      rule: "priceLevel",
      time: Date.now(),
      title,
      headline: title,
      body,
      tone,
      symbol,
      replay: false,
    },
  ]);
}

/** Runs SMC analysis and order execution on dedicated workers for the signed-in user. */
export function useSmcStrategy() {
  const sessionApi = useSessionStoreApi();
  const analysisRef = useRef<Worker | null>(null);
  const executionRef = useRef<Worker | null>(null);
  const scanId = useRef(0);

  useEffect(() => {
    try {
      analysisRef.current = new Worker(new URL("../lib/workers/smcStrategy.worker.ts", import.meta.url), { type: "module" });
      executionRef.current = new Worker(new URL("../lib/workers/smcExecution.worker.ts", import.meta.url), { type: "module" });
    } catch {
      analysisRef.current = null;
      executionRef.current = null;
    }
    return () => {
      analysisRef.current?.terminate();
      executionRef.current?.terminate();
      analysisRef.current = null;
      executionRef.current = null;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const scan = async () => {
      const book = useStrategyStore.getState();
      const liveAlgos = book.profiles.filter((profile) => profile.enabled && book.allowedStrategies.includes(profile.baseId));
      const delay = Math.max(5, Math.min(...(liveAlgos.length ? liveAlgos.map((algo) => algo.scanIntervalSec) : [book.settings.scanIntervalSec]))) * 1000;
      if (cancelled) return;
      // Never trade on settings cached by another user; the subscription below restarts the scan.
      if (!book.accountReady) {
        timer = setTimeout(() => void scan(), delay);
        return;
      }
      if (!book.enabled) {
        timer = setTimeout(() => void scan(), delay);
        return;
      }
      if (!liveAlgos.length) {
        useStrategyStore.getState().setRuntime({ lastMessage: "Turn on a strategy", busy: false });
        timer = setTimeout(() => void scan(), delay);
        return;
      }
      if (useTerminalLockStore.getState().lockedAt) {
        useStrategyStore.getState().setRuntime({ lastMessage: "Terminal is locked", busy: false });
        timer = setTimeout(() => void scan(), delay);
        return;
      }
      const session = sessionApi.getState();
      if (session.replay) {
        useStrategyStore.getState().setRuntime({ lastMessage: "Strategy pauses during replay", busy: false });
        timer = setTimeout(() => void scan(), delay);
        return;
      }

      useStrategyStore.getState().setRuntime({ busy: true });
      const id = ++scanId.current;
      const stale = () => cancelled || id !== scanId.current || !useStrategyStore.getState().accountReady;
      const liveCandles = sessionCandles(session.candles, session.currentCandle);
      const strategyIds = new Set(useStrategyStore.getState().orderIds);

      try {
        for (const algo of liveAlgos) {
          if (stale()) return;
          if (!inTradingSession(algo)) {
            useStrategyStore.getState().setRuntime({ lastMessage: `${algo.name} · Outside the selected session` });
            continue;
          }
          const fallbackScripts = book.scripts.length ? book.scripts : [session.symbol];
          const mapped = profileToSettings(algo, fallbackScripts);
          const scripts = mapped.scripts.length ? mapped.scripts : [session.symbol];
          const timeframe: Timeframe = mapped.timeframe === "chart" ? session.timeframe : mapped.timeframe;
          const openOrders = useChartOrderStore
            .getState()
            .orders.filter(
              (order) =>
                strategyIds.has(order.id) &&
                isOpenPositionStatus(order.status) &&
                order.strategyId === algo.id
            );
          const openTrades: SmcOpenTrade[] = openOrders.map((order) => ({
            id: order.id,
            symbol: order.symbol,
            side: order.side,
            entryPrice: order.entryPrice,
          }));

          for (const raw of scripts) {
            if (stale()) return;
            const symbol = raw.toUpperCase();
            const mappedForScript = profileToSettings(algo, fallbackScripts, symbol);
            const settings = {
              ...mappedForScript,
              enabled: true,
              rules: mappedForScript.rules ? { ...mappedForScript.rules, inSession: true } : null,
            };
            const tab = watchlistTabFor(symbol, session.marketType);
            const marketType = symbol === session.symbol ? session.marketType : marketTypeForTab(tab);
            const candles = await loadBars(symbol, timeframe, marketType, session.venue, {
              symbol: session.symbol,
              timeframe: session.timeframe,
              candles: liveCandles,
            });
            const lastBar = candles[candles.length - 1];
            const livePrice =
              symbol === session.symbol
                ? session.ticker?.price ?? session.currentCandle?.close ?? lastBar?.close ?? 0
                : await quoteFor(symbol, marketType, lastBar?.close ?? 0);
            if (!(livePrice > 0) || candles.length < 30) {
              useStrategyStore.getState().setRuntime({ lastSymbol: symbol, lastMessage: `${algo.name} · ${displaySymbol(symbol)} needs more candles` });
              continue;
            }

            const open = openTrades.find((trade) => trade.symbol.toUpperCase() === symbol);
            const bars: SmcStrategyBar[] = barsFromCandles(candles);
            const analysisPayload: SmcStrategyWorkerRequest = {
              id,
              symbol,
              timeframe,
              bars,
              settings,
              price: livePrice,
              openSide: open?.side ?? null,
            };
            const analyzed = await askWorker<{ id: number; signal: SmcTradeSignal }>(analysisRef.current, analysisPayload, () => ({
              id,
              signal: evaluateSmcStrategy(candles, settings, livePrice, open?.side ?? null),
            }));
            const signal = { ...analyzed.signal, algoId: algo.id, algoName: algo.name };
            const executionPayload: SmcExecutionWorkerRequest = {
              id,
              settings,
              symbol,
              signal,
              price: livePrice,
              openTrades,
              lastEntryAt: useStrategyStore.getState().lastEntryAt[`${algo.id}:${symbol}`],
              now: Date.now(),
            };
            const decided = await askWorker<{ id: number; command: SmcExecutionCommand }>(executionRef.current, executionPayload, () => ({
              id,
              command: decideSmcExecution(executionPayload),
            }));
            const command = { ...decided.command, algoId: algo.id, algoName: algo.name };

            if (command.action !== "open") {
              useStrategyStore.getState().setRuntime({
                lastScanAt: Date.now(),
                lastSymbol: symbol,
                lastMessage: `${algo.name} · ${displaySymbol(symbol)} · ${command.reason}`,
              });
              continue;
            }

            if (algo.executionMode !== "auto") {
              pushStrategyAlert(
                symbol,
                algo.executionMode === "confirm" ? "Confirm strategy setup" : "Strategy signal",
                `${algo.name} · ${command.reason}`,
                command.side === "sell" ? "sell" : "buy"
              );
              useStrategyStore.getState().setRuntime({
                lastScanAt: Date.now(),
                lastSymbol: symbol,
                lastMessage: `${algo.name} · ${displaySymbol(symbol)} · ${algo.executionMode === "confirm" ? "Waiting for confirm" : "Signal only"}`,
              });
              continue;
            }

            const tickSize = symbol === session.symbol ? session.tickSize : resolveTickSize(livePrice, marketType);
            if (stale() || !useStrategyStore.getState().allowedStrategies.includes(algo.baseId)) return;
            const placed = await executeStrategyCommand(command, {
              marketType,
              bid: livePrice,
              ask: livePrice,
              lastPrice: livePrice,
              tickSize,
            });
            if (placed) {
              useStrategyStore.getState().rememberOrder(placed.id, `${algo.id}:${symbol}`);
              openTrades.push({ id: placed.id, symbol, side: placed.side, entryPrice: placed.entryPrice });
              pushStrategyAlert(symbol, `${placed.side === "buy" ? "Algo buy" : "Algo sell"}`, `${algo.name} · ${command.reason}`, placed.side);
            }
            useStrategyStore.getState().setRuntime({
              lastScanAt: Date.now(),
              lastSymbol: symbol,
              lastMessage: `${algo.name} · ${displaySymbol(symbol)} · ${command.reason}`,
            });
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Strategy scan failed";
        useStrategyStore.getState().setRuntime({ lastMessage: message });
      } finally {
        if (!cancelled) useStrategyStore.getState().setRuntime({ busy: false, lastScanAt: Date.now() });
        if (!cancelled) timer = setTimeout(() => void scan(), delay);
      }
    };

    timer = setTimeout(() => void scan(), 1200);
    const unsub = useStrategyStore.subscribe((state, previous) => {
      if (
        state.accountReady !== previous.accountReady ||
        state.enabled !== previous.enabled ||
        state.settings.scanIntervalSec !== previous.settings.scanIntervalSec ||
        state.profiles.some((profile, index) => profile.enabled !== previous.profiles[index]?.enabled || profile.scanIntervalSec !== previous.profiles[index]?.scanIntervalSec)
      ) {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => void scan(), 200);
      }
    });

    return () => {
      cancelled = true;
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, [sessionApi]);
}
