"use client";

import { useEffect } from "react";
import { createPreferencesSync } from "@/lib/auth/prefsSync";
import { capturedPrefsUser, PREFS_USER_KEY, rememberPrefsUser } from "@/lib/auth/prefsUser";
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

const ACCESS_REFRESH_MS = 30_000;

interface PreferencesPayload {
  ui?: Record<string, unknown>;
  layouts?: Record<string, unknown>;
  alerts?: Record<string, unknown>;
  strategy?: Record<string, unknown>;
}

function currentSnapshot() {
  return {
    ui: snapshotUIPreferences(),
    layouts: snapshotLayoutPreferences(),
    alerts: snapshotAlertPreferences(),
    strategy: snapshotStrategyPreferences(),
  };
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

/** Load this user's chart, layout, alert, and strategy settings from the database, then keep them in sync. */
export function useUserPreferencesDb() {
  useEffect(() => {
    const cacheOwner = capturedPrefsUser();
    let activeUser: string | null = null;
    // Signed out or deactivated by a super admin: stop strategies and go to the login page.
    const leave = () => {
      useStrategyStore.getState().setAccountReady(false);
      window.location.replace("/login");
    };
    const sync = createPreferencesSync({
      cacheOwner,
      fetcher: (url, init) => fetch(url, init),
      snapshot: currentSnapshot,
      applyRemote: (remote) => applyRemote(remote as PreferencesPayload),
      reset: resetLocalPreferences,
      onReady: (userId, strategies) => {
        activeUser = userId;
        rememberPrefsUser(userId);
        useStrategyStore.getState().setAllowedStrategies(strategies);
        useStrategyStore.getState().setAccountReady(true);
      },
      onUserChanged: () => window.location.reload(),
      onSignedOut: leave,
    });

    const unsubscribers = [
      useUIStore.subscribe(sync.changed),
      useLayoutStore.subscribe(sync.changed),
      useAlertStore.subscribe(sync.changed),
      useStrategyStore.subscribe(sync.changed),
    ];

    // Another tab signed out or signed in as someone else: this page's data is no longer theirs.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== PREFS_USER_KEY || !activeUser || event.newValue === activeUser) return;
      sync.stop();
      useStrategyStore.getState().setAccountReady(false);
      window.location.reload();
    };
    // Pick up changes a super admin makes to this account while this page is open.
    const refreshAccess = async () => {
      if (!activeUser || (document.hidden && !useStrategyStore.getState().enabled)) return;
      try {
        const response = await fetch("/api/auth/me", { cache: "no-store" });
        if (response.status === 401 && activeUser) {
          sync.stop();
          leave();
          return;
        }
        if (!response.ok) return;
        const { user } = (await response.json()) as { user?: { id?: string; strategies?: string[] } };
        if (activeUser && user?.id === activeUser && user.strategies) useStrategyStore.getState().setAllowedStrategies(user.strategies);
      } catch {
        // Keep the last known access until the server answers.
      }
    };
    const accessTimer = setInterval(() => void refreshAccess(), ACCESS_REFRESH_MS);

    window.addEventListener("storage", onStorage);
    window.addEventListener("pagehide", sync.flush);
    void sync.load();

    return () => {
      activeUser = null;
      clearInterval(accessTimer);
      sync.flush();
      sync.stop();
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pagehide", sync.flush);
      useStrategyStore.getState().setAccountReady(false);
    };
  }, []);
}
