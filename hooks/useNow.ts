"use client";

import { useSyncExternalStore } from "react";

let cachedNow = 0;

function subscribe(onStoreChange: () => void) {
  cachedNow = Date.now();
  const timer = window.setInterval(() => {
    cachedNow = Date.now();
    onStoreChange();
  }, 1000);
  onStoreChange();
  return () => window.clearInterval(timer);
}

function getSnapshot() {
  return cachedNow;
}

function getServerSnapshot() {
  return 0;
}

/** Current time, updating once a second. Server snapshot is 0 to keep hydration stable. */
export function useNow(enabled: boolean): number {
  const now = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return enabled ? now : 0;
}
