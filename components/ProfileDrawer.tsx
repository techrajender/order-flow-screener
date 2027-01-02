"use client";

import { FormEvent, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import PinPad from "@/components/PinPad";
import { Icon } from "@/components/ui/Icons";
import { Button } from "@/components/ui/Primitives";
import LogoutConfirmDialog from "@/components/LogoutConfirmDialog";
import { PIN_LENGTH } from "@/lib/auth/constants";
import { clearCurrentUserId } from "@/lib/auth/currentUserId";
import { forgetPrefsUser } from "@/lib/auth/prefsUser";
import { formatLockStart } from "@/lib/auth/lockDuration";
import { updateRememberedPassword } from "@/lib/auth/rememberedLogin";
import { useTerminalLockStore } from "@/lib/store/terminalLockStore";

interface Profile {
  id: string;
  username: string;
  role: "superadmin" | "user";
  createdAt: number;
  hasPin?: boolean;
  lockedAt?: number | null;
}

function roleLabel(role: Profile["role"]): string {
  return role === "superadmin" ? "Super admin" : "User";
}

function formatCreated(value: number): string {
  if (!value) return "—";
  return new Date(value).toLocaleString();
}

export default function ProfileDrawer({
  open,
  username,
  onClose,
}: {
  open: boolean;
  username: string;
  onClose: () => void;
}) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState("");
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [changingPin, setChangingPin] = useState(false);
  const [pinVisible, setPinVisible] = useState(false);
  const [newPin, setNewPin] = useState("");
  const [locking, setLocking] = useState(false);
  const hydrateLock = useTerminalLockStore((s) => s.hydrate);
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/auth/me", { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json()) as { user?: Profile; error?: string };
        if (!response.ok || !body.user) throw new Error(body.error || "Could not load account details");
        if (!cancelled) {
          setProfile(body.user);
          hydrateLock({ hasPin: Boolean(body.user.hasPin), lockedAt: body.user.lockedAt ?? null });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load account details");
      });
    return () => {
      cancelled = true;
    };
  }, [hydrateLock]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (logoutOpen) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, logoutOpen]);

  if (!open || typeof document === "undefined") return null;

  const onSavePassword = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSaved("");
    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(body.error || "Could not change the password");
        return;
      }
      await updateRememberedPassword(newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setEditing(false);
      setSaved("Password updated");
    } catch {
      setError("Could not change the password");
    } finally {
      setSaving(false);
    }
  };

  const details = profile ?? { id: "—", username, role: "user" as const, createdAt: 0 };
  const showPinForm = Boolean(profile) && (!details.hasPin || changingPin);

  const resetPinForm = () => {
    setChangingPin(false);
    setPinVisible(false);
    setNewPin("");
  };

  const onSavePin = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSaved("");
    if (newPin.length !== PIN_LENGTH) {
      setError("Enter a 6-digit PIN");
      return;
    }
    setPinBusy(true);
    try {
      const response = await fetch("/api/auth/pin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pin: newPin }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(body.error || "Could not save the PIN");
        return;
      }
      setProfile((current) => (current ? { ...current, hasPin: true } : current));
      hydrateLock({ hasPin: true, lockedAt: details.lockedAt ?? null });
      resetPinForm();
      setSaved(details.hasPin ? "PIN updated" : "PIN saved");
    } catch {
      setError("Could not save the PIN");
    } finally {
      setPinBusy(false);
    }
  };

  return createPortal(
    <div className="profile-drawer-root">
      <div className="profile-drawer-backdrop" role="presentation" onMouseDown={onClose} />
      <aside className="profile-drawer" role="dialog" aria-modal="true" aria-labelledby="profile-drawer-title">
        <header className="profile-drawer-header">
          <div>
            <strong id="profile-drawer-title">Account</strong>
            <span>Signed-in details, PIN lock, password, and logout</span>
          </div>
          <button type="button" className="order-icon-btn" aria-label="Close account" onClick={onClose}>
            <Icon.Close />
          </button>
        </header>
        <div className="profile-drawer-body">
          <div className="profile-hero">
            <span className="profile-avatar" aria-hidden>
              {details.username.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <strong>{details.username}</strong>
              <span>{roleLabel(details.role)}</span>
            </div>
          </div>

          <dl className="profile-details">
            <div>
              <dt>Username</dt>
              <dd>{details.username}</dd>
            </div>
            <div>
              <dt>Role</dt>
              <dd>{roleLabel(details.role)}</dd>
            </div>
            <div>
              <dt>User ID</dt>
              <dd>{details.id}</dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{formatCreated(details.createdAt)}</dd>
            </div>
            <div>
              <dt>Terminal PIN</dt>
              <dd>{details.hasPin ? "Set" : "Not set"}</dd>
            </div>
            <div>
              <dt>Lock status</dt>
              <dd>{details.lockedAt ? "Locked" : "Unlocked"}</dd>
            </div>
            <div>
              <dt>Locked since</dt>
              <dd>{details.lockedAt ? formatLockStart(details.lockedAt) : "—"}</dd>
            </div>
          </dl>

          <section className="profile-password">
            <div className="profile-password-head">
              <strong>Terminal PIN</strong>
              {details.hasPin && !changingPin ? (
                <Button className="chip" onClick={() => { setChangingPin(true); setSaved(""); setError(""); }}>
                  Change PIN
                </Button>
              ) : null}
              {showPinForm ? (
                <button
                  type="button"
                  className="profile-pin-eye"
                  aria-label={pinVisible ? "Hide PIN" : "Show PIN"}
                  onClick={() => setPinVisible((value) => !value)}
                >
                  {pinVisible ? <Icon.EyeOff /> : <Icon.Eye />}
                </button>
              ) : null}
            </div>
            <p className="profile-pin-copy">
              {!profile
                ? "Loading PIN settings…"
                : details.hasPin
                  ? "A 6-digit PIN is set. Change it here to keep terminal lock available."
                  : "Enter a 6-digit PIN to enable terminal lock."}
            </p>
            {showPinForm ? (
              <form className="profile-password-form" onSubmit={onSavePin}>
                <label className="login-field">
                  <span>New PIN</span>
                  <PinPad value={newPin} onChange={setNewPin} masked={!pinVisible} autoFocus ariaLabel="New PIN" />
                </label>
                <div className="profile-password-actions">
                  {details.hasPin ? (
                    <Button type="button" onClick={resetPinForm} disabled={pinBusy}>
                      Cancel
                    </Button>
                  ) : null}
                  <button className="ui-button is-primary" type="submit" disabled={pinBusy}>
                    {pinBusy ? "Saving…" : details.hasPin ? "Save PIN" : "Set PIN"}
                  </button>
                </div>
              </form>
            ) : (
              <p className="profile-password-mask">••••••</p>
            )}
          </section>

          <section className="profile-password">
            <div className="profile-password-head">
              <strong>Password</strong>
              {!editing ? (
                <Button className="chip" onClick={() => { setEditing(true); setSaved(""); setError(""); }}>
                  Change password
                </Button>
              ) : null}
            </div>
            {editing ? (
              <form className="profile-password-form" onSubmit={onSavePassword}>
                <label className="login-field">
                  <span>Current password</span>
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                  />
                </label>
                <label className="login-field">
                  <span>New password</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                </label>
                <label className="login-field">
                  <span>Confirm new password</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                </label>
                <div className="profile-password-actions">
                  <Button
                    type="button"
                    onClick={() => {
                      setEditing(false);
                      setCurrentPassword("");
                      setNewPassword("");
                      setConfirmPassword("");
                      setError("");
                    }}
                    disabled={saving}
                  >
                    Cancel
                  </Button>
                  <button className="ui-button is-primary" type="submit" disabled={saving}>
                    {saving ? "Saving…" : "Save password"}
                  </button>
                </div>
              </form>
            ) : (
              <p className="profile-password-mask">••••••••</p>
            )}
          </section>

          {error ? <p className="login-error" role="alert">{error}</p> : null}
          {saved ? <p className="profile-saved">{saved}</p> : null}

          <Button
            className="profile-lock"
            disabled={!details.hasPin || locking || Boolean(details.lockedAt)}
            title={details.hasPin ? "Lock the terminal" : "Set a PIN first to enable lock"}
            onClick={async () => {
              setError("");
              setLocking(true);
              try {
                const response = await fetch("/api/auth/lock", { method: "POST" });
                const body = (await response.json()) as { hasPin?: boolean; lockedAt?: number | null; error?: string };
                if (!response.ok) {
                  setError(body.error || "Could not lock the terminal");
                  return;
                }
                hydrateLock({ hasPin: body.hasPin ?? true, lockedAt: body.lockedAt ?? Date.now() });
                onClose();
              } catch {
                setError("Could not lock the terminal");
              } finally {
                setLocking(false);
              }
            }}
          >
            <Icon.Lock />
            {locking ? "Locking…" : "Lock terminal"}
          </Button>
          <Button className="profile-logout" onClick={() => setLogoutOpen(true)}>
            <Icon.LogOut />
            Logout
          </Button>
        </div>
      </aside>
      <LogoutConfirmDialog
        open={logoutOpen}
        pending={loggingOut}
        onCancel={() => {
          if (!loggingOut) setLogoutOpen(false);
        }}
        onConfirm={async () => {
          setLoggingOut(true);
          try {
            await fetch("/api/auth/logout", { method: "POST" });
            for (const key of ["oft-ui-preferences", "oft-layouts", "oft-alerts", "oft-strategy", "oft-chart-orders"]) {
              localStorage.removeItem(key);
            }
            forgetPrefsUser();
            clearCurrentUserId();
            router.replace("/login");
            router.refresh();
          } finally {
            setLoggingOut(false);
            setLogoutOpen(false);
          }
        }}
      />
    </div>,
    document.body
  );
}
