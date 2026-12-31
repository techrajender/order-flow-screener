// ============================================================
// MARKET DATA MANAGER
// Manages adapter lifecycle, feeds data into the order-flow engine
// and dispatches batched, normalized events to the session store.
// ============================================================

"use client";

import { venueSupports, venuesForSelection } from "@/lib/adapters/capabilities";
import { acquireAdapter, releaseAdapter } from "@/lib/session/adapterPool";
import { aggregateBooks, computeBandObi } from "@/lib/aggregation/marketAggregation";
import type { BaseExchangeAdapter } from "@/lib/adapters/base";
import {
  getCandleOpenTime,
  createEmptyCandle,
  applyTradeToCandle,
  applyZScores,
  computeVolumeProfile,
  computeOBI,
} from "@/lib/engine/orderFlowEngine";
import {
  applyTradeToSession,
  createFlowBar,
  createSessionStats,
  resolveTickSize,
} from "@/lib/engine/analytics";
import { aggregateDerivatives, mergeDerivatives } from "@/lib/engine/derivatives";
import {
  fetchOhlcKlines,
  fetchVenuePrints,
  footprintHistoryFallbackVenue,
  footprintHistoryVenue,
  HISTORY_CANDLES,
  historyLookbackMs,
  historyPagesForVenue,
  historyTickSize,
  MAX_HISTORY_TRADES,
  mergePrints,
  OLDER_HISTORY_PAGES,
  venuePagesOlderHistory,
} from "@/lib/engine/history";
import { candleFromOhlc, getChartCandleLimit, getFootprintCandleLimit, setChartCandleLimit, trimChartCandles, type OhlcBar } from "@/lib/engine/ohlcHistory";
import type { MarketDataBatch, TerminalStore } from "@/lib/store/terminalStore";
import type { StoreApi } from "zustand";
import type {
  Venue,
  VenueSelection,
  Timeframe,
  MarketType,
  NormalizedTrade,
  NormalizedOrderBook,
  FootprintCandle,
  FootprintLevel,
  OBISnapshot,
  FlowBar,
  MarketTicker,
  SessionStats,
  VenueConnection,
  NormalizedLiquidation,
  DerivativesSnapshot,
  DerivativesAggregate,
  OpenInterestPoint,
  BigTrade,
} from "@/lib/types/market";
import { RingBuffer } from "@/lib/session/RingBuffer";
import { DepthHistory, bookSides, type DepthSide } from "@/lib/engine/depthHistory";
import {
  AbsorptionDetector,
  DEFAULT_ABSORPTION,
  IcebergDetector,
  sanitizeAbsorption,
  type AbsorptionOptions,
  type MicroEvent,
} from "@/lib/engine/microstructure";
import { VenueTracker } from "@/lib/engine/venues";
import { SurfaceEngine } from "@/lib/engine/surfaces";
import { displaySymbol } from "@/lib/config/stocks";

const FLOW_BAR_MS = 1000;
const MAX_GAP_FILL_BARS = 120;
const FLUSH_INTERVAL_MS = 50;
const OI_SAMPLE_MS = 1000;
// Wait this long for every perp venue to report open interest before the
// summed series starts, so the total doesn't step up when a slow venue lands.
const OI_LOCK_GRACE_MS = 15_000;
const MAX_LIQUIDATION_AGE_MS = 60_000;
/** Prints at least this many × the session average are kept as big trades. */
export const BIG_TRADE_MIN_RATIO = 5;
/** Average print size needs this many trades before big-trade ratios mean anything. */
const BIG_TRADE_WARMUP_TRADES = 50;
/** Icebergs must trade at least this many × the average print. */
const ICEBERG_MIN_PRINT_RATIO = 10;
/** Executed prints kept for export (the visible tape keeps only 500). */
export const TAPE_LOG_SIZE = 20_000;

/** Receives every normalized event the manager accepts (used by the recorder). */
export interface MarketEventSink {
  trade(trade: NormalizedTrade, at: number): void;
  book(book: NormalizedOrderBook, at: number): void;
  liquidation(liquidation: NormalizedLiquidation, at: number): void;
  derivatives(snapshot: DerivativesSnapshot, at: number): void;
  seed(books: NormalizedOrderBook[], derivatives: DerivativesSnapshot[], at: number): void;
  depth(snapshot: { tick: number; index: Int32Array; size: Float32Array }, at: number): void;
  /** The market selection changed or the feed was torn down. */
  close(): void;
}

export interface ReplayConfig {
  venue: VenueSelection;
  symbol: string;
  marketType: MarketType;
  timeframe: Timeframe;
  imbalanceThreshold: number;
  selectedVenues: Venue[];
}

export class MarketDataManager {
  private readonly store: StoreApi<TerminalStore>;
  private adapters = new Map<Venue, BaseExchangeAdapter>();
  private books = new Map<Venue, NormalizedOrderBook>();
  private listeners = new Map<Venue, {
    tradeListener: (trade: NormalizedTrade) => void;
    bookListener: (book: NormalizedOrderBook) => void;
    statusListener: (conn: VenueConnection) => void;
    liquidationListener: (liquidation: NormalizedLiquidation) => void;
    derivativesListener: (snapshot: DerivativesSnapshot) => void;
  }>();
  private currentSymbol = "";
  private currentVenue: VenueSelection | null = null;
  private currentSelectedVenues: Venue[] = [];
  private currentMarketType: MarketType = "perpetual";
  private currentTimeframe: Timeframe = "5m";
  private currentTickSize = 10;
  private tickResolved = false;
  private currentImbalanceThreshold = 3;

  // Working candle state
  private currentCandleRef: FootprintCandle | null = null;
  private previousCandleRef: FootprintCandle | null = null; // last finalized candle, for late prints
  private allLevels: FootprintLevel[] = []; // rolling window for level z-score
  private cumulativeDelta = 0; // delta of all finalized candles

  // Flow bars & session
  private liveBar: FlowBar | null = null;
  private sessionCvd = 0;
  private session: SessionStats | null = null;

