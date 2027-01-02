"use client";

import { useEffect, useState } from "react";
import TerminalLockOverlay from "@/components/TerminalLockOverlay";
import { refreshTerminalLock, useTerminalLockStore, type TerminalLockSnapshot } from "@/lib/store/terminalLockStore";

let lockStoreSeeded = false;

export default function TerminalLockHost({ initialLock }: { initialLock: TerminalLockSnapshot }) {
  const lockedAt = useTerminalLockStore((s) => s.lockedAt);
  const hasPin = useTerminalLockStore((s) => s.hasPin);
  const locked = Boolean(hasPin && lockedAt);
  useState(() => {
    if (!lockStoreSeeded) {
      lockStoreSeeded = true;
      useTerminalLockStore.setState({ hasPin: initialLock.hasPin, lockedAt: initialLock.lockedAt });
    }
    return true;
  });

  useEffect(() => {
    const sync = () => {
      void refreshTerminalLock().catch(() => undefined);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") sync();
    };
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(sync, 15000);
    return () => {
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("is-terminal-locked", locked);
    return () => document.documentElement.classList.remove("is-terminal-locked");
  }, [locked]);

  return <TerminalLockOverlay />;
}
