"use client";

import { useEffect } from "react";
import { capturedPrefsUser, prefsBelongToOtherUser, rememberPrefsUser } from "@/lib/auth/prefsUser";
import {
  applyAlertPreferences,
  resetAlertPreferences,
  snapshotAlertPreferences,
  useAlertStore,
} from "@/lib/store/alertStore";
import {
  applyLayoutPreferences,
  resetLayoutPreferences,
  snapshotLayoutPreferences,
  useLayoutStore,
} from "@/lib/store/layoutStore";
import {
  applyUIPreferences,
  resetUIPreferences,
  snapshotUIPreferences,
  useUIStore,
} from "@/lib/store/uiStore";
import {
  applyStrategyPreferences,
  resetStrategyPreferences,
  snapshotStrategyPreferences,
  useStrategyStore,
} from "@/lib/store/strategyStore";

interface PreferencesPayload {
  ui?: Record<string, unknown>;
  layouts?: Record<string, unknown>;
  alerts?: Record<string, unknown>;
  strategy?: Record<string, unknown>;
  empty?: boolean;
}

function currentSnapshot() {
  return {
    ui: snapshotUIPreferences(),
    layouts: snapshotLayoutPreferences(),
    alerts: snapshotAlertPreferences(),
    strategy: snapshotStrategyPreferences(),
  };
}

function fingerprint() {
  return JSON.stringify(currentSnapshot());
}

async function savePreferences() {
  await fetch("/api/preferences", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(currentSnapshot()),
  });
}

function applyRemote(remote: PreferencesPayload) {
  if (remote.ui && Object.keys(remote.ui).length) applyUIPreferences(remote.ui);
  if (remote.layouts && Object.keys(remote.layouts).length) applyLayoutPreferences(remote.layouts);
  if (remote.alerts && Object.keys(remote.alerts).length) applyAlertPreferences(remote.alerts);
  if (remote.strategy && Object.keys(remote.strategy).length) applyStrategyPreferences(remote.strategy);
}

function resetLocalPreferences() {
  resetUIPreferences();
  resetLayoutPreferences();
  resetAlertPreferences();
  resetStrategyPreferences();
}

/** Load this user's chart, layout, and alert settings from the database, then keep them in sync. */
export function useUserPreferencesDb() {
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
        const next = fingerprint();
        if (next === savedFingerprint) return;
        savedFingerprint = next;
        void savePreferences();
      }, 250);
    };

    const unsubUi = useUIStore.subscribe(persist);
    const unsubLayout = useLayoutStore.subscribe(persist);
    const unsubAlerts = useAlertStore.subscribe(persist);
    const unsubStrategy = useStrategyStore.subscribe(persist);

    void (async () => {
      try {
        const meResponse = await fetch("/api/auth/me", { cache: "no-store" });
        if (!meResponse.ok) throw new Error("preferences api");
        const me = (await meResponse.json()) as { user?: { id?: string } };
        if (cancelled) return;
        if (prefsBelongToOtherUser(me.user?.id)) resetLocalPreferences();
        const prefsResponse = await fetch("/api/preferences", { cache: "no-store" });
        if (!prefsResponse.ok) throw new Error("preferences api");
        const remote = (await prefsResponse.json()) as PreferencesPayload;
        if (cancelled) return;
        if (remote.empty) {
          await savePreferences();
        } else {
          applyRemote(remote);
        }
        if (me.user?.id) rememberPrefsUser(me.user.id);
      } catch {
        // Keep the local settings if the database is unreachable.
      } finally {
        if (!cancelled) {
          ready = true;
          savedFingerprint = fingerprint();
        }
      }
    })();

    return () => {
      cancelled = true;
      unsubUi();
      unsubLayout();
      unsubAlerts();
      unsubStrategy();
      if (timer) clearTimeout(timer);
    };
  }, []);
}
