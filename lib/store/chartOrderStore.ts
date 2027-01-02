import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import {
  closeChartOrder,
  computeOrderMargin,
  createDefaultDraft,
  effectiveEntryPrice,
  exitMarkPrice,
  flipDraftTargets,
  getOrderTypeLabel,
  isOpenPositionStatus,
  isPendingStatus,
  normalizeLiveStatus,
  orderExitHit,
  orderLevelsError,
  orderQuantityError,
  orderTicketError,
  orderTriggerError,
  pendingOrderTriggered,
  priceAlertTriggered,
  protectiveClosePrice,
  roundOrderPrice,
  type CancelledChartOrder,
  type ChartOrder,
  type ClosedChartOrder,
  type CloseReason,
  type OrderDraft,
  type OrderHandleKind,
  type OrderLedgerSnapshot,
  type OrderSide,
  type PillDisplayMode,
  type PriceAlert,
  type PriceAlertDirection,
} from "@/lib/engine/chartOrders";

interface ChartOrderStore {
  panelOpen: boolean;
  defaultLeverage: number;
  pillDisplay: PillDisplayMode;
  showZoneFill: boolean;
  zoneBox: { leftRatio: number; rightRatio: number } | null;
  orders: ChartOrder[];
  history: ClosedChartOrder[];
  cancelled: CancelledChartOrder[];
  priceAlerts: PriceAlert[];
  ledgerReady: boolean;
  drafts: Record<string, OrderDraft>;
  hiddenDrafts: Record<string, boolean>;
  selectedOrderId: string | null; // "draft", a placed order id, or null when every level is shown at full strength
  setPanelOpen: (open: boolean) => void;
  togglePanel: () => void;
  setPillDisplay: (mode: PillDisplayMode) => void;
  setShowZoneFill: (show: boolean) => void;
  setZoneBox: (box: { leftRatio: number; rightRatio: number } | null) => void;
  ensureDraft: (symbol: string, refPrice: number, tickSize: number, contractSize?: number) => OrderDraft;
  updateDraft: (symbol: string, patch: Partial<OrderDraft>, refPrice: number, tickSize: number, contractSize?: number) => void;
  setDraftSide: (symbol: string, side: OrderSide, refPrice: number, tickSize: number, contractSize?: number) => void;
  resetDraft: (symbol: string, refPrice: number, tickSize: number, contractSize?: number) => void;
  placeDraft: (symbol: string, bid: number, ask: number, lastPrice: number, tickSize: number, contractSize?: number) => ChartOrder | null;
  placeStrategyOrder: (
    ticket: {
      symbol: string;
      side: OrderSide;
      qty: number;
      tpPrice: number | null;
      slPrice: number | null;
      strategyId?: string | null;
      strategyLabel?: string | null;
    },
    bid: number,
    ask: number,
    lastPrice: number,
    tickSize: number,
    contractSize?: number
  ) => ChartOrder | null;
  updateOrderHandle: (
    symbol: string,
    orderId: string,
    isDraft: boolean,
    kind: OrderHandleKind,
    price: number,
    refPrice: number,
    tickSize: number
  ) => void;
  clearOrderLeg: (symbol: string, orderId: string, isDraft: boolean, kind: OrderHandleKind) => void;
  updatePlacedOrder: (
    orderId: string,
    patch: { qty?: number; entryPrice?: number; tpPrice?: number | null; slPrice?: number | null },
    refPrice: number,
    tickSize: number,
    contractSize?: number
  ) => void;
  setOrderExchangeIds: (orderId: string, accountId: string | null, remoteOrderId: string | null) => void;
  setOrderLiveStatus: (orderId: string, status: "filled" | "open", entryPrice?: number | null) => void;
  removeOrder: (orderId: string) => void;
  closeOrder: (orderId: string, closePrice: number, reason: CloseReason, contractSize?: number) => void;
  closeAllPositions: (symbol: string, bid: number, ask: number, lastPrice: number, contractSize?: number) => void;
  clearSymbolOrders: (symbol: string) => void;
  clearHistory: () => void;
  addPriceAlert: (symbol: string, price: number, note?: string, direction?: PriceAlertDirection) => void;
  setPriceAlertEnabled: (id: string, enabled: boolean) => void;
  removePriceAlert: (id: string) => void;
  syncPriceAlerts: (symbol: string, lastPrice: number, previousPrice: number) => void;
  selectOrder: (orderId: string | null) => void;
  syncMarketOrders: (
    symbol: string,
    bid: number,
    ask: number,
    lastPrice: number,
    contractSize?: number,
    candle?: { high: number; low: number; openTime: number } | null
  ) => void;
  hydrateLedger: (snapshot: Partial<OrderLedgerSnapshot>) => void;
  markLedgerReady: (ready: boolean) => void;
}