  private paused = false;
  private catchingUp = false;
  private catchUpLiveBuffer: NormalizedTrade[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingTrades: NormalizedTrade[] = [];
  private pendingOrderBook: NormalizedOrderBook | null = null;
  private pendingAggregatedBook: ReturnType<typeof aggregateBooks> = null;
  private pendingConnections = new Map<Venue, VenueConnection>();
  private pendingCandle: FootprintCandle | null = null;
  private profileDirty = false;
  private pendingTicker: MarketTicker | null = null;
  private pendingOBI: OBISnapshot | null = null;
  private pendingFlowBars: FlowBar[] = [];

  // Derivatives (perpetuals)
  private derivatives = new Map<Venue, DerivativesSnapshot>();
  private derivativesDirty = false;
  private pendingLiquidations: NormalizedLiquidation[] = [];
  private seenLiquidations = new Set<string>();
  private pendingOIPoints: OpenInterestPoint[] = [];
  private oiVenues: Set<Venue> | null = null;
  private secondTimer: ReturnType<typeof setInterval> | null = null;
  private subscribedAt = 0;
  private lastPrice = 0;

  // Big trades, export log, recording and replay
  private pendingBigTrades: BigTrade[] = [];
  private tapeLog = new RingBuffer<NormalizedTrade>(TAPE_LOG_SIZE);
  private recorder: MarketEventSink | null = null;
  private replaying = false;
  private replayClock = 0;
  private lastSecondSample = 0;

  // Microstructure
  /** One-second resting-liquidity snapshots for the heatmap (read by the footprint). */
  readonly depthHistory = new DepthHistory();
  private depthDirty = false;
  private absorptionOptions: AbsorptionOptions = DEFAULT_ABSORPTION;
  private absorption = new AbsorptionDetector(0, this.absorptionOptions);
  private icebergs = new IcebergDetector();
  private pendingMicro: MicroEvent[] = [];
  private venueTracker = new VenueTracker();
  /** One-second columns for the 3D surfaces view (read by SurfacesView). */
  readonly surfaces = new SurfaceEngine();
  private venueDirty = false;
  private lastVenueCopy = 0;
  private lastMid = 0;
  /** Wall time when live; the replay's virtual time during a replay. */
  private clock = (): number => (this.replaying ? this.replayClock : Date.now());

  // Footprint history backfill
  private historyGen = 0;
  private historyAbort: AbortController | null = null;
  private olderHistoryAbort: AbortController | null = null;
  private ohlcAbort: AbortController | null = null;
  private historyLoading = false;
  private historyPaging = false;
  private historyExhausted = false;
  private historyFillRunning = false;
  private ohlcFillRunning = false;
  private ohlcExhausted = false;
  private historyRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private historyTarget = 12;
  private visibleHistory = 0;
  private historyPrintFallback = false;
  private pendingOlderPrints: NormalizedTrade[] = [];
  private historyLiveBuffer: NormalizedTrade[] = [];
  private historyIds = new Set<string>();
  private historyWatermark = new Map<Venue, number>();
  private lastLivePrint = new Map<Venue, number>();
  private historyEdge = new Map<Venue, { time: number; id: string }>();
  private klineOhlc = new Map<number, { open: number; high: number; low: number; close: number }>();

  constructor(store: StoreApi<TerminalStore>) {
    this.store = store;
  }

  subscribe(
    venue: VenueSelection,
    symbol: string,
    marketType: MarketType,
    timeframe: Timeframe,
    tickSize: number,
    imbalanceThreshold: number,
    selectedVenues?: Venue[]
  ): void {
    // While a recording is replaying, the live feed stays disconnected.
    if (this.replaying) return;
    const venues = selectedVenues?.length
      ? selectedVenues
      : venuesForSelection(venue, marketType, symbol);
    if (!venues.length || venues.some((selected) => !venueSupports(selected, symbol, marketType))) {
      this.store.getState().updateConnection({
        venue: venues[0] ?? "bybit-futures",
        status: "error",
        lastHeartbeat: 0,
        reconnectAttempts: 0,
        error: `${venue} does not support ${displaySymbol(symbol)} ${marketType}`,
      });
      return;
    }
    if (
      this.adapters.size > 0 &&
      this.currentVenue === venue &&
      JSON.stringify(this.currentSelectedVenues) === JSON.stringify(venues) &&
      this.currentSymbol === symbol &&
      this.currentTimeframe === timeframe
    ) {
      this.currentImbalanceThreshold = imbalanceThreshold;
      if (!this.tickResolved) this.currentTickSize = tickSize;
      return;
    }

    this.disconnect();

    this.currentVenue = venue;
    this.currentSelectedVenues = [...venues];
    this.currentSymbol = symbol;
    this.currentMarketType = marketType;
    this.currentTimeframe = timeframe;
    this.currentTickSize = tickSize;
    this.tickResolved = false;
    this.currentImbalanceThreshold = imbalanceThreshold;
    // Buffer live prints before the socket can emit, otherwise the first
    // trade opens the current candle and the later history batch is dropped
    // as a late print.
    this.startHistoryBackfill();

    for (const selectedVenue of venues) {
      const adapter = acquireAdapter(selectedVenue, symbol, marketType);
      if (!adapter) continue;
      const tradeListener = (trade: NormalizedTrade) => this.onTrade(trade);
      const bookListener = (book: NormalizedOrderBook) => this.onOrderBook(book);
      const statusListener = (conn: VenueConnection) => {
        this.pendingConnections.set(conn.venue, conn);
        this.scheduleFlush();
      };
      const liquidationListener = (liquidation: NormalizedLiquidation) => this.onLiquidation(liquidation);
      const derivativesListener = (snapshot: DerivativesSnapshot) => this.onDerivatives(snapshot);
      adapter.on("trade", tradeListener);
      adapter.on("orderbook", bookListener);
      adapter.on("status", statusListener);
      adapter.on("liquidation", liquidationListener);
      adapter.on("derivatives", derivativesListener);
      this.adapters.set(selectedVenue, adapter);
      this.listeners.set(selectedVenue, { tradeListener, bookListener, statusListener, liquidationListener, derivativesListener });
      // A pooled adapter may already be open (another view holds it), so its
      // "live" event has already fired: start from its current status.
      this.pendingConnections.set(selectedVenue, adapter.getStatus());
    }
    this.scheduleFlush();

    this.surfaces.setVenues(venues);
    this.subscribedAt = Date.now();
    this.secondTimer = setInterval(() => this.sampleSecond(Date.now()), OI_SAMPLE_MS);
  }

  /**
   * Tear down the live feed and reconnect so history backfill and the
   * footprint rebuild from scratch. No-ops during a replay.
   */
  /** Apply the user's chart-candle cap and keep loading footprint for that history. */
  setHistoryCandleLimit(limit: number): void {
    const prev = getChartCandleLimit();
    const next = setChartCandleLimit(limit);
    const state = this.store.getState();
    const trimmed = trimChartCandles(state.candles, next);
    if (trimmed !== state.candles) this.store.setState({ candles: trimmed });
    if (this.historyTarget > next) this.historyTarget = next;
    const hasOhlc = trimmed.some((candle) => candle.ohlcOnly);
    if (next === prev && !hasOhlc) return;
    if (hasOhlc) {
      this.reloadChartData();
    }
  }

  /** Update absorption detector thresholds; resets warm-up only if windowMs changed. */
  setAbsorptionOptions(options: AbsorptionOptions): void {
    const next = sanitizeAbsorption(options);
    this.absorptionOptions = next;
    this.absorption.setOptions(next);
  }

  private bgRefreshRunning = false;

  reloadChartData(): void {
    if (this.replaying) return;
    const state = this.store.getState();
    const venue = this.currentVenue ?? state.venue;
    const symbol = this.currentSymbol || state.symbol;
    if (!venue || !symbol) return;
    // Background refresh: keep live candles, WebSockets, and zoom/pan intact when data is already loaded.
    if (this.currentVenue && (state.candles.length > 0 || state.currentCandle !== null)) {
      if (!this.bgRefreshRunning) {
        const gen = this.historyGen;
        const controller = new AbortController();
        void this.refreshChartInBackground(gen, controller.signal, true);
      }
      return;
    }
    const marketType = this.currentVenue ? this.currentMarketType : state.marketType;
    const timeframe = this.currentVenue ? this.currentTimeframe : state.timeframe;
    const tickSize = this.currentTickSize || state.tickSize;
    const imbalanceThreshold = this.currentImbalanceThreshold;
    const selectedVenues = this.currentSelectedVenues.length
      ? [...this.currentSelectedVenues]
      : [...state.selectedVenues];
    // Keep an in-progress recording attached; disconnect() would close it.
    const recorder = this.recorder;
    this.recorder = null;
    this.disconnect();
    this.subscribe(venue, symbol, marketType, timeframe, tickSize, imbalanceThreshold, selectedVenues);
    if (recorder) this.setRecorder(recorder);
  }

  /** Merge latest exchange OHLC silently in the background without blanking the chart or restarting streams. */
  private async refreshChartInBackground(gen: number, signal: AbortSignal, force = false): Promise<void> {
    if (this.bgRefreshRunning || this.replaying || !this.currentSymbol) return;
    this.bgRefreshRunning = true;
    this.store.setState({ isRefreshing: true });
    try {
      const store = this.store.getState();
      const target = Math.min(getChartCandleLimit(), Math.max(store.candles.length + 20, 120));
      const count = force ? Math.min(target, 500) : Math.min(target, 120);
      const bars = await fetchOhlcKlines(
        this.currentSymbol,
        this.currentMarketType,
        this.currentTimeframe,
        Date.now(),
        count,
        signal,
        this.klineSourceVenue(),
        force
      );
      if (gen !== this.historyGen || !bars.length) return;
      this.rememberKlines(bars);
      const byTime = new Map(bars.map((bar) => [bar.openTime, bar]));
      const currentOpen = this.currentCandleRef?.openTime ?? null;
      const merged = new Map<number, FootprintCandle>();
      for (const candle of this.store.getState().candles) {
        const bar = byTime.get(candle.openTime);
        if (!bar) {
          merged.set(candle.openTime, candle);
          continue;
        }
        const next: FootprintCandle = {
          ...candle,
          open: bar.open,
          high: candle.complete || candle.ohlcOnly ? bar.high : Math.max(candle.high, bar.high),
          low: candle.complete || candle.ohlcOnly ? bar.low : Math.min(candle.low, bar.low),
          close: candle.complete || candle.ohlcOnly ? bar.close : candle.close,
        };
        merged.set(candle.openTime, next);
      }
      // Insert any missed bars in strict chronological order (excluding the live candle).
      const lastBarOpen = bars[bars.length - 1]?.openTime ?? 0;
      for (const bar of bars) {
        if (merged.has(bar.openTime) || (currentOpen !== null && bar.openTime >= currentOpen)) continue;
        merged.set(bar.openTime, {
          ...candleFromOhlc(bar, this.currentTimeframe),
          complete: bar.openTime < lastBarOpen,
        });
      }
      const nextCandles = trimChartCandles(
        [...merged.values()].sort((a, b) => a.openTime - b.openTime),
        getChartCandleLimit()
      );
      let cvd = 0;
      for (const candle of nextCandles) {
        cvd += candle.delta;
        candle.cumulativeDelta = cvd;
      }
      this.cumulativeDelta = cvd;
      if (this.currentCandleRef) {
        const liveBar = byTime.get(this.currentCandleRef.openTime);
        if (liveBar) {
          this.currentCandleRef.open = liveBar.open;
          this.currentCandleRef.high = Number.isFinite(this.currentCandleRef.high)
            ? Math.max(this.currentCandleRef.high, liveBar.high)
            : liveBar.high;
          this.currentCandleRef.low = Number.isFinite(this.currentCandleRef.low)
            ? Math.min(this.currentCandleRef.low, liveBar.low)
            : liveBar.low;
        }
        this.currentCandleRef.cumulativeDelta = cvd + this.currentCandleRef.delta;
        this.pendingCandle = { ...this.currentCandleRef };
      }
      this.store.setState({ candles: nextCandles, historyStatus: "ready" });
      this.scheduleFlush();
    } catch {
      // Keep existing live chart data untouched if a background refresh fails.
    } finally {
      this.bgRefreshRunning = false;
      if (gen === this.historyGen) this.store.setState({ isRefreshing: false });
    }
  }

  /** Once-a-second work: open interest, depth snapshot, iceberg confirmation, venue stats. */
  private sampleSecond(now: number): void {
    if (this.paused && !this.replaying) return;
    const openInterest = this.currentMarketType === "perpetual" ? this.sampleOpenInterest(now) : null;
    const sides: DepthSide[] = [];
    for (const [venue, book] of this.books) sides.push(this.adapters.get(venue)?.depthSides?.() ?? bookSides(book));
    const mid = this.lastMid || this.lastPrice;
    this.surfaces.sample(now, {
      sides,
      mid,
      derivatives: [...this.derivatives.values()],
      openInterest,
      lastPrice: this.lastPrice,
    });
    // Live: sample each venue's full in-memory book. Replay: depth comes from recorded snapshots.
    if (!this.replaying && this.tickResolved && sides.length) {
      const snapshot = this.depthHistory.add(now, sides, this.currentTickSize, mid);
      if (snapshot) {
        this.depthDirty = true;
        this.recorder?.depth({ tick: this.currentTickSize, index: snapshot.index, size: snapshot.size }, now);
      }
    }
    if (this.session && this.session.trades >= BIG_TRADE_WARMUP_TRADES) {
      const average = this.session.volume / this.session.trades;
      const found = this.icebergs.evaluate(this.trackTime(), average * ICEBERG_MIN_PRINT_RATIO);
      if (found.length) this.pendingMicro.push(...found);
    }
    this.scheduleFlush();
  }

  /** Exchange-time "now" for detectors that compare against trade timestamps. */
  private trackTime(): number {
    return this.session ? Math.max(this.clock(), this.session.startTime) : this.clock();
  }

  // ─── Recording ─────────────────────────────────────────────────
  setRecorder(recorder: MarketEventSink | null): void {
    this.recorder = recorder;
    if (recorder) recorder.seed([...this.books.values()], [...this.derivatives.values()], this.clock());
  }

  get isRecording(): boolean {
    return this.recorder !== null;
  }

  get tapeLogSize(): number {
    return this.tapeLog.size;
  }

  /** Executed prints for export, newest first. */
  getTapeLog(): NormalizedTrade[] {
    return this.tapeLog.newestFirst();
  }

  // ─── Replay ────────────────────────────────────────────────────
  /** Tear down the live feed and reset state so recorded events can be fed in. */
  beginReplay(config: ReplayConfig, startTime: number): void {
    this.replaying = false;
    this.disconnect();
    this.replaying = true;
    this.replayClock = startTime;
    this.lastSecondSample = Math.floor(startTime / OI_SAMPLE_MS) * OI_SAMPLE_MS;
    this.subscribedAt = startTime;
    this.currentVenue = config.venue;
    this.currentSelectedVenues = [...config.selectedVenues];
    this.currentSymbol = config.symbol;
    this.currentMarketType = config.marketType;
    this.currentTimeframe = config.timeframe;
    this.currentImbalanceThreshold = config.imbalanceThreshold;
    this.tickResolved = false;
    this.surfaces.setVenues(config.selectedVenues);
  }

  /** Feed one recorded event; `at` is its original arrival time. */
  ingest(kind: "t" | "b" | "l" | "d" | "h", payload: unknown, at: number): void {
    if (!this.replaying) return;
    this.advanceClock(at);
    if (kind === "h") {
      const depth = payload as { tick: number; index: Int32Array; size: Float32Array };
      if (this.depthHistory.addSnapshot(at, depth.index, depth.size, depth.tick)) this.depthDirty = true;
      this.scheduleFlush();
      return;
    }
    if (kind === "t") this.onTrade(payload as NormalizedTrade);
    else if (kind === "b") this.onOrderBook(payload as NormalizedOrderBook);
    else if (kind === "l") this.onLiquidation(payload as NormalizedLiquidation);
    else this.onDerivatives(payload as DerivativesSnapshot);
  }

  /** Move the virtual clock forward, running the once-a-second work for each second crossed. */
  advanceClock(time: number): void {
    if (!this.replaying || time <= this.replayClock) return;
    this.replayClock = time;
    const target = Math.floor(time / OI_SAMPLE_MS) * OI_SAMPLE_MS;
    // Bound the catch-up after a long gap in the recording.
    let next = Math.max(this.lastSecondSample + OI_SAMPLE_MS, target - 120 * OI_SAMPLE_MS);
    for (; next <= target; next += OI_SAMPLE_MS) this.sampleSecond(next);
    this.lastSecondSample = target;
  }

  /** Flush whatever is pending right away (used after a fast-forward). */
  flushNow(): void {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    this.flush();
  }

  endReplay(): void {
    if (!this.replaying) return;
    this.disconnect();
    this.replaying = false;
    this.currentVenue = null;
    this.currentSelectedVenues = [];
    this.currentSymbol = "";
  }

  get isReplaying(): boolean {
    return this.replaying;
  }

  disconnect(): void {
    this.stopHistoryBackfill();
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    this.pendingTrades = [];
    this.pendingOrderBook = null;
    this.pendingAggregatedBook = null;
    this.pendingCandle = null;
    this.profileDirty = false;
    this.pendingTicker = null;
    this.pendingOBI = null;
    this.pendingFlowBars = [];
    this.pendingConnections.clear();
    if (this.secondTimer) clearInterval(this.secondTimer);
    this.secondTimer = null;
    this.depthHistory.clear();
    this.depthDirty = false;
    this.lastMid = 0;
    this.absorption = new AbsorptionDetector(0, this.absorptionOptions);
    this.icebergs.reset();
    this.pendingMicro = [];
    this.venueTracker.clear();
    this.venueDirty = false;
    this.surfaces.clear();
    this.derivatives.clear();
    this.derivativesDirty = false;
    this.pendingLiquidations = [];
    this.seenLiquidations.clear();
    this.pendingOIPoints = [];
    this.oiVenues = null;
    this.lastPrice = 0;
    this.pendingBigTrades = [];
    this.tapeLog.clear();
    if (this.recorder) {
      const recorder = this.recorder;
      this.recorder = null;
      recorder.close();
    }
    for (const [venue, adapter] of this.adapters) {
      const listeners = this.listeners.get(venue);
      if (listeners) {
        adapter.removeListener("trade", listeners.tradeListener);
        adapter.removeListener("orderbook", listeners.bookListener);
        adapter.removeListener("status", listeners.statusListener);
        adapter.removeListener("liquidation", listeners.liquidationListener);
        adapter.removeListener("derivatives", listeners.derivativesListener);
      }
      releaseAdapter(venue, this.currentSymbol, this.currentMarketType);
    }
    this.adapters.clear();
    this.listeners.clear();
    this.books.clear();
    this.currentCandleRef = null;
    this.previousCandleRef = null;
    this.allLevels = [];
    this.cumulativeDelta = 0;
    this.liveBar = null;
    this.sessionCvd = 0;
    this.session = null;
    this.historyIds.clear();
    this.historyWatermark.clear();
    this.lastLivePrint.clear();
    this.historyEdge.clear();
    this.catchingUp = false;
    this.catchUpLiveBuffer = [];
    this.store.getState().resetMarketData();
  }

  private stopHistoryBackfill(): void {
    this.historyGen += 1;
    this.historyAbort?.abort();
    this.historyAbort = null;
    this.olderHistoryAbort?.abort();
    this.olderHistoryAbort = null;
    this.ohlcAbort?.abort();
    this.ohlcAbort = null;
    if (this.historyRetryTimer) {
      clearTimeout(this.historyRetryTimer);
      this.historyRetryTimer = null;
    }
    this.historyLoading = false;
    this.historyPaging = false;
    this.historyExhausted = false;
    this.historyFillRunning = false;
    this.ohlcFillRunning = false;
    this.ohlcExhausted = false;
    this.historyTarget = this.visibleHistory || 12;
    this.historyLiveBuffer = [];
    this.historyEdge.clear();
    this.historyPrintFallback = false;
    this.pendingOlderPrints = [];
    this.klineOhlc.clear();
  }

  private footprintCandleCount(): number {
    const state = this.store.getState();
    return state.candles.length + (state.currentCandle || this.currentCandleRef ? 1 : 0);
  }

  /**
   * Fetch older footprint prints until the chart has `minCandles` columns.
   * Called on connect and whenever the user pans toward older candles.
   */
  /** Visible chart width, used so refresh loads one screen before any pan. */
  setVisibleHistory(count: number): void {
    const next = Math.min(getChartCandleLimit(), Math.max(1, Math.ceil(count)));
    this.visibleHistory = next;
    if (this.chartCandleCount() === 0) this.historyTarget = next;
    else if (next > this.historyTarget) this.requestOlderHistory(next);
  }

  requestOlderHistory(minCandles = HISTORY_CANDLES): void {
    if (this.replaying || this.currentMarketType === "forex" || typeof window === "undefined") return;
    const requested = Math.min(getChartCandleLimit(), Math.max(1, Math.ceil(minCandles)));
    const nextTarget = Math.max(this.historyTarget, requested);
    this.historyTarget = nextTarget;
    // Every pan asks again, even if an earlier fill stopped short of the target.
    if (this.chartCandleCount() < this.historyTarget || !this.footprintCoversLoadedChart()) {
      this.historyExhausted = false;
      this.ohlcExhausted = false;
    }
    this.seedHistoryEdge();
    this.ensureHistoryFetchEdges();
    if (this.historyRetryTimer) {
      clearTimeout(this.historyRetryTimer);
      this.historyRetryTimer = null;
    }
    if (this.historyLoading) return;
    if (
      this.chartCandleCount() >= this.historyTarget &&
      this.footprintCoversLoadedChart()
    ) return;
    // Candlesticks land first, including the next screen after a pan.
    // Footprint prints fill those same columns after the OHLC chart is on screen.
    if (
      !this.ohlcExhausted &&
      this.chartCandleCount() < this.historyTarget &&
      this.chartCandleCount() < getChartCandleLimit()
    ) {
      if (!this.ohlcFillRunning) void this.fillOhlcHistory();
      return;
    }
    if (this.historyFillRunning || this.ohlcFillRunning) return;
    if (this.canLoadOlderTrades()) {
      void this.fillOlderHistory();
    }
  }

  /** Venues that can page older prints, or Binance when the selection cannot. */
  private historyFetchVenues(): Venue[] {
    const mapped = this.currentSelectedVenues.map((venue) => {
      const source = footprintHistoryVenue(venue, this.currentMarketType);
      if (this.historyPrintFallback && (source === "binance-futures" || source === "binance-spot")) {
        return footprintHistoryFallbackVenue(this.currentMarketType);
      }
      return source;
    });
    return [...new Set(mapped)];
  }

  /** Trade-level history can still grow the footprint without passing the ladder cap. */
  private canLoadOlderTrades(): boolean {
    if (this.historyExhausted || !this.historyEdge.size) return false;
    if (this.historyIds.size >= MAX_HISTORY_TRADES) return false;
    if (this.footprintLadderCount() >= getFootprintCandleLimit()) return false;
    if (!this.historyFetchVenues().some(venuePagesOlderHistory)) {
      this.historyExhausted = true;
      return false;
    }
    return true;
  }

  private chartCandleCount(): number {
    const state = this.store.getState();
    return state.candles.length + (state.currentCandle || this.currentCandleRef ? 1 : 0);
  }

  private footprintLadderCount(): number {
    const state = this.store.getState();
    let count = state.currentCandle || this.currentCandleRef ? 1 : 0;
    for (const candle of state.candles) if (!candle.ohlcOnly) count += 1;
    return count;
  }

  /** True when every loaded column has a ladder and prints reach the oldest open. */
  private footprintCoversLoadedChart(): boolean {
    const candles = this.store.getState().candles;
    if (candles.some((candle) => candle.ohlcOnly)) return false;
    if (this.footprintLadderCount() < Math.min(this.historyTarget, this.chartCandleCount())) return false;
    if (!candles.length) return this.footprintLadderCount() > 0;
    return this.oldestHistoryEdge() <= candles[0].openTime;
  }

  /** Oldest print already on the chart, or now if history has not landed yet. */
  private seedHistoryEdge(): void {
    if (this.historyEdge.size) return;
    const time = this.session?.startTime || Date.now();
    for (const venue of this.historyFetchVenues()) {
      this.historyEdge.set(venue, { time, id: "" });
    }
  }

  /** Copy the oldest known edge onto fallback venues that page older prints. */
  private ensureHistoryFetchEdges(): void {
    const oldest = this.oldestHistoryEdge();
    const time = Number.isFinite(oldest) ? oldest : (this.session?.startTime || Date.now());
    for (const venue of this.historyFetchVenues()) {
      if (!this.historyEdge.has(venue)) this.historyEdge.set(venue, { time, id: "" });
    }
  }

  /** Keep paging older prints until the target candle count is on the chart. */
  private async fillOlderHistory(): Promise<void> {
    if (this.historyFillRunning) return;
    this.historyFillRunning = true;
    const gen = this.historyGen;
    this.historyPaging = true;
    this.store.setState({ historyStatus: "loading" });
    try {
      let misses = 0;
      while (
        gen === this.historyGen &&
        !this.historyExhausted &&
        this.footprintLadderCount() < getFootprintCandleLimit() &&
        !this.footprintCoversLoadedChart() &&
        this.chartCandleCount() >= this.historyTarget &&
        this.historyIds.size < MAX_HISTORY_TRADES
      ) {
        const before = this.footprintCandleCount();
        const edgeBefore = this.oldestHistoryEdge();
        const batch = await this.fetchOlderHistoryBatch(gen);
        if (gen !== this.historyGen) return;
        const edgeMoved = this.oldestHistoryEdge() < edgeBefore;
        if (batch.added || edgeMoved || this.footprintCandleCount() > before) {
          misses = 0;
          // Footprint fills in after the candlesticks, one batch at a time.
          await new Promise((resolve) => setTimeout(resolve, 280));
          continue;
        }
        misses += 1;
        // A timeout or rate-limit is not the end of history. Retry, then wait
        // and let the next pan or timer ask again.
        if (batch.failed) {
          if (misses < 6) {
            await new Promise((resolve) => setTimeout(resolve, 2_000 * misses));
            continue;
          }
          this.scheduleHistoryRetry(gen);
          break;
        }
        if (misses < 3) {
          await new Promise((resolve) => setTimeout(resolve, 400 * misses));
          continue;
        }
        this.historyExhausted = true;
        break;
      }
      if (gen === this.historyGen) this.store.setState({ historyStatus: "ready" });
    } catch {
      if (gen !== this.historyGen) return;
      this.store.setState({ historyStatus: "error" });
    } finally {
      if (gen !== this.historyGen) return;
      this.historyPaging = false;
      this.historyFillRunning = false;
      this.scheduleFlush();
      // A pan during the last batch may have raised the target.
      if (!this.historyRetryTimer && (this.chartCandleCount() < this.historyTarget || !this.footprintCoversLoadedChart())) {
        this.requestOlderHistory(this.historyTarget);
      } else if (gen === this.historyGen) {
        this.store.setState({ historyStatus: "ready" });
      }
    }
  }

  private scheduleHistoryRetry(gen: number): void {
    if (this.historyRetryTimer) clearTimeout(this.historyRetryTimer);
    this.historyRetryTimer = setTimeout(() => {
      this.historyRetryTimer = null;
      if (gen !== this.historyGen) return;
      this.requestOlderHistory(this.historyTarget);
    }, 8_000);
  }

  /** Fill older columns with OHLC klines so the chart can draw history immediately. */
  private async fillOhlcHistory(): Promise<void> {
    if (this.ohlcFillRunning || this.ohlcExhausted) return;
    if (this.currentMarketType === "forex") return;
    this.ohlcFillRunning = true;
    const gen = this.historyGen;
    this.store.setState({ historyStatus: "loading" });
    const abort = new AbortController();
    this.ohlcAbort = abort;
    try {
      while (
        gen === this.historyGen &&
        !this.ohlcExhausted &&
        this.chartCandleCount() < this.historyTarget &&
        this.chartCandleCount() < getChartCandleLimit()
      ) {
        const state = this.store.getState();
        const oldest = state.candles[0]?.openTime ?? this.currentCandleRef?.openTime ?? Date.now();
        const need = Math.min(
          getChartCandleLimit() - this.chartCandleCount(),
          Math.max(1, this.historyTarget - this.chartCandleCount())
        );
        let bars;
        try {
          bars = await fetchOhlcKlines(
            this.currentSymbol,
            this.currentMarketType,
            this.currentTimeframe,
            oldest - 1,
            need,
            abort.signal,
            this.klineSourceVenue()
          );
        } catch {
          if (gen !== this.historyGen) return;
          this.scheduleHistoryRetry(gen);
          break;
        }
        if (gen !== this.historyGen) return;
        const older = bars.filter((bar) => bar.openTime < oldest);
        if (!older.length) {
          this.ohlcExhausted = true;
          break;
        }
        if (!this.applyOhlcHistory(older)) {
          this.ohlcExhausted = true;
          break;
        }
        if (older.length < need) this.ohlcExhausted = older.length === 0;
      }
      if (gen === this.historyGen) {
        await this.stampChartOhlc(gen, abort.signal);
        this.store.setState({ historyStatus: "ready" });
      }
    } catch {
      if (gen !== this.historyGen) return;
      this.store.setState({ historyStatus: "error" });
    } finally {
      if (this.ohlcAbort === abort) this.ohlcAbort = null;
      if (gen !== this.historyGen) return;
      this.ohlcFillRunning = false;
      this.scheduleFlush();
      if (!this.historyRetryTimer && !this.ohlcExhausted && this.chartCandleCount() < this.historyTarget) {
        void this.fillOhlcHistory();
      } else if (!this.historyFillRunning && this.canLoadOlderTrades()) {
        void this.fillOlderHistory();
      }
    }
  }

  private klineSourceVenue(): Venue | undefined {
    return this.currentSelectedVenues[0];
  }

  /** Copy exchange OHLC onto loaded candles so a partial trade backfill cannot leave a wrong open/high/low. */
  private async stampChartOhlc(gen: number, signal: AbortSignal): Promise<void> {
    const count = Math.min(getChartCandleLimit(), Math.max(this.chartCandleCount(), HISTORY_CANDLES));
    if (!count || !this.currentSymbol) return;
    try {
      const bars = await fetchOhlcKlines(
        this.currentSymbol,
        this.currentMarketType,
        this.currentTimeframe,
        Date.now(),
        count,
        signal,
        this.klineSourceVenue()
      );
      if (gen !== this.historyGen || !bars.length) return;
      this.rememberKlines(bars);
      this.applyKlineOhlc(bars);
    } catch {
      // Footprint OHLC from trades stays in place if klines are unavailable.
    }
  }

  private applyKlineOhlc(bars: { openTime: number; open: number; high: number; low: number; close: number }[]): void {
    const byTime = new Map(bars.map((bar) => [bar.openTime, bar]));
    const stamp = (candle: FootprintCandle | null) => {
      if (!candle) return;
      const bar = byTime.get(candle.openTime);
      if (!bar) return;
      candle.open = bar.open;
      if (candle.complete || candle.ohlcOnly) {
        candle.high = bar.high;
        candle.low = bar.low;
        candle.close = bar.close;
        return;
      }
      candle.high = Number.isFinite(candle.high) ? Math.max(candle.high, bar.high) : bar.high;
      candle.low = Number.isFinite(candle.low) ? Math.min(candle.low, bar.low) : bar.low;
    };
    for (const candle of this.store.getState().candles) stamp(candle);
    stamp(this.currentCandleRef);
    this.pendingCandle = this.currentCandleRef ? { ...this.currentCandleRef } : null;
    this.scheduleFlush();
  }

  /** Prepend OHLC-only columns. Profile, tape and flow stay on trade prints. */
  private applyOhlcHistory(bars: { openTime: number; open: number; high: number; low: number; close: number; volume: number; tradeCount: number; takerBuyVolume: number }[]): boolean {
    const store = this.store.getState();
    const existing = new Set(store.candles.map((candle) => candle.openTime));
    if (this.currentCandleRef) existing.add(this.currentCandleRef.openTime);
    this.rememberKlines(bars);
    const older = bars
      .filter((bar) => !existing.has(bar.openTime))
      .map((bar) => candleFromOhlc(bar, this.currentTimeframe))
      .sort((a, b) => a.openTime - b.openTime);
    if (!older.length) return false;
    const finalized = [...older, ...store.candles];
    let cvd = 0;
    for (const candle of finalized) {
      cvd += candle.delta;
      candle.cumulativeDelta = cvd;
    }
    this.cumulativeDelta = cvd;
    if (this.currentCandleRef) this.currentCandleRef.cumulativeDelta = cvd + this.currentCandleRef.delta;
    store.prependCandles(older);
    this.pendingCandle = this.currentCandleRef ? { ...this.currentCandleRef } : null;
    this.scheduleFlush();
    if (this.pendingOlderPrints.length) this.applyOlderFootprintHistory([]);
    return true;
  }

  private async fetchOlderHistoryBatch(gen: number): Promise<{ added: boolean; failed: boolean }> {
    const abort = new AbortController();
    this.olderHistoryAbort = abort;
    this.ensureHistoryFetchEdges();
    const venues = this.historyFetchVenues();
    const symbol = this.currentSymbol;
    const marketType = this.currentMarketType;
    const remaining = Math.max(1, this.historyTarget - this.footprintLadderCount() + 1);
    const lookback = historyLookbackMs(this.currentTimeframe, remaining);
    try {
      let failed = false;
      const fetchVenues = async (fetchList: Venue[]) => Promise.all(fetchList.map(async (venue) => {
        const edge = this.historyEdge.get(venue);
        if (!edge) return [];
        const to = edge.time - 1;
        try {
          return await fetchVenuePrints(venue, symbol, marketType, to - lookback, to, abort.signal, {
            beforeId: edge.id || undefined,
            pages: historyPagesForVenue(venue, OLDER_HISTORY_PAGES * (venue === "okx-futures" || venue === "okx-spot" ? 100 : 1000)),
          });
        } catch {
          failed = true;
          if (venue === "binance-futures" || venue === "binance-spot") this.historyPrintFallback = true;
          return [];
        }
      }));
      let parts = await fetchVenues(venues);
      if (gen !== this.historyGen) return { added: false, failed };
      if (this.historyPrintFallback && parts.every((part) => part.length === 0)) {
        failed = false;
        this.ensureHistoryFetchEdges();
        parts = await fetchVenues(this.historyFetchVenues());
        if (gen !== this.historyGen) return { added: false, failed };
      }
      const prints = mergePrints(parts);
      // Always walk the fetch venues back to the oldest print in this batch.
      // Fallback venues such as Binance otherwise keep the live-edge timestamp
      // and request the same aggTrade page again.
      this.advanceHistoryEdges(prints);
      const added = this.applyOlderFootprintHistory(prints);
      if (added) this.flushNow();
      return { added, failed };
    } finally {
      if (this.olderHistoryAbort === abort) this.olderHistoryAbort = null;
    }
  }

  /** Load the candlestick chart first, then footprint prints for those candles. */
  private startHistoryBackfill(): void {
    this.stopHistoryBackfill();
    if (this.replaying || this.currentMarketType === "forex" || typeof window === "undefined") {
      this.store.setState({ historyStatus: "ready" });
      return;
    }
    const gen = this.historyGen;
    const abort = new AbortController();
    this.historyAbort = abort;
    this.historyLoading = true;
    this.historyLiveBuffer = [];
    this.historyTarget = Math.min(
      getChartCandleLimit(),
      Math.max(1, this.visibleHistory || this.historyTarget || HISTORY_CANDLES)
    );
    this.store.setState({ historyStatus: "loading" });
    const to = Date.now();
    const from = to - historyLookbackMs(this.currentTimeframe, this.historyTarget);
    const venues = [...this.currentSelectedVenues];
    const symbol = this.currentSymbol;
    const marketType = this.currentMarketType;
    const timeout = setTimeout(() => abort.abort(), 12_000);
    void (async () => {
      try {
        try {
          await this.seedChartOhlc(abort.signal);
        } catch {
          // Footprint history can still load when klines are unavailable.
        }
        if (gen !== this.historyGen) return;
        this.flushNow();
        const parts = await Promise.all(venues.map(async (venue) => {
          try {
            return await fetchVenuePrints(venue, symbol, marketType, from, to, abort.signal, {
              pages: historyPagesForVenue(venue, 24_000),
            });
          } catch {
            return [];
          }
        }));
        if (gen !== this.historyGen) return;
        this.applyFootprintHistory(mergePrints(parts));
        this.store.setState({ historyStatus: "ready" });
      } catch {
        if (gen !== this.historyGen) return;
        this.store.setState({ historyStatus: "error" });
      } finally {
        clearTimeout(timeout);
        if (gen !== this.historyGen) return;
        this.finishHistoryLoad();
        this.requestOlderHistory(this.historyTarget);
      }
    })();
  }

  /** Paint exchange candlesticks before any footprint ladder is rebuilt. */
  private async seedChartOhlc(signal: AbortSignal): Promise<void> {
    const limit = Math.min(getChartCandleLimit(), Math.max(1, this.historyTarget));
    const bars: OhlcBar[] = [];
    let end = Date.now();
    while (bars.length < limit) {
      const page = await fetchOhlcKlines(
        this.currentSymbol,
        this.currentMarketType,
        this.currentTimeframe,
        end,
        limit - bars.length,
        signal,
        this.klineSourceVenue()
      );
      const older = page
        .filter((bar) => !bars.length || bar.openTime < bars[0].openTime)
        .sort((a, b) => a.openTime - b.openTime);
      if (!older.length) break;
      bars.unshift(...older);
      end = older[0].openTime - 1;
      if (page.length < Math.min(limit - (bars.length - older.length), 1000)) break;
    }
    if (bars.length) {
      this.rememberKlines(bars);
      this.applyChartKlines(bars.slice(-limit));
    }
  }

  private rememberKlines(bars: { openTime: number; open: number; high: number; low: number; close: number }[]): void {
    for (const bar of bars) {
      this.klineOhlc.set(bar.openTime, { open: bar.open, high: bar.high, low: bar.low, close: bar.close });
    }
  }

  /** Put the exchange candlestick prices back on a closed candle. */
  private restoreKlineOhlc(candle: FootprintCandle): void {
    if (!candle.complete) return;
    const bar = this.klineOhlc.get(candle.openTime);
    if (!bar) return;
    candle.open = bar.open;
    candle.high = bar.high;
    candle.low = bar.low;
    candle.close = bar.close;
  }

  /** Refresh the closed candle from the exchange so its OHLC stays the kline. */
  private refreshClosedKline(openTime: number): void {
    const gen = this.historyGen;
    const signal = new AbortController().signal;
    void fetchOhlcKlines(
      this.currentSymbol,
      this.currentMarketType,
      this.currentTimeframe,
      openTime + 1,
      2,
      signal,
      this.klineSourceVenue()
    ).then((bars) => {
      if (gen !== this.historyGen) return;
      this.rememberKlines(bars);
      const candles = this.store.getState().candles.map((candle) => {
        if (candle.openTime !== openTime) return candle;
        const next = { ...candle, complete: true };
        this.restoreKlineOhlc(next);
        return next;
      });
      if (this.previousCandleRef?.openTime === openTime) this.restoreKlineOhlc(this.previousCandleRef);
      this.store.setState({ candles });
    }).catch(() => undefined);
  }

  /** Place kline candles on the chart and keep any footprint already built for the live bar. */
  private applyChartKlines(bars: OhlcBar[]): void {
    const liveOpen = getCandleOpenTime(Date.now(), this.currentTimeframe);
    const completed: FootprintCandle[] = [];
    let liveBar: OhlcBar | null = null;
    for (const bar of bars) {
      if (bar.openTime >= liveOpen) liveBar = bar;
      else completed.push(candleFromOhlc(bar, this.currentTimeframe));
    }
    let cvd = 0;
    for (const candle of completed) {
      cvd += candle.delta;
      candle.cumulativeDelta = cvd;
    }
    this.cumulativeDelta = cvd;
    if (liveBar) {
      const current = this.currentCandleRef?.openTime === liveBar.openTime
        ? this.currentCandleRef
        : candleFromOhlc(liveBar, this.currentTimeframe);
      current.open = liveBar.open;
      current.high = liveBar.high;
      current.low = liveBar.low;
      current.close = this.currentCandleRef?.tradeCount ? this.currentCandleRef.close : liveBar.close;
      current.complete = false;
      current.ohlcOnly = current.levels.size === 0;
      current.cumulativeDelta = cvd + current.delta;
      this.currentCandleRef = current;
    }
    if (!this.tickResolved && bars.length) {
      const tick = resolveTickSize(bars[bars.length - 1].close, this.currentMarketType);
      if (tick > 0) {
        this.tickResolved = true;
        this.currentTickSize = tick;
        this.store.getState().setTickSize(tick);
        this.absorption.setTick(tick);
      }
    }
    this.store.setState({
      candles: trimChartCandles(completed),
      currentCandle: this.currentCandleRef ? { ...this.currentCandleRef } : null,
    });
    this.pendingCandle = this.currentCandleRef ? { ...this.currentCandleRef } : null;
  }

  /** Clear the ladder on an OHLC column and keep its candlestick prices. */
  private upgradeOhlcOnly(candle: FootprintCandle): void {
    if (!candle.ohlcOnly) return;
    candle.ohlcOnly = false;
    candle.volume = 0;
    candle.delta = 0;
    candle.tradeCount = 0;
    candle.levels = new Map();
    candle.sortedPrices = [];
    candle.maxVolumeAtLevel = 0;
    candle.venueVolumes = {};
  }

  /**
   * Footprint prints add levels and volume. A candle that already has exchange
   * OHLC keeps that open, high, low and close.
   */
  private applyTradeKeepingOhlc(candle: FootprintCandle, trade: NormalizedTrade): void {
    this.upgradeOhlcOnly(candle);
    const locked = candle.complete && candle.open > 0;
    const open = candle.open;
    const high = candle.high;
    const low = candle.low;
    const close = candle.close;
    applyTradeToCandle(candle, trade, this.currentTickSize, this.currentImbalanceThreshold);
    if (locked) {
      candle.open = open;
      candle.high = high;
      candle.low = low;
      candle.close = close;
      this.restoreKlineOhlc(candle);
      return;
    }
    if (open > 0) {
      candle.open = open;
      if (Number.isFinite(high)) candle.high = Math.max(high, candle.high);
      if (Number.isFinite(low)) candle.low = Math.min(low, candle.low);
    }
  }

  private oldestHistoryEdge(): number {
    let oldest = Infinity;
    for (const venue of this.historyFetchVenues()) {
      const edge = this.historyEdge.get(venue);
      if (edge) oldest = Math.min(oldest, edge.time);
    }
    return oldest;
  }

  /** Drop any live candle that opened before history landed so older prints can rebuild the footprint. */
  private resetFootprintCandles(): void {
    this.currentCandleRef = null;
    this.previousCandleRef = null;
    this.allLevels = [];
    this.cumulativeDelta = 0;
    this.store.setState({ candles: [], currentCandle: null });
  }

  /** Fold historical prints into footprint candles, profile and VWAP only. */
  private applyFootprintHistory(trades: NormalizedTrade[]): void {
    if (!trades.length) return;
    const chart = this.store.getState().candles;
    const seeded = chart.some((candle) => candle.ohlcOnly || candle.open > 0) || !!this.currentCandleRef?.open;
    if (seeded) {
      this.mergeFootprintHistory(trades);
      return;
    }
    if (this.currentCandleRef || chart.length) {
      this.resetFootprintCandles();
      this.session = null;
    }
    // Live prints may already be on the chart. Rebuild ids from this batch so
    // those live prints can be folded back in after the history candles exist.
    this.historyIds.clear();
    this.historyWatermark.clear();
    this.lastLivePrint.clear();
    this.historyEdge.clear();
    const store = this.store.getState();
    if (!this.tickResolved) {
      const tick = historyTickSize(trades, this.currentMarketType, this.currentTickSize);
      this.tickResolved = tick > 0;
      this.currentTickSize = tick;
      if (store.tickSize !== tick) store.setTickSize(tick);
      this.absorption.setTick(tick);
    }
    for (const trade of trades) {
      this.historyIds.add(trade.id);
      const prev = this.historyWatermark.get(trade.venue) ?? 0;
      if (trade.timestamp > prev) this.historyWatermark.set(trade.venue, trade.timestamp);
      this.noteLivePrint(trade);
      this.noteHistoryEdge(trade);
      this.applyTradeToFootprint(trade);
    }
    this.pendingCandle = this.currentCandleRef ? { ...this.currentCandleRef } : null;
    this.profileDirty = true;
    this.scheduleFlush();
  }

  /** Fill footprint ladders onto candlesticks that are already on the chart. */
  private mergeFootprintHistory(trades: NormalizedTrade[]): void {
    this.historyIds.clear();
    this.historyWatermark.clear();
    this.lastLivePrint.clear();
    this.historyEdge.clear();
    const store = this.store.getState();
    if (!this.tickResolved) {
      const tick = historyTickSize(trades, this.currentMarketType, this.currentTickSize);
      this.tickResolved = tick > 0;
      this.currentTickSize = tick;
      if (store.tickSize !== tick) store.setTickSize(tick);
      this.absorption.setTick(tick);
    }

    const candles = store.candles.map((candle) => this.candleReadyForFootprint(candle));
    if (this.currentCandleRef) this.currentCandleRef = this.candleReadyForFootprint(this.currentCandleRef);
    const byOpen = new Map(candles.map((candle) => [candle.openTime, candle]));

    for (const trade of trades) {
      if (!Number.isFinite(trade.price) || trade.price <= 0) continue;
      this.historyIds.add(trade.id);
      const prev = this.historyWatermark.get(trade.venue) ?? 0;
      if (trade.timestamp > prev) this.historyWatermark.set(trade.venue, trade.timestamp);
      this.noteLivePrint(trade);
      this.noteHistoryEdge(trade);
      const openTime = getCandleOpenTime(trade.timestamp, this.currentTimeframe);
      let candle = this.currentCandleRef?.openTime === openTime
        ? this.currentCandleRef
        : byOpen.get(openTime);
      if (!candle) {
        candle = createEmptyCandle(openTime, this.currentTimeframe);
        candle.complete = true;
        candles.push(candle);
        candles.sort((a, b) => a.openTime - b.openTime);
        byOpen.set(openTime, candle);
      }
      this.applyTradeKeepingOhlc(candle, trade);
      if (!this.session) this.session = createSessionStats(trade.timestamp, trade.price);
      else if (trade.timestamp < this.session.startTime) {
        this.session.startTime = trade.timestamp;
        this.session.open = trade.price;
      }
      applyTradeToSession(this.session, trade.price, trade.quantity, trade.side, 0);
    }

    let cvd = 0;
    for (const candle of candles) {
      candle.complete = true;
      this.restoreKlineOhlc(candle);
      cvd += candle.delta;
      candle.cumulativeDelta = cvd;
    }
    this.cumulativeDelta = cvd;
    if (this.currentCandleRef) this.currentCandleRef.cumulativeDelta = cvd + this.currentCandleRef.delta;
    this.previousCandleRef = candles.length ? candles[candles.length - 1] : null;
    this.paintFootprintVwap([...candles, ...(this.currentCandleRef ? [this.currentCandleRef] : [])]);
    this.store.setState({
      candles: trimChartCandles(candles),
      currentCandle: this.currentCandleRef ? { ...this.currentCandleRef } : null,
    });
    this.pendingCandle = this.currentCandleRef ? { ...this.currentCandleRef } : null;
    this.profileDirty = true;
    this.scheduleFlush();
  }

  /** Drop any earlier ladder so history prints rebuild footprint on the same OHLC. */
  private candleReadyForFootprint(candle: FootprintCandle): FootprintCandle {
    if (!(candle.open > 0)) return { ...candle, levels: new Map(candle.levels) };
    return {
      ...candle,
      ohlcOnly: true,
      volume: 0,
      delta: 0,
      tradeCount: 0,
      levels: new Map(),
      sortedPrices: [],
      maxVolumeAtLevel: 0,
      venueVolumes: {},
    };
  }

  private noteLivePrint(trade: NormalizedTrade): void {
    const prev = this.lastLivePrint.get(trade.venue) ?? 0;
    if (trade.timestamp > prev) this.lastLivePrint.set(trade.venue, trade.timestamp);
  }

  private noteHistoryEdge(trade: NormalizedTrade): void {
    const edge = this.historyEdge.get(trade.venue);
    if (!edge || trade.timestamp < edge.time || (trade.timestamp === edge.time && trade.id < edge.id)) {
      this.historyEdge.set(trade.venue, { time: trade.timestamp, id: trade.id });
    }
  }

  private advanceHistoryEdges(trades: NormalizedTrade[]): void {
    if (!trades.length) return;
    for (const trade of trades) this.noteHistoryEdge(trade);
    const oldest = trades[0];
    for (const venue of this.historyFetchVenues()) {
      const edge = this.historyEdge.get(venue);
      if (!edge || oldest.timestamp < edge.time) {
        this.historyEdge.set(venue, { time: oldest.timestamp, id: oldest.id });
      }
    }
  }

  /**
   * Fold prints older than the chart's left edge into footprint candles,
   * the volume profile and session VWAP. Tape, flow bars and surfaces stay live-only.
   */
  private applyOlderFootprintHistory(trades: NormalizedTrade[]): boolean {
    const incoming = [...this.pendingOlderPrints, ...trades];
    this.pendingOlderPrints = [];
    const seen = new Set<string>();
    const fresh = incoming.filter((trade) => {
      if (this.historyIds.has(trade.id) || seen.has(trade.id)) return false;
      seen.add(trade.id);
      return true;
    });
    if (!fresh.length) return false;
    const store = this.store.getState();
    if (!this.tickResolved) {
      const tick = historyTickSize(fresh, this.currentMarketType, this.currentTickSize);
      this.tickResolved = tick > 0;
      this.currentTickSize = tick;
      if (store.tickSize !== tick) store.setTickSize(tick);
      this.absorption.setTick(tick);
    }

    const existing = store.candles;
    const byOpen = new Map(existing.map((candle) => [candle.openTime, candle]));
    const created = new Map<number, FootprintCandle>();
    const keepLast = this.session?.last;
    const keepLag = this.session?.lastTradeLagMs ?? 0;
    const oldestOpen = existing[0]?.openTime ?? this.currentCandleRef?.openTime ?? 0;

    for (const trade of fresh) {
      if (!Number.isFinite(trade.price) || trade.price <= 0) continue;
      this.noteHistoryEdge(trade);
      const openTime = getCandleOpenTime(trade.timestamp, this.currentTimeframe);
      // Older prints wait until that candlestick screen has been loaded.
      if (oldestOpen && openTime < oldestOpen) {
        this.pendingOlderPrints.push(trade);
        continue;
      }
      this.historyIds.add(trade.id);
      let candle = this.currentCandleRef?.openTime === openTime
        ? this.currentCandleRef
        : byOpen.get(openTime) ?? created.get(openTime);
      if (!candle) {
        candle = createEmptyCandle(openTime, this.currentTimeframe);
        created.set(openTime, candle);
      }
      this.applyTradeKeepingOhlc(candle, trade);
      if (!this.session) this.session = createSessionStats(trade.timestamp, trade.price);
      else if (trade.timestamp < this.session.startTime) {
        this.session.startTime = trade.timestamp;
        this.session.open = trade.price;
      }
      applyTradeToSession(this.session, trade.price, trade.quantity, trade.side, 0);
    }
    if (this.session && keepLast !== undefined) {
      this.session.last = keepLast;
      this.session.lastTradeLagMs = keepLag;
    }

    const older = [...created.values()].sort((a, b) => a.openTime - b.openTime);
    for (const candle of older) {
      candle.complete = true;
      this.restoreKlineOhlc(candle);
    }
    for (const candle of existing) this.restoreKlineOhlc(candle);
    if (this.currentCandleRef) this.restoreKlineOhlc(this.currentCandleRef);
    const finalized = [...older, ...existing];
    let cvd = 0;
    for (const candle of finalized) {
      cvd += candle.delta;
      candle.cumulativeDelta = cvd;
    }
    this.cumulativeDelta = cvd;
    if (this.previousCandleRef) {
      const match = finalized.find((candle) => candle.openTime === this.previousCandleRef!.openTime);
      if (match) this.previousCandleRef.cumulativeDelta = match.cumulativeDelta;
    }
    if (this.currentCandleRef) this.currentCandleRef.cumulativeDelta = cvd + this.currentCandleRef.delta;
    this.paintFootprintVwap([...finalized, ...(this.currentCandleRef ? [this.currentCandleRef] : [])]);

    store.prependCandles(older);
    this.pendingCandle = this.currentCandleRef ? { ...this.currentCandleRef } : null;
    this.profileDirty = true;
    this.scheduleFlush();
    return true;
  }

  /** Rebuild the per-candle VWAP path from footprint levels after older prints arrive. */
  private paintFootprintVwap(candles: FootprintCandle[]): void {
    let sumPQ = 0;
    let sumP2Q = 0;
    let volume = 0;
    for (const candle of candles) {
      for (const level of candle.levels.values()) {
        sumPQ += level.price * level.totalVolume;
        sumP2Q += level.price * level.price * level.totalVolume;
        volume += level.totalVolume;
      }
      if (!(volume > 0)) continue;
      candle.vwap = sumPQ / volume;
      const variance = sumP2Q / volume - candle.vwap * candle.vwap;
      candle.vwapStd = Math.sqrt(Math.max(0, variance));
    }
  }

  private finishHistoryLoad(): void {
    this.historyLoading = false;
    const buffered = this.historyLiveBuffer;
    this.historyLiveBuffer = [];
    for (const trade of buffered) {
      if (this.historyIds.has(trade.id)) continue;
      this.historyIds.add(trade.id);
      const prev = this.historyWatermark.get(trade.venue) ?? 0;
      if (trade.timestamp > prev) this.historyWatermark.set(trade.venue, trade.timestamp);
      this.noteLivePrint(trade);
      this.noteHistoryEdge(trade);
      this.applyTradeToFootprint(trade);
    }
    this.pendingCandle = this.currentCandleRef ? { ...this.currentCandleRef } : null;
    this.scheduleFlush();
  }

  /** Build footprint state from a historical print without touching tape, flow or surfaces. */
  private applyTradeToFootprint(trade: NormalizedTrade): void {
    if (!Number.isFinite(trade.price) || trade.price <= 0) return;
    const store = this.store.getState();
    this.lastPrice = trade.price;
    if (!this.tickResolved) {
      this.tickResolved = true;
      this.currentTickSize = resolveTickSize(trade.price, this.currentMarketType);
      if (store.tickSize !== this.currentTickSize) store.setTickSize(this.currentTickSize);
      this.absorption.setTick(this.currentTickSize);
    }

    const candleOpenTime = getCandleOpenTime(trade.timestamp, this.currentTimeframe);
    if (this.currentCandleRef && candleOpenTime < this.currentCandleRef.openTime) {
      const previous = this.previousCandleRef;
      if (previous && previous.openTime === candleOpenTime) {
        this.applyTradeKeepingOhlc(previous, trade);
        const signed = trade.side === "buy" ? trade.quantity : -trade.quantity;
        this.cumulativeDelta += signed;
        previous.cumulativeDelta = this.cumulativeDelta;
        store.amendLastCandle(previous);
        const current = this.currentCandleRef;
        current.cumulativeDelta = this.cumulativeDelta + current.delta;
      }
    } else {
      if (!this.currentCandleRef || this.currentCandleRef.openTime !== candleOpenTime) {
        if (this.currentCandleRef) {
          const finalized = { ...this.currentCandleRef, complete: true };
          this.restoreKlineOhlc(finalized);
          this.cumulativeDelta += finalized.delta;
          finalized.cumulativeDelta = this.cumulativeDelta;
          store.finalizeCandle(finalized);
          this.previousCandleRef = finalized;
          this.refreshClosedKline(finalized.openTime);
          for (const level of finalized.levels.values()) this.allLevels.push(level);
          if (this.allLevels.length > 5000) this.allLevels = this.allLevels.slice(-3000);
        }
        this.currentCandleRef = createEmptyCandle(candleOpenTime, this.currentTimeframe);
      }
      this.applyTradeKeepingOhlc(this.currentCandleRef, trade);
      this.currentCandleRef.cumulativeDelta = this.cumulativeDelta + this.currentCandleRef.delta;
      if (this.allLevels.length > 1) applyZScores(this.currentCandleRef, this.allLevels);
    }

    if (!this.session) this.session = createSessionStats(trade.timestamp, trade.price);
    applyTradeToSession(this.session, trade.price, trade.quantity, trade.side, 0);
    if (this.currentCandleRef) {
      this.currentCandleRef.vwap = this.session.vwap;
      this.currentCandleRef.vwapStd = this.session.vwapStd;
    }
  }

  private get primaryVenue(): Venue | undefined {
    return this.currentSelectedVenues[0];
  }

  private onTrade(trade: NormalizedTrade): void {
    if (!Number.isFinite(trade.price) || trade.price <= 0) return;
    if (this.catchingUp && !this.replaying) {
      this.catchUpLiveBuffer.push(trade);
      return;
    }
    if (this.historyLoading && !this.replaying) {
      // Keep the live candle moving while history loads. The buffer is folded
      // back in after the history batch rebuilds the footprint.
      this.historyLiveBuffer.push(trade);
    }
    if (this.historyIds.has(trade.id)) return;
    const watermark = this.historyWatermark.get(trade.venue);
    if (watermark !== undefined && trade.timestamp <= watermark) return;
    this.historyIds.add(trade.id);
    this.noteLivePrint(trade);
    this.noteHistoryEdge(trade);
    this.recorder?.trade(trade, this.clock());
    const store = this.store.getState();
    this.lastPrice = trade.price;

    // Footprint rows are sized from the instrument's price on the first print.
    if (!this.tickResolved) {
      this.tickResolved = true;
      this.currentTickSize = resolveTickSize(trade.price, this.currentMarketType);
      if (store.tickSize !== this.currentTickSize) store.setTickSize(this.currentTickSize);
      this.absorption.setTick(this.currentTickSize);
    }

    const absorbed = this.absorption.onTrade(trade);
    if (absorbed.length) this.pendingMicro.push(...absorbed);
    this.icebergs.onTrade(trade, this.books.get(trade.venue));
    this.venueTracker.onTrade(trade);
    this.venueDirty = true;

    const candleOpenTime = getCandleOpenTime(trade.timestamp, this.currentTimeframe);

    // Candles only ever move forward. With several venues aggregated, a slower
    // one (HTX runs ~2-3 s behind) still sends prints stamped before the
    // current candle opened. Reopening the old candle for them used to split
    // the chart into alternating duplicate columns at every boundary.
    if (this.currentCandleRef && candleOpenTime < this.currentCandleRef.openTime) {
      this.onLatePrint(trade, candleOpenTime);
      return;
    }

    if (!this.currentCandleRef || this.currentCandleRef.openTime !== candleOpenTime) {
      if (this.currentCandleRef) {
        const finalized = { ...this.currentCandleRef, complete: true };
        this.restoreKlineOhlc(finalized);
        this.cumulativeDelta += finalized.delta;
        finalized.cumulativeDelta = this.cumulativeDelta;
        store.finalizeCandle(finalized);
        this.previousCandleRef = finalized;
        this.refreshClosedKline(finalized.openTime);

        for (const level of finalized.levels.values()) this.allLevels.push(level);
        if (this.allLevels.length > 5000) this.allLevels = this.allLevels.slice(-3000);
      }
      this.currentCandleRef = createEmptyCandle(candleOpenTime, this.currentTimeframe);
    }

    this.applyTradeKeepingOhlc(this.currentCandleRef, trade);
    this.currentCandleRef.cumulativeDelta = this.cumulativeDelta + this.currentCandleRef.delta;

    if (this.allLevels.length > 1) applyZScores(this.currentCandleRef, this.allLevels);

    // Session statistics & VWAP
    if (!this.session) this.session = createSessionStats(trade.timestamp, trade.price);
    applyTradeToSession(
      this.session,
      trade.price,
      trade.quantity,
      trade.side,
      Math.max(0, trade.localTimestamp - trade.timestamp)
    );
    this.currentCandleRef.vwap = this.session.vwap;
    this.currentCandleRef.vwapStd = this.session.vwapStd;

    // Big prints relative to the session's average print size so far.
    if (this.session.trades >= BIG_TRADE_WARMUP_TRADES) {
      const average = this.session.volume / this.session.trades;
      const ratio = average > 0 ? trade.quantity / average : 0;
      if (ratio >= BIG_TRADE_MIN_RATIO) this.pendingBigTrades.push({ ...trade, ratio });
    }
    this.tapeLog.push(trade);
    this.surfaces.onTrade(trade.price, trade.quantity, trade.side);

    this.updateFlowBar(trade);

    this.pendingCandle = { ...this.currentCandleRef };
    this.profileDirty = true;

    const candle = this.currentCandleRef;
    this.pendingTicker = {
      venue: trade.venue,
      symbol: trade.symbol,
      price: trade.price,
      open: candle.open,
      high: candle.high,
      low: candle.low,
      change: trade.price - candle.open,
      changePct: candle.open ? ((trade.price - candle.open) / candle.open) * 100 : 0,
      volume: candle.volume,
      timestamp: trade.timestamp,
    };

    this.pendingTrades.push(trade);
    this.scheduleFlush();
  }

  /**
   * A print stamped before the current candle opened. If it belongs to the
   * candle that just closed, amend that candle so its footprint, delta and
   * CVD stay right; anything older is too stale to place and stays off the
   * footprint. Either way it still counts for the session, tape and flow bars.
   */
  private onLatePrint(trade: NormalizedTrade, candleOpenTime: number): void {
    const store = this.store.getState();
    const previous = this.previousCandleRef;
    if (previous && previous.openTime === candleOpenTime) {
      this.applyTradeKeepingOhlc(previous, trade);
      const signed = trade.side === "buy" ? trade.quantity : -trade.quantity;
      this.cumulativeDelta += signed;
      previous.cumulativeDelta = this.cumulativeDelta;
      store.amendLastCandle(previous);
      const current = this.currentCandleRef!;
      current.cumulativeDelta = this.cumulativeDelta + current.delta;
      this.pendingCandle = { ...current };
      this.profileDirty = true;
    }

    if (!this.session) this.session = createSessionStats(trade.timestamp, trade.price);
    applyTradeToSession(this.session, trade.price, trade.quantity, trade.side, Math.max(0, trade.localTimestamp - trade.timestamp));
    if (this.session.trades >= BIG_TRADE_WARMUP_TRADES) {
      const average = this.session.volume / this.session.trades;
      const ratio = average > 0 ? trade.quantity / average : 0;
      if (ratio >= BIG_TRADE_MIN_RATIO) this.pendingBigTrades.push({ ...trade, ratio });
    }
    this.tapeLog.push(trade);
    this.surfaces.onTrade(trade.price, trade.quantity, trade.side);
    this.updateFlowBar(trade);
    this.pendingTrades.push(trade);
    this.scheduleFlush();
  }

  /** Accumulate the trade into fixed 1-second flow bars, filling empty seconds. */
  private updateFlowBar(trade: NormalizedTrade): void {
    const bucket = Math.floor(trade.timestamp / FLOW_BAR_MS) * FLOW_BAR_MS;
    if (this.liveBar && bucket < this.liveBar.time) {
      // Late print from a slower venue — fold it into the current bar.
    } else if (!this.liveBar || bucket > this.liveBar.time) {
      if (this.liveBar) {
        const previous = this.liveBar;
        this.pendingFlowBars.push(previous);
        const missing = Math.min(MAX_GAP_FILL_BARS, (bucket - previous.time) / FLOW_BAR_MS - 1);
        for (let i = 1; i <= missing; i++) {
          this.pendingFlowBars.push(
            createFlowBar(previous.time + i * FLOW_BAR_MS, previous.close, previous.cvd)
          );
        }
      }
      this.liveBar = createFlowBar(bucket, trade.price, this.sessionCvd);
    }

    const bar = this.liveBar!;
    const signed = trade.side === "buy" ? trade.quantity : -trade.quantity;
    this.sessionCvd += signed;
    bar.high = Math.max(bar.high, trade.price);
    bar.low = Math.min(bar.low, trade.price);
    bar.close = trade.price;
    bar.volume += trade.quantity;
    if (trade.side === "buy") bar.buyVolume += trade.quantity;
    else bar.sellVolume += trade.quantity;
    bar.trades += 1;
    bar.cvd = this.sessionCvd;
  }

  private onOrderBook(book: NormalizedOrderBook): void {
    if (this.paused && !this.replaying) return;
    this.recorder?.book(book, this.clock());

    this.books.set(book.venue, book);
    this.icebergs.onBook(book);
    const aggregate = aggregateBooks(this.books);
    if (!aggregate) return;
    const { bidVolume, askVolume } = computeBandObi(this.books, aggregate);

    this.pendingOBI = {
      timestamp: book.timestamp,
      value: computeOBI(bidVolume, askVolume),
      bidVolume,
      askVolume,
    };
    // The single-venue book always tracks the primary venue so it doesn't
    // jump between exchanges when several are subscribed.
    if (book.venue === this.primaryVenue || !this.primaryVenue) {
      this.pendingOrderBook = book;
    }
    this.pendingAggregatedBook = aggregate;
    if (aggregate.midPrice > 0) this.lastMid = aggregate.midPrice;
    this.scheduleFlush();
  }

  private onLiquidation(liquidation: NormalizedLiquidation): void {
    if (!this.replaying && (this.paused || !this.adapters.has(liquidation.venue))) return;
    // Some feeds (OKX) replay the last known liquidation long after the fact,
    // and snapshot-style feeds can repeat a record; keep only fresh, unseen ones.
    if (liquidation.timestamp < this.clock() - MAX_LIQUIDATION_AGE_MS) return;
    if (this.seenLiquidations.has(liquidation.id)) return;
    this.seenLiquidations.add(liquidation.id);
    if (this.seenLiquidations.size > 10_000) {
      this.seenLiquidations = new Set([...this.seenLiquidations].slice(-5_000));
    }
    this.recorder?.liquidation(liquidation, this.clock());
    this.pendingLiquidations.push(liquidation);
    this.scheduleFlush();
  }

  private onDerivatives(update: DerivativesSnapshot): void {
    if (!this.replaying && (this.paused || !this.adapters.has(update.venue))) return;
    const merged = mergeDerivatives(this.derivatives.get(update.venue), update);
    this.derivatives.set(update.venue, merged);
    this.recorder?.derivatives(merged, this.clock());
    this.derivativesDirty = true;
    this.scheduleFlush();
  }

  private computeDerivatives(): DerivativesAggregate | null {
    return aggregateDerivatives(
      [...this.derivatives.values()],
      this.primaryVenue,
      this.lastPrice || undefined,
      this.oiVenues ?? undefined
    );
  }

  /** Sample summed open interest once a second, against the last traded price. Returns it, or null. */
  private sampleOpenInterest(now: number): number | null {
    if ((this.paused && !this.replaying) || !this.lastPrice) return null;
    const reporting = [...this.derivatives.values()].filter((s) => s.openInterest !== undefined).map((s) => s.venue);
    if (!this.oiVenues) {
      const allReported = this.currentSelectedVenues.every((v) => reporting.includes(v));
      if (!reporting.length || (!allReported && now - this.subscribedAt < OI_LOCK_GRACE_MS)) return null;
      this.oiVenues = new Set(reporting);
      this.derivativesDirty = true;
    }
    const aggregate = this.computeDerivatives();
    if (aggregate?.openInterest == null) return null;
    this.pendingOIPoints.push({
      time: Math.floor(now / OI_SAMPLE_MS) * OI_SAMPLE_MS,
      openInterest: aggregate.openInterest,
      price: this.lastPrice,
    });
    this.scheduleFlush();
    return aggregate.openInterest;
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
    this.scheduleFlush();
  }

  /**
   * After the tab was hidden, sockets can miss prints. Reload trades since the
   * last seen print and fold them into the footprint, including candles that
   * opened while the page was in the background.
   */
  async catchUpLiveGap(): Promise<void> {
    if (this.replaying || this.catchingUp || this.historyLoading || this.currentMarketType === "forex") return;
    if (!this.currentSelectedVenues.length || !this.currentSymbol) return;
    const watermarks = new Map(this.lastLivePrint.size ? this.lastLivePrint : this.historyWatermark);
    if (![...watermarks.values()].some((time) => time > 0)) return;

    this.catchingUp = true;
    this.catchUpLiveBuffer = [];
    const gen = this.historyGen;
    const from = Math.min(...watermarks.values());
    const to = Date.now();
    const venues = [...this.currentSelectedVenues];
    const symbol = this.currentSymbol;
    const marketType = this.currentMarketType;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 12_000);
    try {
      const parts = await Promise.all(venues.map(async (venue) => {
        try {
          return await fetchVenuePrints(venue, symbol, marketType, from, to, abort.signal, {
            pages: historyPagesForVenue(venue, 48_000),
          });
        } catch {
          return [];
        }
      }));
      if (gen !== this.historyGen) return;
      const missed = mergePrints(parts).filter((trade) => {
        if (this.historyIds.has(trade.id)) return false;
        const watermark = watermarks.get(trade.venue) ?? 0;
        return trade.timestamp > watermark;
      });
      for (const trade of missed) this.applyCatchUpPrint(trade);
      this.recomputeFootprintCvd();
    } finally {
      clearTimeout(timeout);
      const buffered = this.catchUpLiveBuffer;
      this.catchUpLiveBuffer = [];
      this.catchingUp = false;
      if (gen === this.historyGen) {
        for (const trade of buffered) this.onTrade(trade);
        this.pendingCandle = this.currentCandleRef ? { ...this.currentCandleRef } : this.pendingCandle;
        this.profileDirty = true;
        this.flushNow();
      }
    }
  }

