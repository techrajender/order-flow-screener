// ============================================================
// MICROSTRUCTURE DETECTORS
// Absorption: heavy aggressive volume at one price that fails to move
// price through it. Iceberg: a displayed level that keeps refilling after
// more than its displayed size has traded against it.
// Both are heuristics and are labelled as such in the UI.
// ============================================================

import type { NormalizedOrderBook, NormalizedTrade, Venue } from "@/lib/types/market";

export type MicroKind = "absorption" | "iceberg";

export interface MicroEvent {
  id: string;
  kind: MicroKind;
  /** The resting side that held: "bid" = buyers absorbed selling (support). */
  side: "bid" | "ask";
  price: number;
  time: number; // when the pattern was confirmed
  start: number; // when it began
  volume: number; // aggressive volume traded into the level (base units)
  notional: number;
  venue?: Venue; // icebergs are per venue
  /** Absorption: level volume ÷ average window volume. Iceberg: traded ÷ displayed size. */
  ratio: number;
}

let nextId = 0;
const id = (kind: MicroKind) => `${kind}-${++nextId}`;

// ─── Absorption ─────────────────────────────────────────────────
export interface AbsorptionOptions {
  windowMs: number;
  /** Level volume must reach this multiple of the average window's total volume. */
  minRatio: number;
  /** ...and this share of the window's volume on that aggressor side. */
  minShare: number;
  /** Price may trade at most this many ticks through the level. */
  slackTicks: number;
  /** Average window volume needs this many prior windows. */
  warmupWindows: number;
}

export const DEFAULT_ABSORPTION: AbsorptionOptions = {
  windowMs: 10_000,
  minRatio: 1,
  minShare: 0.5,
  slackTicks: 1,
  warmupWindows: 6,
};

export const ABSORPTION_WINDOW_PRESETS = [5, 10, 15, 30] as const; // seconds
export const ABSORPTION_RATIO_PRESETS = [0.5, 1, 2, 3] as const;
export const ABSORPTION_SHARE_PRESETS = [0.3, 0.5, 0.7, 0.8] as const;
export const ABSORPTION_SLACK_OPTIONS = [0, 1, 2, 3, 5] as const;
export const ABSORPTION_WARMUP_PRESETS = [3, 6, 10, 15] as const;

export const ABSORPTION_LIMITS = {
  windowMs: { min: 1_000, max: 60_000, step: 1_000 },
  minRatio: { min: 0.2, max: 20, step: 0.1 },
  minShare: { min: 0.1, max: 1, step: 0.05 },
  slackTicks: { min: 0, max: 10, step: 1 },
  warmupWindows: { min: 1, max: 30, step: 1 },
} as const;

export const ABSORPTION_KEYS = [
  "windowMs",
  "minRatio",
  "minShare",
  "slackTicks",
  "warmupWindows",
] as const satisfies readonly (keyof AbsorptionOptions)[];

export function clampAbsorptionField<K extends keyof AbsorptionOptions>(
  key: K,
  value: unknown
): AbsorptionOptions[K] {
  const { min, max, step } = ABSORPTION_LIMITS[key];
  const fallback = DEFAULT_ABSORPTION[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback as AbsorptionOptions[K];
  }
  if (key === "slackTicks" || key === "warmupWindows") {
    return Math.min(max, Math.max(min, Math.round(value))) as AbsorptionOptions[K];
  }
  const snapped = Math.round(value / step) * step;
  const rounded = key === "windowMs" ? snapped : Number(snapped.toFixed(2));
  return Math.min(max, Math.max(min, rounded)) as AbsorptionOptions[K];
}

