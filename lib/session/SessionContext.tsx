"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { MarketSession, type SessionStore } from "./MarketSession";

const SessionContext = createContext<MarketSession | null>(null);

function sessionIsCurrent(session: MarketSession): boolean {
  return typeof session.manager.reloadChartData === "function" && typeof session.manager.setHistoryCandleLimit === "function";
}

export function MarketSessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState(() => new MarketSession());

  // useState keeps the original MarketSession across Fast Refresh. If the
  // manager class gained methods, replace the stale instance during render.
  // The visibility effect below disposes the previous session on cleanup.
  if (!sessionIsCurrent(session)) {
    setSession(new MarketSession());
  }

  useEffect(() => {
    let hidden = document.hidden;
    const onVisibilityChange = () => {
      // Keep ingesting trades while the tab is in the background. Pausing
      // dropped prints, so the footprint came back with holes after a tab switch.
      if (document.hidden) {
        hidden = true;
        return;
      }
      if (!hidden) return;
      hidden = false;
      session.resume();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      session.dispose();
    };
  }, [session]);

  return (
    <SessionContext.Provider value={session}>
      {children}
    </SessionContext.Provider>
  );
}

export function useMarketSession(): MarketSession {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useMarketSession must be used inside MarketSessionProvider");
  return session;
}

export function useSessionStore<T>(selector: (state: ReturnType<SessionStore["getState"]>) => T): T {
  return useStore(useMarketSession().store, selector);
}

export function useSessionStoreApi(): SessionStore {
  return useMarketSession().store;
}
