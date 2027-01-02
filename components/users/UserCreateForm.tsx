"use client";

import { useState, type FormEvent } from "react";
import { StrategySection } from "@/components/strategy/StrategySection";
import { ALL_STRATEGY_IDS } from "@/lib/auth/strategyAccess";
import { SecretField } from "./SecretField";
import { UserStrategyPicker } from "./UserStrategyPicker";

export function UserCreateForm({
  onCreate,
  onCancel,
}: {
  onCreate: (input: { username: string; email: string; password: string; strategies: string[] }) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [strategies, setStrategies] = useState<string[]>(ALL_STRATEGY_IDS);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setPending(true);
    const problem = await onCreate({ username: username.trim(), email: email.trim(), password, strategies });
    setPending(false);
    if (problem) setError(problem);
  };

  return (
    <StrategySection icon="Plus" title="New user" meta="They sign in with this username and password">
      <form className="um-form" onSubmit={submit}>
        <div className="um-fields">
          <label className="login-field">
            <span>Username</span>
            <input autoComplete="off" autoFocus required minLength={3} maxLength={32} value={username} onChange={(event) => setUsername(event.target.value)} />
          </label>
          <label className="login-field">
            <span>Email (optional)</span>
            <input type="email" autoComplete="off" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <SecretField kind="password" label="Password (at least 8 characters)" value={password} onChange={setPassword} disabled={pending} />
        </div>
        <UserStrategyPicker owner={username.trim() || "the new user"} value={strategies} disabled={pending} onChange={setStrategies} />
        {error ? (
          <p className="login-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="um-actions">
          <button type="button" className="sm-ghost" onClick={onCancel} disabled={pending}>
            Cancel
          </button>
          <button type="submit" className="sm-save" disabled={pending}>
            {pending ? "Creating…" : "Create user"}
          </button>
        </div>
      </form>
    </StrategySection>
  );
}
