"use client";

import { useEffect } from "react";
import {
  canImportLocalOrders,
  capturedPrefsUser,
  prefsBelongToOtherUser,
  rememberPrefsUser,
} from "@/lib/auth/prefsUser";
import type { OrderLedgerSnapshot } from "@/lib/engine/chartOrders";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";

const LOCAL_KEY = "oft-chart-orders";

function localSnapshot(): Partial<OrderLedgerSnapshot> | null {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: Partial<OrderLedgerSnapshot> };
    return parsed.state ?? null;
  } catch {
    return null;
  }
}

function currentSnapshot(): OrderLedgerSnapshot {
  const state = useChartOrderStore.getState();
  return {
    orders: state.orders,
    history: state.history,
    cancelled: state.cancelled,
    priceAlerts: state.priceAlerts,
    defaultLeverage: state.defaultLeverage,
    pillDisplay: state.pillDisplay,
    showZoneFill: state.showZoneFill,
    zoneBox: state.zoneBox,
  };
}

async function saveLedger(snapshot: OrderLedgerSnapshot) {
  await fetch("/api/orders", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(snapshot),
  });
}

function ledgerFingerprint() {
  return JSON.stringify(currentSnapshot());
}

const EMPTY_LEDGER: OrderLedgerSnapshot = {
  orders: [],
  history: [],
  cancelled: [],
  priceAlerts: [],
  defaultLeverage: 100,
  pillDisplay: "usd",
  showZoneFill: true,
  zoneBox: null,
};

/** Save the live blotter, then reload open orders, pending, history, and alerts from the database. */
export async function refreshOrderLedger() {
  const store = useChartOrderStore.getState();
  if (store.ledgerReady) {
    await saveLedger(currentSnapshot());
  }
  const before = ledgerFingerprint();
  const response = await fetch("/api/orders", { cache: "no-store" });
  if (!response.ok) throw new Error("orders api");
  const remote = (await response.json()) as OrderLedgerSnapshot;
  if (ledgerFingerprint() !== before) {
    await saveLedger(currentSnapshot());
    return;
  }
  useChartOrderStore.getState().hydrateLedger(remote);
}

/** Load paper orders from SQLite or Postgres, then keep the database in sync. */
export function useChartOrderDb() {
  useEffect(() => {
    capturedPrefsUser();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let ready = false;
    let savedFingerprint = "";

    const persist = () => {
      if (!ready) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const fingerprint = ledgerFingerprint();
        if (fingerprint === savedFingerprint) return;
        savedFingerprint = fingerprint;
        void saveLedger(currentSnapshot());
      }, 200);
    };

    const unsub = useChartOrderStore.subscribe(persist);

    void (async () => {
      try {
        await useChartOrderStore.persist.rehydrate();
        const meResponse = await fetch("/api/auth/me", { cache: "no-store" });
        const me = meResponse.ok
          ? ((await meResponse.json()) as { user?: { id?: string; role?: string } })
          : null;
        const leftover = prefsBelongToOtherUser(me?.user?.id);
        const importLocal = canImportLocalOrders(me?.user?.id, me?.user?.role);
        if (leftover || !importLocal) {
          useChartOrderStore.getState().hydrateLedger(EMPTY_LEDGER);
        }
        const before = ledgerFingerprint();
        const response = await fetch("/api/orders", { cache: "no-store" });
        if (!response.ok) throw new Error("orders api");
        const remote = (await response.json()) as OrderLedgerSnapshot & { empty?: boolean };
        if (cancelled) return;
        if (importLocal && ledgerFingerprint() !== before) {
          await saveLedger(currentSnapshot());
          if (me?.user?.id) rememberPrefsUser(me.user.id);
          return;
        }
        const local = localSnapshot();
        const localHasOrders = Boolean(local?.orders?.length || local?.history?.length || local?.priceAlerts?.length);
        if (remote.empty && localHasOrders && local && importLocal) {
          useChartOrderStore.getState().hydrateLedger(local);
          await saveLedger(currentSnapshot());
        } else {
          useChartOrderStore.getState().hydrateLedger(remote);
        }
        if (me?.user?.id) rememberPrefsUser(me.user.id);
      } catch {
        // Keep the in-memory / localStorage ledger if the database is unreachable.
      } finally {
        if (!cancelled) {
          ready = true;
          savedFingerprint = ledgerFingerprint();
          useChartOrderStore.getState().markLedgerReady(true);
        }
      }
    })();

    return () => {
      cancelled = true;
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, []);
}
