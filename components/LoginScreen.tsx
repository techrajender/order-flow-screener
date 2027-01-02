"use client";

import { FormEvent, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Wordmark } from "@/components/Logo";
import { applyTheme, type Theme } from "@/lib/theme";
import { clearRememberedLogin, loadRememberedLogin, saveRememberedLogin } from "@/lib/auth/rememberedLogin";

function safeNext(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/login")) return "/";
  return value;
}

export default function LoginScreen() {
  const searchParams = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("oft-ui-preferences");
      const theme = raw ? (JSON.parse(raw)?.state?.theme as Theme | undefined) : undefined;
      applyTheme(theme ?? "dark");
    } catch {
      applyTheme("dark");
    }

    void loadRememberedLogin().then((saved) => {
      if (!saved) return;
      setUsername(saved.username);
      setPassword(saved.password);
      setRemember(true);
    });
  }, []);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(body.error || "Could not sign in");
        return;
      }
      if (remember) await saveRememberedLogin(username.trim(), password);
      else await clearRememberedLogin();
      window.location.href = safeNext(searchParams.get("next"));
    } catch {
      setError("Could not sign in");
    } finally {
      setPending(false);
    }
  };

  return (
    <main className="login-screen">
      <form className="login-card" onSubmit={onSubmit}>
        <div className="login-brand">
          <Wordmark size={32} />
        </div>
        <h1>Sign in</h1>
        <p className="login-copy">Use your rapoX account to open the terminal.</p>
        <label className="login-field">
          <span>Username</span>
          <input
            name="username"
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoFocus
          />
        </label>
        <label className="login-field">
          <span>Password</span>
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <label className="login-remember">
          <input
            type="checkbox"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
          />
          <span>Remember me</span>
        </label>
        {error ? <p className="login-error" role="alert">{error}</p> : null}
        <button className="ui-button is-primary login-submit" type="submit" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