export function sanitizeAbsorption(saved: unknown): AbsorptionOptions {
  const raw = (saved ?? {}) as Partial<Record<keyof AbsorptionOptions, unknown>>;
  return {
    windowMs: clampAbsorptionField("windowMs", raw.windowMs),
    minRatio: clampAbsorptionField("minRatio", raw.minRatio),
    minShare: clampAbsorptionField("minShare", raw.minShare),
    slackTicks: clampAbsorptionField("slackTicks", raw.slackTicks),
    warmupWindows: clampAbsorptionField("warmupWindows", raw.warmupWindows),
  };
}

export function sameAbsorptionOptions(a: AbsorptionOptions, b: AbsorptionOptions): boolean {
  return ABSORPTION_KEYS.every((key) => a[key] === b[key]);
}

interface Window {
  start: number;
  buy: Map<number, number>; // tick index -> aggressive buy volume
  sell: Map<number, number>;
  buyTotal: number;
  sellTotal: number;
  high: number; // tick index
  low: number;
  close: number;
  closePrice: number;
}

export class AbsorptionDetector {
  private window: Window | null = null;
  private totals: number[] = [];
  private options: AbsorptionOptions;

  constructor(private tick: number, options: AbsorptionOptions = DEFAULT_ABSORPTION) {
    this.options = sanitizeAbsorption(options);
  }

  getOptions(): AbsorptionOptions {
    return this.options;
  }

  setOptions(options: AbsorptionOptions): void {
    const next = sanitizeAbsorption(options);
    if (sameAbsorptionOptions(next, this.options)) return;
    const windowChanged = next.windowMs !== this.options.windowMs;
    this.options = next;
    // Prior window totals are incomparable once window duration changes.
    if (windowChanged) {
      this.window = null;
      this.totals = [];
    }
  }

  setTick(tick: number): void {
    if (tick === this.tick) return;
    this.tick = tick;
    this.window = null;
    this.totals = [];
  }

  /** Feed one trade; returns any absorption confirmed by a window that just closed. */
  onTrade(trade: NormalizedTrade): MicroEvent[] {
    if (!(this.tick > 0)) return [];
    const start = Math.floor(trade.timestamp / this.options.windowMs) * this.options.windowMs;
    let events: MicroEvent[] = [];
    if (this.window && start > this.window.start) {
      events = this.close(this.window);
      this.window = null;
    }
    // A late print from a slower venue folds into the open window.
    if (!this.window) this.window = { start, buy: new Map(), sell: new Map(), buyTotal: 0, sellTotal: 0, high: -Infinity, low: Infinity, close: 0, closePrice: 0 };
    const w = this.window;
    const index = Math.round(trade.price / this.tick);
    const side = trade.side === "buy" ? w.buy : w.sell;
    side.set(index, (side.get(index) ?? 0) + trade.quantity);
    if (trade.side === "buy") w.buyTotal += trade.quantity;
    else w.sellTotal += trade.quantity;
    w.high = Math.max(w.high, index);
    w.low = Math.min(w.low, index);
    w.close = index;
    w.closePrice = trade.price;
    return events;
  }

  private close(w: Window): MicroEvent[] {
    const total = w.buyTotal + w.sellTotal;
    const prior = this.totals;
    const ready = prior.length >= this.options.warmupWindows;
    const average = ready ? prior.reduce((a, b) => a + b, 0) / prior.length : 0;
    prior.push(total);
    if (prior.length > 30) prior.shift();
    if (!ready || average <= 0) return [];

    const out: MicroEvent[] = [];
    const { minRatio, minShare, slackTicks } = this.options;
    const end = w.start + this.options.windowMs;
    // Sellers hitting one bid price while price holds at or above it.
    for (const [index, volume] of w.sell) {
      if (volume < average * minRatio || volume < w.sellTotal * minShare) continue;
      if (w.low < index - slackTicks || w.close < index) continue;
      const price = index * this.tick;
      out.push({ id: id("absorption"), kind: "absorption", side: "bid", price, time: end, start: w.start, volume, notional: volume * price, ratio: volume / average });
    }
    // Buyers lifting one offer while price holds at or below it.
    for (const [index, volume] of w.buy) {
      if (volume < average * minRatio || volume < w.buyTotal * minShare) continue;
      if (w.high > index + slackTicks || w.close > index) continue;
      const price = index * this.tick;
      out.push({ id: id("absorption"), kind: "absorption", side: "ask", price, time: end, start: w.start, volume, notional: volume * price, ratio: volume / average });
    }
    return out;
  }
}