  /** Place a missed print into the candle it belongs to, creating the column if needed. */
  private applyCatchUpPrint(trade: NormalizedTrade): void {
    if (!Number.isFinite(trade.price) || trade.price <= 0) return;
    if (this.historyIds.has(trade.id)) return;
    this.historyIds.add(trade.id);
    const prev = this.historyWatermark.get(trade.venue) ?? 0;
    if (trade.timestamp > prev) this.historyWatermark.set(trade.venue, trade.timestamp);
    this.noteLivePrint(trade);
    this.noteHistoryEdge(trade);

    const store = this.store.getState();
    this.lastPrice = trade.price;
    if (!this.tickResolved) {
      this.tickResolved = true;
      this.currentTickSize = resolveTickSize(trade.price, this.currentMarketType);
      if (store.tickSize !== this.currentTickSize) store.setTickSize(this.currentTickSize);
      this.absorption.setTick(this.currentTickSize);
    }

    const openTime = getCandleOpenTime(trade.timestamp, this.currentTimeframe);
    if (!this.currentCandleRef || openTime > this.currentCandleRef.openTime) {
      if (this.currentCandleRef) {
        const finalized = { ...this.currentCandleRef, complete: true };
        this.restoreKlineOhlc(finalized);
        store.finalizeCandle(finalized);
        this.previousCandleRef = finalized;
        this.refreshClosedKline(finalized.openTime);
      }
      this.currentCandleRef = createEmptyCandle(openTime, this.currentTimeframe);
    }

    if (this.currentCandleRef.openTime === openTime) {
      this.applyTradeKeepingOhlc(this.currentCandleRef, trade);
    } else {
      const candles = [...this.store.getState().candles];
      let index = candles.findIndex((candle) => candle.openTime === openTime);
      if (index < 0) {
        const created = createEmptyCandle(openTime, this.currentTimeframe);
        created.complete = true;
        const insertAt = candles.findIndex((candle) => candle.openTime > openTime);
        if (insertAt < 0) candles.push(created);
        else candles.splice(insertAt, 0, created);
        index = insertAt < 0 ? candles.length - 1 : insertAt;
      }
      const candle = candles[index];
      this.applyTradeKeepingOhlc(candle, trade);
      this.store.setState({ candles: trimChartCandles(candles) });
      const last = candles[candles.length - 1];
      if (last) this.previousCandleRef = last;
    }

    if (!this.session) this.session = createSessionStats(trade.timestamp, trade.price);
    applyTradeToSession(this.session, trade.price, trade.quantity, trade.side, Math.max(0, trade.localTimestamp - trade.timestamp));
    this.tapeLog.push(trade);
    this.surfaces.onTrade(trade.price, trade.quantity, trade.side);
    this.updateFlowBar(trade);
    this.pendingTrades.push(trade);
  }