const MAX_HISTORY = 200;
const MAX_PRICE_ALERTS = 40;

const makeOrderId = () => `ord-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export const useChartOrderStore = create<ChartOrderStore>()(
  persist(
    (set, get) => ({
      panelOpen: false,
      defaultLeverage: 100,
      pillDisplay: "usd",
      showZoneFill: true,
      zoneBox: null,
      orders: [],
      history: [],
      cancelled: [],
      priceAlerts: [],
      ledgerReady: false,
      drafts: {},
      hiddenDrafts: {},
      selectedOrderId: "draft",

      setPanelOpen: (open) =>
        set({
          panelOpen: open,
          drafts: {},
          hiddenDrafts: {},
          selectedOrderId: "draft",
        }),
      togglePanel: () =>
        set((s) => ({
          panelOpen: !s.panelOpen,
          drafts: {},
          hiddenDrafts: {},
          selectedOrderId: "draft",
        })),

      setPillDisplay: (mode) => set({ pillDisplay: mode }),
      setShowZoneFill: (show) => set({ showZoneFill: show }),
      setZoneBox: (box) => set({ zoneBox: box }),

      ensureDraft: (symbol, refPrice, tickSize, contractSize = 1) => {
        const existing = get().drafts[symbol];
        if (existing && existing.entryPrice > 0) return existing;
        const created = createDefaultDraft(refPrice, tickSize, "buy", get().defaultLeverage, contractSize);
        set((s) => ({ drafts: { ...s.drafts, [symbol]: created } }));
        return created;
      },

      updateDraft: (symbol, patch, refPrice, tickSize, contractSize = 1) =>
        set((s) => {
          const base = s.drafts[symbol] ?? createDefaultDraft(refPrice, tickSize, "buy", s.defaultLeverage, contractSize);
          const next: OrderDraft = { ...base, ...patch };
          const defaultLeverage = patch.leverage !== undefined ? patch.leverage : s.defaultLeverage;
          return {
            defaultLeverage,
            drafts: { ...s.drafts, [symbol]: next },
            hiddenDrafts: { ...s.hiddenDrafts, [symbol]: false },
            selectedOrderId: "draft",
          };
        }),

      setDraftSide: (symbol, side, refPrice, tickSize, contractSize = 1) =>
        set((s) => {
          const base = s.drafts[symbol] ?? createDefaultDraft(refPrice, tickSize, side, s.defaultLeverage, contractSize);
          const next = flipDraftTargets(base, refPrice, tickSize, side);
          return {
            drafts: { ...s.drafts, [symbol]: next },
            hiddenDrafts: { ...s.hiddenDrafts, [symbol]: false },
            selectedOrderId: "draft",
          };
        }),

      resetDraft: (symbol, refPrice, tickSize, contractSize = 1) =>
        set((s) => ({
          drafts: {
            ...s.drafts,
            [symbol]: createDefaultDraft(refPrice, tickSize, s.drafts[symbol]?.side ?? "buy", s.defaultLeverage, contractSize),
          },
          hiddenDrafts: { ...s.hiddenDrafts, [symbol]: false },
          selectedOrderId: "draft",
        })),

      placeDraft: (symbol, bid, ask, lastPrice, tickSize, contractSize = 1) => {
        const state = get();
        const refPrice = lastPrice > 0 ? lastPrice : ask > 0 ? ask : bid;
        const draft = state.drafts[symbol] ?? createDefaultDraft(refPrice, tickSize, "buy", state.defaultLeverage, contractSize);
        const rawEntry = effectiveEntryPrice(draft, bid, ask, lastPrice);
        // Market fills keep the live current price. Pending triggers still snap to the order step.
        const entry = draft.kind === "market" ? rawEntry : roundOrderPrice(rawEntry, tickSize);
        if (
          orderTicketError({
            side: draft.side,
            kind: draft.kind,
            entryPrice: entry,
            qty: draft.qty,
            tpPrice: draft.tpPrice,
            slPrice: draft.slPrice,
            tpslEnabled: draft.tpslEnabled,
          })
        ) {
          return null;
        }
        const now = Date.now();
        const order: ChartOrder = {
          id: makeOrderId(),
          symbol,
          side: draft.side,
          kind: draft.kind,
          orderTypeLabel: getOrderTypeLabel(draft.kind, draft.side, entry, refPrice),
          entryPrice: entry,
          qty: draft.qty,
          tpPrice: draft.tpslEnabled && draft.tpPrice && draft.tpPrice > 0 ? roundOrderPrice(draft.tpPrice, tickSize) : null,
          slPrice: draft.tpslEnabled && draft.slPrice && draft.slPrice > 0 ? roundOrderPrice(draft.slPrice, tickSize) : null,
          leverage: draft.leverage,
          status: draft.kind === "market" ? "open" : "pending",
          createdAt: now,
          updatedAt: now,
          filledAt: draft.kind === "market" ? now : null,
          contractSize,
          margin: computeOrderMargin(entry, draft.qty, draft.leverage, contractSize),
          placedBid: bid,
          placedAsk: ask,
          placedLast: lastPrice,
          algo: false,
          strategyId: null,
          strategyLabel: null,
        };
        const nextDraft = createDefaultDraft(refPrice, tickSize, draft.side, draft.leverage, contractSize);
        nextDraft.kind = draft.kind;
        nextDraft.qty = draft.qty;
        nextDraft.showDetails = draft.showDetails;
        nextDraft.targetMode = draft.targetMode;
        nextDraft.triggerMode = draft.triggerMode;
        nextDraft.tpPrice = null;
        nextDraft.slPrice = null;
        set((s) => ({
          orders: [order, ...s.orders],
          drafts: { ...s.drafts, [symbol]: nextDraft },
          hiddenDrafts: { ...s.hiddenDrafts, [symbol]: true },
          selectedOrderId: order.id,
        }));
        return order;
      },

      placeStrategyOrder: (ticket, bid, ask, lastPrice, tickSize, contractSize = 1) => {
        const state = get();
        const refPrice = lastPrice > 0 ? lastPrice : ticket.side === "buy" ? ask : bid;
        const entry = ticket.side === "buy" ? (ask > 0 ? ask : refPrice) : bid > 0 ? bid : refPrice;
        if (
          orderTicketError({
            side: ticket.side,
            kind: "market",
            entryPrice: entry,
            qty: ticket.qty,
            tpPrice: ticket.tpPrice,
            slPrice: ticket.slPrice,
            tpslEnabled: true,
          })
        ) {
          return null;
        }
        const now = Date.now();
        const order: ChartOrder = {
          id: makeOrderId(),
          symbol: ticket.symbol,
          side: ticket.side,
          kind: "market",
          orderTypeLabel: getOrderTypeLabel("market", ticket.side, entry, refPrice),
          entryPrice: entry,
          qty: ticket.qty,
          tpPrice: ticket.tpPrice && ticket.tpPrice > 0 ? roundOrderPrice(ticket.tpPrice, tickSize) : null,
          slPrice: ticket.slPrice && ticket.slPrice > 0 ? roundOrderPrice(ticket.slPrice, tickSize) : null,
          leverage: state.defaultLeverage,
          status: "open",
          createdAt: now,
          updatedAt: now,
          filledAt: now,
          contractSize,
          margin: computeOrderMargin(entry, ticket.qty, state.defaultLeverage, contractSize),
          placedBid: bid,
          placedAsk: ask,
          placedLast: lastPrice,
          algo: true,
          strategyId: ticket.strategyId ?? null,
          strategyLabel: ticket.strategyLabel ?? null,
        };
        set((s) => ({ orders: [order, ...s.orders] }));
        return order;
      },

      updateOrderHandle: (symbol, orderId, isDraft, kind, price, refPrice, tickSize) =>
        set((s) => {
          const rounded = roundOrderPrice(price, tickSize);
          if (!(rounded > 0)) return s;
          if (isDraft) {
            const base = s.drafts[symbol] ?? createDefaultDraft(refPrice, tickSize, "buy", s.defaultLeverage);
            const next: OrderDraft = { ...base };
            if (kind === "entry") {
              next.entryPrice = rounded;
              next.kind = "pending";
            } else if (kind === "tp") {
              next.tpPrice = rounded;
              next.tpslEnabled = true;
            } else {
              next.slPrice = rounded;
              next.tpslEnabled = true;
            }
            const entry = next.kind === "pending" ? next.entryPrice : refPrice;
            if (orderLevelsError(next.side, entry, next.tpPrice, next.slPrice)) return s;
            return { drafts: { ...s.drafts, [symbol]: next }, selectedOrderId: "draft" };
          }
          const current = s.orders.find((ord) => ord.id === orderId);
          if (!current) return s;
          const nextEntry = kind === "entry" ? rounded : current.entryPrice;
          const nextTp = kind === "tp" ? rounded : current.tpPrice;
          const nextSl = kind === "sl" ? rounded : current.slPrice;
          if (kind === "entry" && orderTriggerError(rounded)) return s;
          if (orderLevelsError(current.side, nextEntry, nextTp, nextSl)) return s;
          return {
            orders: s.orders.map((ord) => {
              if (ord.id !== orderId) return ord;
              if (kind === "entry") {
                return {
                  ...ord,
                  entryPrice: rounded,
                  orderTypeLabel: getOrderTypeLabel(ord.kind, ord.side, rounded, refPrice),
                };
              }
              if (kind === "tp") return { ...ord, tpPrice: rounded };
              return { ...ord, slPrice: rounded };
            }),
            selectedOrderId: orderId,
          };
        }),

      clearOrderLeg: (symbol, orderId, isDraft, kind) =>
        set((s) => {
          if (isDraft) {
            // Keep the order window open — only hide the cancelled draft preview on the chart.
            if (kind === "entry") {
              return {
                hiddenDrafts: { ...s.hiddenDrafts, [symbol]: true },
                selectedOrderId: null,
              };
            }
            const base = s.drafts[symbol];
            if (!base) return s;
            const next: OrderDraft = {
              ...base,
              tpPrice: kind === "tp" ? null : base.tpPrice,
              slPrice: kind === "sl" ? null : base.slPrice,
            };
            if (!next.tpPrice && !next.slPrice) next.tpslEnabled = false;
            return { drafts: { ...s.drafts, [symbol]: next } };
          }
          if (kind === "entry") {
            const order = s.orders.find((item) => item.id === orderId);
            return {
              orders: s.orders.filter((o) => o.id !== orderId),
              cancelled: order
                ? [{ ...order, status: "cancelled" as const, cancelledAt: Date.now(), updatedAt: Date.now() }, ...s.cancelled]
                : s.cancelled,
              selectedOrderId: s.selectedOrderId === orderId ? "draft" : s.selectedOrderId,
            };
          }
          return {
            orders: s.orders.map((o) => {
              if (o.id !== orderId) return o;
              if (kind === "tp") return { ...o, tpPrice: null };
              return { ...o, slPrice: null };
            }),
          };
        }),

      updatePlacedOrder: (orderId, patch, refPrice, tickSize, contractSize = 1) =>
        set((s) => ({
          orders: s.orders.map((ord) => {
            if (ord.id !== orderId) return ord;
            const next = { ...ord, updatedAt: Date.now() };
            if (isPendingStatus(ord.status)) {
              if (patch.qty !== undefined) {
                if (orderQuantityError(patch.qty)) return ord;
                next.qty = patch.qty;
              }
              if (patch.entryPrice !== undefined) {
                if (orderTriggerError(patch.entryPrice)) return ord;
                next.entryPrice = roundOrderPrice(patch.entryPrice, tickSize);
                next.orderTypeLabel = getOrderTypeLabel("pending", ord.side, next.entryPrice, refPrice);
              }
            }
            if (patch.tpPrice !== undefined) {
              next.tpPrice = patch.tpPrice && patch.tpPrice > 0 ? roundOrderPrice(patch.tpPrice, tickSize) : null;
            }
            if (patch.slPrice !== undefined) {
              next.slPrice = patch.slPrice && patch.slPrice > 0 ? roundOrderPrice(patch.slPrice, tickSize) : null;
            }
            if (orderLevelsError(next.side, next.entryPrice, next.tpPrice, next.slPrice)) return ord;
            next.margin = computeOrderMargin(next.entryPrice, next.qty, next.leverage, contractSize);
            return next;
          }),
          selectedOrderId: orderId,
        })),

      setOrderLiveStatus: (orderId, status, entryPrice) =>
        set((s) => ({
          orders: s.orders.map((order) => {
            if (order.id !== orderId) return order;
            if (order.status === "open" && status === "filled") return order;
            const now = Date.now();
            return {
              ...order,
              status,
              entryPrice: entryPrice && entryPrice > 0 ? entryPrice : order.entryPrice,
              filledAt: order.filledAt ?? now,
              updatedAt: now,
            };
          }),
        })),

      setOrderExchangeIds: (orderId, accountId, remoteOrderId) =>
        set((s) => ({
          orders: s.orders.map((order) =>
            order.id === orderId
              ? { ...order, accountId: accountId || order.accountId || null, remoteOrderId: remoteOrderId || order.remoteOrderId || null }
              : order
          ),
        })),

      removeOrder: (orderId) =>
        set((s) => {
          const order = s.orders.find((item) => item.id === orderId);
          return {
            orders: s.orders.filter((o) => o.id !== orderId),
            cancelled: order
              ? [{ ...order, status: "cancelled" as const, cancelledAt: Date.now(), updatedAt: Date.now() }, ...s.cancelled]
              : s.cancelled,
            selectedOrderId: s.selectedOrderId === orderId ? "draft" : s.selectedOrderId,
          };
        }),

      closeOrder: (orderId, closePrice, reason, contractSize = 1) =>
        set((s) => {
          const order = s.orders.find((item) => item.id === orderId);
          if (!order || !isOpenPositionStatus(order.status) || !(closePrice > 0)) return s;
          const closed = closeChartOrder(order, closePrice, reason, contractSize);
          return {
            orders: s.orders.filter((item) => item.id !== orderId),
            history: [closed, ...s.history].slice(0, MAX_HISTORY),
            selectedOrderId: s.selectedOrderId === orderId ? null : s.selectedOrderId,
          };
        }),

      closeAllPositions: (symbol, bid, ask, lastPrice, contractSize = 1) =>
        set((s) => {
          const closed: ClosedChartOrder[] = [];
          const next: ChartOrder[] = [];
          for (const order of s.orders) {
            if (order.symbol !== symbol || !isOpenPositionStatus(order.status)) {
              next.push(order);
              continue;
            }
            const closePrice = exitMarkPrice(order.side, bid, ask, lastPrice);
            if (!(closePrice > 0)) {
              next.push(order);
              continue;
            }
            closed.push(closeChartOrder(order, closePrice, "manual", contractSize));
          }
          if (closed.length === 0) return s;
          const closedIds = new Set(closed.map((order) => order.id));
          return {
            orders: next,
            history: [...closed, ...s.history].slice(0, MAX_HISTORY),
            selectedOrderId: s.selectedOrderId && closedIds.has(s.selectedOrderId) ? null : s.selectedOrderId,
          };
        }),

      clearSymbolOrders: (symbol) =>
        set((s) => {
          const now = Date.now();
          const archived = s.orders
            .filter((order) => order.symbol === symbol)
            .map((order) => ({ ...order, status: "cancelled" as const, cancelledAt: now, updatedAt: now }));
          return {
            orders: s.orders.filter((o) => o.symbol !== symbol),
            cancelled: [...archived, ...s.cancelled],
            selectedOrderId: "draft",
          };
        }),

      clearHistory: () => set({ history: [] }),

      addPriceAlert: (symbol, price, note = "", direction) =>
        set((s) => {
          if (!(price > 0) || !symbol) return s;
          const alert: PriceAlert = {
            id: `px-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            symbol,
            price,
            createdAt: Date.now(),
            triggeredAt: null,
            note: note.trim(),
            enabled: true,
            direction,
          };
          return { priceAlerts: [alert, ...s.priceAlerts].slice(0, MAX_PRICE_ALERTS) };
        }),

      setPriceAlertEnabled: (id, enabled) =>
        set((s) => ({
          priceAlerts: s.priceAlerts.map((alert) => (alert.id === id ? { ...alert, enabled } : alert)),
        })),

      removePriceAlert: (id) => set((s) => ({ priceAlerts: s.priceAlerts.filter((alert) => alert.id !== id) })),

      syncPriceAlerts: (symbol, lastPrice, previousPrice) =>
        set((s) => {
          let changed = false;
          const next = s.priceAlerts.map((alert) => {
            if (
              alert.symbol !== symbol ||
              alert.enabled === false ||
              alert.triggeredAt ||
              !priceAlertTriggered(alert.price, lastPrice, previousPrice, alert.direction)
            ) {
              return alert;
            }
            changed = true;
            return { ...alert, triggeredAt: Date.now() };
          });
          return changed ? { priceAlerts: next } : s;
        }),

      selectOrder: (orderId) => set({ selectedOrderId: orderId }),

      syncMarketOrders: (symbol, bid, ask, lastPrice, contractSize = 1, candle = null) =>
        set((s) => {
          let changed = false;
          const next: ChartOrder[] = [];
          const closed: ClosedChartOrder[] = [];
          for (const order of s.orders) {
            if (order.symbol !== symbol || order.accountId || order.remoteOrderId) {
              next.push(order);
              continue;
            }
            let current = order;
            if (isPendingStatus(current.status) && pendingOrderTriggered(current, bid, ask, lastPrice)) {
              const now = Date.now();
              current = { ...current, status: "filled", filledAt: now, updatedAt: now };
              changed = true;
            }
            const exit =
              isOpenPositionStatus(current.status) ? orderExitHit(current, bid, ask, lastPrice, candle, current.filledAt) : null;
            if (exit) {
              const closePrice = protectiveClosePrice(current, exit) || exitMarkPrice(current.side, bid, ask, lastPrice);
              if (closePrice > 0) {
                closed.push(closeChartOrder(current, closePrice, exit, contractSize));
                changed = true;
                continue;
              }
            }
            next.push(current);
          }
          if (!changed) return s;
          const selectedStillOpen = next.some((order) => order.id === s.selectedOrderId);
          return {
            orders: next,
            history: closed.length ? [...closed, ...s.history].slice(0, MAX_HISTORY) : s.history,
            selectedOrderId: s.selectedOrderId && s.selectedOrderId !== "draft" && !selectedStillOpen ? null : s.selectedOrderId,
            hiddenDrafts: closed.length ? { ...s.hiddenDrafts, [symbol]: true } : s.hiddenDrafts,
          };
        }),

      hydrateLedger: (snapshot) =>
        set((s) => ({
          orders: Array.isArray(snapshot.orders)
            ? snapshot.orders.map((order) => ({ ...order, status: normalizeLiveStatus(order.status) }))
            : s.orders,
          history: Array.isArray(snapshot.history) ? snapshot.history : s.history,
          cancelled: Array.isArray(snapshot.cancelled) ? snapshot.cancelled : s.cancelled,
          priceAlerts: Array.isArray(snapshot.priceAlerts) ? snapshot.priceAlerts : s.priceAlerts,
          defaultLeverage: typeof snapshot.defaultLeverage === "number" ? snapshot.defaultLeverage : s.defaultLeverage,
          pillDisplay: snapshot.pillDisplay === "pips" || snapshot.pillDisplay === "usd" ? snapshot.pillDisplay : s.pillDisplay,
          showZoneFill: typeof snapshot.showZoneFill === "boolean" ? snapshot.showZoneFill : s.showZoneFill,
          zoneBox:
            snapshot.zoneBox === null
              ? null
              : snapshot.zoneBox &&
                  typeof snapshot.zoneBox.leftRatio === "number" &&
                  typeof snapshot.zoneBox.rightRatio === "number"
                ? snapshot.zoneBox
                : s.zoneBox,
        })),

      markLedgerReady: (ready) => set({ ledgerReady: ready }),
    }),
    {
      name: "oft-chart-orders",
      version: 2,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        orders: state.orders,
        history: state.history,
        cancelled: state.cancelled,
        priceAlerts: state.priceAlerts,
        defaultLeverage: state.defaultLeverage,
        pillDisplay: state.pillDisplay,
        showZoneFill: state.showZoneFill,
        zoneBox: state.zoneBox,
      }),
      migrate: (persisted) => {
        const saved = (persisted ?? {}) as Partial<ChartOrderStore>;
        return {
          ...saved,
          orders: Array.isArray(saved.orders)
            ? saved.orders.map((order) => ({
                ...order,
                status: normalizeLiveStatus(order.status),
                algo: order.algo === true,
                strategyId: order.algo === true ? order.strategyId ?? null : null,
                strategyLabel: order.algo === true ? order.strategyLabel ?? null : null,
              }))
            : [],
          history: Array.isArray(saved.history) ? saved.history : [],
          cancelled: Array.isArray(saved.cancelled) ? saved.cancelled : [],
          priceAlerts: Array.isArray(saved.priceAlerts) ? saved.priceAlerts : [],
        };
      },
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<ChartOrderStore>;
        return {
          ...current,
          ...saved,
          orders: Array.isArray(saved.orders)
            ? saved.orders.map((order) => ({
                ...order,
                status: normalizeLiveStatus(order.status),
                algo: order.algo === true,
                strategyId: order.algo === true ? order.strategyId ?? null : null,
                strategyLabel: order.algo === true ? order.strategyLabel ?? null : null,
              }))
            : current.orders,
          history: Array.isArray(saved.history) ? saved.history : current.history,
          cancelled: Array.isArray(saved.cancelled) ? saved.cancelled : current.cancelled,
          priceAlerts: Array.isArray(saved.priceAlerts) ? saved.priceAlerts : current.priceAlerts,
        };
      },
    }
  )
);
