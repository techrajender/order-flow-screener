import { create } from "zustand";

export interface TerminalLockSnapshot {
  hasPin: boolean;
  lockedAt: number | null;
}

interface TerminalLockStore extends TerminalLockSnapshot {
  hydrate: (snapshot: TerminalLockSnapshot) => void;
}

let lockEpoch = 0;

export const useTerminalLockStore = create<TerminalLockStore>((set) => ({
  hasPin: false,
  lockedAt: null,
  hydrate: (snapshot) => {
    lockEpoch += 1;
    set({ hasPin: snapshot.hasPin, lockedAt: snapshot.lockedAt });
  },
}));

export async function refreshTerminalLock(): Promise<TerminalLockSnapshot> {
  const epoch = lockEpoch;
  const response = await fetch("/api/auth/lock", { cache: "no-store" });
  const body = (await response.json()) as TerminalLockSnapshot & { error?: string };
  if (!response.ok) throw new Error(body.error || "Could not load the terminal lock");
  const snapshot = { hasPin: Boolean(body.hasPin), lockedAt: body.lockedAt ?? null };
  if (epoch === lockEpoch) useTerminalLockStore.getState().hydrate(snapshot);
  return snapshot;
}
