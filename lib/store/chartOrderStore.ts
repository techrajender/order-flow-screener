import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import {
  createDefaultDraft,
  effectiveEntryPrice,
  flipDraftTargets,
  getOrderTypeLabel,
  roundOrderPrice,
  type ChartOrder,
  type OrderDraft,
  type OrderHandleKind,
  type OrderSide,
  type PillDisplayMode,
} from "@/lib/engine/chartOrders";

interface ChartOrderStore {
  panelOpen: boolean;
  defaultLeverage: number;
  pillDisplay: PillDisplayMode;
  showZoneFill: boolean;
  orders: ChartOrder[];
  drafts: Record<string, OrderDraft>;
  hiddenDrafts: Record<string, boolean>;
  selectedOrderId: string | null; // "draft" or placed order id
  setPanelOpen: (open: boolean) => void;
  togglePanel: () => void;
  setPillDisplay: (mode: PillDisplayMode) => void;
  setShowZoneFill: (show: boolean) => void;
  ensureDraft: (symbol: string, refPrice: number, tickSize: number, contractSize?: number) => OrderDraft;
  updateDraft: (symbol: string, patch: Partial<OrderDraft>, refPrice: number, tickSize: number, contractSize?: number) => void;
  setDraftSide: (symbol: string, side: OrderSide, refPrice: number, tickSize: number, contractSize?: number) => void;
  resetDraft: (symbol: string, refPrice: number, tickSize: number, contractSize?: number) => void;
  placeDraft: (symbol: string, bid: number, ask: number, lastPrice: number, tickSize: number) => ChartOrder | null;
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
  removeOrder: (orderId: string) => void;
  clearSymbolOrders: (symbol: string) => void;
  selectOrder: (orderId: string | null) => void;
}

const makeOrderId = () => `ord-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export const useChartOrderStore = create<ChartOrderStore>()(
  persist(
    (set, get) => ({
      panelOpen: false,
      defaultLeverage: 100,
      pillDisplay: "usd",
      showZoneFill: true,
      orders: [],
      drafts: {},
      hiddenDrafts: {},
      selectedOrderId: "draft",

      setPanelOpen: (open) =>
        set((s) => ({
          panelOpen: open,
          ...(open ? { selectedOrderId: "draft", hiddenDrafts: {} } : {}),
          ...(open ? {} : { hiddenDrafts: s.hiddenDrafts }),
        })),
      togglePanel: () =>
        set((s) => {
          const next = !s.panelOpen;
          return {
            panelOpen: next,
            ...(next ? { selectedOrderId: "draft", hiddenDrafts: {} } : {}),
          };
        }),

      setPillDisplay: (mode) => set({ pillDisplay: mode }),
      setShowZoneFill: (show) => set({ showZoneFill: show }),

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

      placeDraft: (symbol, bid, ask, lastPrice, tickSize) => {
        const state = get();
        const refPrice = lastPrice > 0 ? lastPrice : ask > 0 ? ask : bid;
        const draft = state.drafts[symbol] ?? createDefaultDraft(refPrice, tickSize, "buy", state.defaultLeverage);
        const entry = roundOrderPrice(effectiveEntryPrice(draft, bid, ask, lastPrice), tickSize);
        if (!(entry > 0) || !(draft.qty > 0)) return null;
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
          status: draft.kind === "market" ? "active" : "pending",
          createdAt: Date.now(),
        };
        set((s) => ({
          orders: [order, ...s.orders],
          hiddenDrafts: { ...s.hiddenDrafts, [symbol]: true },
          selectedOrderId: order.id,
        }));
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
            return { drafts: { ...s.drafts, [symbol]: next }, selectedOrderId: "draft" };
          }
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
            return {
              orders: s.orders.filter((o) => o.id !== orderId),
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

      removeOrder: (orderId) =>
        set((s) => ({
          orders: s.orders.filter((o) => o.id !== orderId),
          selectedOrderId: s.selectedOrderId === orderId ? "draft" : s.selectedOrderId,
        })),

      clearSymbolOrders: (symbol) =>
        set((s) => ({
          orders: s.orders.filter((o) => o.symbol !== symbol),
          selectedOrderId: "draft",
        })),

      selectOrder: (orderId) => set({ selectedOrderId: orderId }),
    }),
    {
      name: "oft-chart-orders",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        orders: state.orders,
        defaultLeverage: state.defaultLeverage,
        pillDisplay: state.pillDisplay,
        showZoneFill: state.showZoneFill,
      }),
    }
  )
);
