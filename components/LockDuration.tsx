"use client";

import { Icon } from "@/components/ui/Icons";
import { useNow } from "@/hooks/useNow";
import { formatLockDuration, formatLockStart } from "@/lib/auth/lockDuration";
import { useTerminalLockStore } from "@/lib/store/terminalLockStore";

export default function LockDuration() {
  const lockedAt = useTerminalLockStore((s) => s.lockedAt);
  const hasPin = useTerminalLockStore((s) => s.hasPin);
  const locked = Boolean(hasPin && lockedAt);
  const now = useNow(locked);

  if (!locked || !lockedAt) return null;

  const started = formatLockStart(lockedAt);
  const elapsed = now ? formatLockDuration(now - lockedAt) : "00:00:00";

  return (
    <div className="topbar-lock-status" data-hint={`Locked at ${started}`} title={`Locked at ${started}`}>
      <span className="topbar-lock-flag">
        <Icon.Lock />
        Terminal Locked
      </span>
      <span className="topbar-lock-timer">
        <Icon.Clock />
        Locked for {elapsed}
      </span>
    </div>
  );
}