// ─── Iceberg ────────────────────────────────────────────────────
export interface IcebergOptions {
  /** Traded volume must exceed the displayed size by this multiple. */
  minTradedRatio: number;
  /** The level must still show at least this share of its first displayed size. */
  minRefillShare: number;
  /** Confirm after this long without a new print at the level. */
  idleMs: number;
  /** Drop a candidate older than this. */
  maxAgeMs: number;
}

export const DEFAULT_ICEBERG: IcebergOptions = {
  minTradedRatio: 1.5,
  minRefillShare: 0.5,
  idleMs: 3_000,
  maxAgeMs: 30_000,
};

interface Candidate {
  venue: Venue;
  side: "bid" | "ask";
  price: number;
  displayed: number; // size shown when first hit
  shown: number; // latest displayed size
  traded: number;
  refills: number;
  first: number;
  last: number;
}

function sizeAt(levels: NormalizedOrderBook["bids"], price: number): number {
  for (const level of levels) if (level.price === price) return level.size;
  return 0;
}

export class IcebergDetector {
  private candidates = new Map<string, Candidate>();

  constructor(private readonly options: IcebergOptions = DEFAULT_ICEBERG) {}

  reset(): void {
    this.candidates.clear();
  }

  /** A print against a venue's book. `book` is that venue's latest book. */
  onTrade(trade: NormalizedTrade, book: NormalizedOrderBook | undefined): void {
    if (!book) return;
    // An aggressive sell hits the bid; an aggressive buy lifts the offer.
    const side = trade.side === "sell" ? "bid" : "ask";
    const key = `${trade.venue}:${side}:${trade.price}`;
    let c = this.candidates.get(key);
    if (!c) {
      const displayed = sizeAt(side === "bid" ? book.bids : book.asks, trade.price);
      if (!(displayed > 0)) return; // not a visible level on this venue's book
      c = { venue: trade.venue, side, price: trade.price, displayed, shown: displayed, traded: 0, refills: 0, first: trade.timestamp, last: trade.timestamp };
      this.candidates.set(key, c);
    }
    c.traded += trade.quantity;
    c.last = trade.timestamp;
  }

  /** Track how the hit levels' displayed size evolves. */
  onBook(book: NormalizedOrderBook): void {
    for (const c of this.candidates.values()) {
      if (c.venue !== book.venue) continue;
      const size = sizeAt(c.side === "bid" ? book.bids : book.asks, c.price);
      if (size > c.shown) c.refills++;
      c.shown = size;
    }
  }

  /** Confirm or drop candidates. `minVolume` filters out small prints (e.g. 10× the average print). */
  evaluate(now: number, minVolume: number): MicroEvent[] {
    const out: MicroEvent[] = [];
    const { minTradedRatio, minRefillShare, idleMs, maxAgeMs } = this.options;
    for (const [key, c] of this.candidates) {
      const idle = now - c.last >= idleMs;
      if (!idle && now - c.first < maxAgeMs) continue;
      this.candidates.delete(key);
      if (c.traded < minVolume) continue;
      if (c.traded < c.displayed * minTradedRatio) continue;
      if (c.shown < c.displayed * minRefillShare || c.refills === 0) continue;
      out.push({
        id: id("iceberg"),
        kind: "iceberg",
        side: c.side,
        price: c.price,
        time: c.last,
        start: c.first,
        volume: c.traded,
        notional: c.traded * c.price,
        venue: c.venue,
        ratio: c.traded / c.displayed,
      });
    }
    return out;
  }
}
