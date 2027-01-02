"use client";

import { FormEvent, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icons";
import { Button } from "@/components/ui/Primitives";
import LogoutConfirmDialog from "@/components/LogoutConfirmDialog";
import { updateRememberedPassword } from "@/lib/auth/rememberedLogin";

interface Profile {
  id: string;
  username: string;
  role: "superadmin" | "user";
  createdAt: number;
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
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/auth/me", { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json()) as { user?: Profile; error?: string };
        if (!response.ok || !body.user) throw new Error(body.error || "Could not load account details");
        if (!cancelled) setProfile(body.user);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load account details");
      });
    return () => {
      cancelled = true;
    };
  }, []);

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

  return createPortal(
    <div className="profile-drawer-root">
      <div className="profile-drawer-backdrop" role="presentation" onMouseDown={onClose} />
      <aside className="profile-drawer" role="dialog" aria-modal="true" aria-labelledby="profile-drawer-title">
        <header className="profile-drawer-header">
          <div>
            <strong id="profile-drawer-title">Account</strong>
            <span>Signed-in details, password, and logout</span>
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
          </dl>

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