  private recomputeFootprintCvd(): void {
    const store = this.store.getState();
    const candles = store.candles.map((candle) => ({ ...candle }));
    let cvd = 0;
    for (const candle of candles) {
      cvd += candle.delta;
      candle.cumulativeDelta = cvd;
    }
    this.cumulativeDelta = cvd;
    if (this.previousCandleRef) {
      const match = candles.find((candle) => candle.openTime === this.previousCandleRef!.openTime);
      if (match) this.previousCandleRef = match;
    }
    if (this.currentCandleRef) this.currentCandleRef.cumulativeDelta = cvd + this.currentCandleRef.delta;
    this.paintFootprintVwap([...candles, ...(this.currentCandleRef ? [this.currentCandleRef] : [])]);
    this.store.setState({ candles, currentCandle: this.currentCandleRef ? { ...this.currentCandleRef } : store.currentCandle });
  }

  private scheduleFlush(): void {
    if (this.flushTimer || (this.paused && !this.replaying)) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.flush();
    }, FLUSH_INTERVAL_MS);
  }

  private flush(): void {
    const store = this.store.getState();
    const volumeProfile =
      this.profileDirty && this.currentCandleRef
        ? computeVolumeProfile([...store.candles, this.currentCandleRef], store.valueAreaPct)
        : null;
    const batch: MarketDataBatch = {
      trades: this.pendingTrades,
      orderBook: this.pendingOrderBook,
      aggregatedBook: this.pendingAggregatedBook,
      candle: this.pendingCandle,
      volumeProfile,
      ticker: this.pendingTicker,
      obi: this.pendingOBI,
      flowBars: this.pendingFlowBars,
      liveBar: this.liveBar ? { ...this.liveBar } : null,
      session: this.session ? { ...this.session } : null,
      connections: [...this.pendingConnections.values()],
      liquidations: this.pendingLiquidations,
      derivatives: this.derivativesDirty ? this.computeDerivatives() : null,
      oiPoints: this.pendingOIPoints,
        bigTrades: this.pendingBigTrades,
        clock: this.clock(),
      depthVersion: this.depthDirty ? this.depthHistory.version : 0,
      microEvents: this.pendingMicro,
      // Per-venue buckets are only worth copying when several venues are compared.
      venueBuckets: this.venueDirty && this.currentSelectedVenues.length > 1 && this.lastVenueCopy + 1000 <= this.clock()
        ? ((this.lastVenueCopy = this.clock()), this.venueTracker.snapshot())
        : null,
    };
    store.applyMarketDataBatch(batch);
    this.pendingTrades = [];
    this.pendingOrderBook = null;
    this.pendingAggregatedBook = null;
    this.pendingCandle = null;
    this.profileDirty = false;
    this.pendingTicker = null;
    this.pendingOBI = null;
    this.pendingFlowBars = [];
    this.pendingConnections.clear();
    this.pendingLiquidations = [];
    this.pendingOIPoints = [];
    this.pendingBigTrades = [];
    this.derivativesDirty = false;
    this.depthDirty = false;
    this.pendingMicro = [];
    if (batch.venueBuckets) this.venueDirty = false;
  }
}
