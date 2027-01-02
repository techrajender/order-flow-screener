"use client";

import { FormEvent, useState } from "react";
import { createPortal } from "react-dom";
import PinPad from "@/components/PinPad";
import { Icon } from "@/components/ui/Icons";
import { useNow } from "@/hooks/useNow";
import { PIN_LENGTH } from "@/lib/auth/constants";
import { formatLockDuration, formatLockStart } from "@/lib/auth/lockDuration";
import { useTerminalLockStore } from "@/lib/store/terminalLockStore";

export default function TerminalLockOverlay() {
  const lockedAt = useTerminalLockStore((s) => s.lockedAt);
  const hasPin = useTerminalLockStore((s) => s.hasPin);
  if (!hasPin || !lockedAt || typeof document === "undefined") return null;
  return <LockDialog lockedAt={lockedAt} />;
}

function LockDialog({ lockedAt }: { lockedAt: number }) {
  const hydrate = useTerminalLockStore((s) => s.hydrate);
  const hasPin = useTerminalLockStore((s) => s.hasPin);
  const now = useNow(true);
  const [pin, setPin] = useState("");
  const [password, setPassword] = useState("");
  const [forgot, setForgot] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const elapsed = now ? formatLockDuration(now - lockedAt) : "00:00:00";

  const unlock = async (payload: { pin?: string; password?: string }) => {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/auth/unlock", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json()) as { hasPin?: boolean; lockedAt?: number | null; error?: string };
      if (!response.ok) {
        setError(body.error || "Could not unlock the terminal");
        return;
      }
      hydrate({ hasPin: body.hasPin ?? hasPin, lockedAt: body.lockedAt ?? null });
    } catch {
      setError("Could not unlock the terminal");
    } finally {
      setPending(false);
    }
  };

  const onPinChange = (next: string) => {
    setPin(next);
    setError("");
    if (next.length === PIN_LENGTH) void unlock({ pin: next });
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (forgot) {
      if (!password) {
        setError("Enter your account password");
        return;
      }
      await unlock({ password });
      return;
    }
    if (pin.length !== PIN_LENGTH) {
      setError("Enter the 6-digit PIN");
      return;
    }
    await unlock({ pin });
  };

  return createPortal(
    <div className="terminal-lock" role="presentation">
      <section
        className="terminal-lock-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="terminal-lock-title"
      >
        <div className="terminal-lock-icon" aria-hidden>
          <Icon.Lock />
        </div>
        <h2 id="terminal-lock-title">Terminal Locked</h2>
        <p>Enter your 6-digit PIN to unlock the trading terminal</p>
        <p className="terminal-lock-elapsed" title={`Locked at ${formatLockStart(lockedAt)}`}>
          Locked for {elapsed}
        </p>
        <form className="terminal-lock-form" onSubmit={onSubmit}>
          {forgot ? (
            <label className="login-field">
              <span>Account password</span>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoFocus
              />
            </label>
          ) : (
            <PinPad value={pin} onChange={onPinChange} masked autoFocus ariaLabel="6-digit PIN" />
          )}
          {error ? <p className="login-error" role="alert">{error}</p> : null}
          <button className="ui-button is-primary terminal-lock-submit" type="submit" disabled={pending}>
            <Icon.Lock />
            {pending ? "Unlocking…" : "Unlock Terminal"}
          </button>
        </form>
        <button
          type="button"
          className="terminal-lock-forgot"
          onClick={() => {
            setForgot((value) => !value);
            setError("");
            setPassword("");
            setPin("");
          }}
        >
          {forgot ? "Use PIN instead" : "Forgot PIN?"}
        </button>
      </section>
    </div>,
    document.body
  );
}
