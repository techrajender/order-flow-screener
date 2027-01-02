"use client";

import { useState, type FormEvent } from "react";
import { Icon } from "@/components/ui/Icons";
import type { ManagedUser, UserAction, UserActionInput } from "@/lib/auth/managedUser";
import { SecretField } from "./SecretField";

type AccountForm = "details" | "password" | "pin";

export function UserAccountActions({
  user,
  saving,
  onAction,
}: {
  user: ManagedUser;
  saving: boolean;
  /** Resolves to an error message, or null when it worked. */
  onAction: (action: UserAction, input?: UserActionInput) => Promise<string | null>;
}) {
  const [form, setForm] = useState<AccountForm | null>(null);
  const [value, setValue] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState<{ text: string; failed: boolean } | null>(null);

  const open = (next: AccountForm | null) => {
    setForm(next);
    setValue("");
    setUsername(user.username);
    setEmail(user.email ?? "");
    setNotice(null);
  };

  const run = async (action: UserAction, done: string, input?: UserActionInput) => {
    setNotice(null);
    const problem = await onAction(action, input);
    setNotice({ text: problem ?? done, failed: Boolean(problem) });
    if (!problem) {
      setForm(null);
      setValue("");
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (form === "details") void run("details", "Details saved", { username: username.trim(), email: email.trim() });
    if (form === "password") void run("password", "Password changed. The user must sign in again.", { value });
    if (form === "pin") void run("pin", "PIN saved", { value });
  };

  return (
    <section className="um-form" aria-label={`Account actions for ${user.username}`}>
      <div className="sm-script-group-head">
        <strong>Account</strong>
        <span className="sm-script-count">
          {user.signedIn ? "Signed in" : "Signed out"} · {user.hasPin ? "PIN set" : "No PIN"}
          {user.locked ? " · Locked" : ""}
        </span>
      </div>
      <div className="um-buttons">
        <button type="button" className="sm-ghost" aria-expanded={form === "details"} disabled={saving} onClick={() => open(form === "details" ? null : "details")}>
          <Icon.Edit /> Edit details
        </button>
        <button type="button" className="sm-ghost" aria-expanded={form === "password"} disabled={saving} onClick={() => open(form === "password" ? null : "password")}>
          <Icon.Settings /> Change password
        </button>
        <button type="button" className="sm-ghost" aria-expanded={form === "pin"} disabled={saving} onClick={() => open(form === "pin" ? null : "pin")}>
          <Icon.Lock /> {user.hasPin ? "Change PIN" : "Set PIN"}
        </button>
        {user.hasPin ? (
          <button type="button" className="sm-ghost" disabled={saving} onClick={() => void run("removePin", "PIN removed")}>
            <Icon.Close /> Remove PIN
          </button>
        ) : null}
        {user.locked ? (
          <button type="button" className="sm-ghost" disabled={saving} onClick={() => void run("unlock", "Terminal unlocked")}>
            <Icon.Eye /> Unlock terminal
          </button>
        ) : null}
        {user.signedIn ? (
          <button type="button" className="sm-ghost" disabled={saving} onClick={() => void run("signOut", "Signed out on every device")}>
            <Icon.LogOut /> Sign out everywhere
          </button>
        ) : null}
      </div>
      {form ? (
        <form className="um-inline-form" onSubmit={submit}>
          {form === "details" ? (
            <div className="um-fields">
              <label className="login-field">
                <span>Username</span>
                <input autoComplete="off" autoFocus required minLength={3} maxLength={32} value={username} onChange={(event) => setUsername(event.target.value)} />
              </label>
              <label className="login-field">
                <span>Email (optional)</span>
                <input type="email" autoComplete="off" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
              </label>
            </div>
          ) : (
            <SecretField
              key={form}
              kind={form}
              label={form === "password" ? "New password (at least 8 characters)" : "New 6-digit PIN"}
              value={value}
              onChange={setValue}
              disabled={saving}
              autoFocus
            />
          )}
          <div className="um-actions">
            <button type="button" className="sm-ghost" disabled={saving} onClick={() => open(null)}>
              Cancel
            </button>
            <button type="submit" className="sm-save" disabled={saving}>
              {form === "details" ? "Save details" : form === "password" ? "Save password" : "Save PIN"}
            </button>
          </div>
        </form>
      ) : null}
      {notice ? (
        <p className={notice.failed ? "login-error" : "profile-saved"} role={notice.failed ? "alert" : "status"}>
          {notice.text}
        </p>
      ) : null}
    </section>
  );
}
