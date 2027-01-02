"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import AccountPager from "@/components/accounts/AccountPager";
import { Icon } from "@/components/ui/Icons";
import { StrategyStat, StrategyTile } from "@/components/strategy/StrategySection";
import { USERS_PAGE_SIZE, type ManagedUser, type ManagedUserPage, type UserAction, type UserActionInput } from "@/lib/auth/managedUser";
import { UserCreateForm } from "./UserCreateForm";
import { UserRow } from "./UserRow";
import "@/components/accounts/AccountDrawer.css";
import "@/components/strategy/StrategyManager.css";
import "./UserManager.css";

const SEARCH_DELAY_MS = 250;

async function request<T>(url: string, init?: RequestInit): Promise<{ data?: T; error?: string }> {
  try {
    const response = await fetch(url, { cache: "no-store", headers: { "content-type": "application/json" }, ...init });
    const body = (await response.json()) as T & { error?: string };
    return response.ok ? { data: body } : { error: body.error || "Something went wrong. Try again." };
  } catch {
    return { error: "Could not reach the server. Try again." };
  }
}

const userUrl = (id: string) => `/api/admin/users/${encodeURIComponent(id)}`;

export default function UserManager({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<ManagedUserPage | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const loadId = useRef(0);

  const load = useCallback(async () => {
    const id = ++loadId.current;
    const params = new URLSearchParams({ page: String(page), search: query });
    const { data, error: problem } = await request<ManagedUserPage>(`/api/admin/users?${params}`);
    // A newer page or search may have been asked for meanwhile.
    if (id !== loadId.current) return;
    if (data) {
      setList(data);
      setPage(data.page);
    }
    setError(problem ?? "");
  }, [page, query]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const create = async (input: { username: string; email: string; password: string; strategies: string[] }) => {
    const { data, error: problem } = await request<{ user: ManagedUser }>("/api/admin/users", {
      method: "POST",
      body: JSON.stringify(input),
    });
    if (!data) return problem ?? "Could not create the user";
    setAdding(false);
    await load();
    return null;
  };

  /** Save a change to one user, then refresh the page and totals. Resolves to an error message or null. */
  const change = async (id: string, url: string, init: RequestInit) => {
    setSavingId(id);
    const { error: problem } = await request<unknown>(url, init);
    if (!problem) await load();
    setSavingId(null);
    return problem ?? null;
  };

  const assign = async (id: string, strategies: string[]) =>
    setError((await change(id, `${userUrl(id)}/strategies`, { method: "PUT", body: JSON.stringify({ strategies }) })) ?? "");

  const act = (id: string, action: UserAction, input?: UserActionInput) =>
    change(id, userUrl(id), { method: "PATCH", body: JSON.stringify({ action, ...input }) });

  const counts = list?.counts;

  return createPortal(
    <div className="sm-root">
      <div className="um-backdrop" role="presentation" onMouseDown={onClose} />
      <div className="sm-shell um-shell" role="dialog" aria-modal="true" aria-labelledby="user-manager-title">
        <header className="sm-header">
          <div className="sm-header-top">
            <div className="sm-brand">
              <StrategyTile icon="Account" tone="accent" />
              <div className="sm-text">
                <strong id="user-manager-title">User Management</strong>
                <span className="sm-meta">Accounts, sign-in access and assigned strategies</span>
              </div>
            </div>
            <div className="sm-header-tools">
              <button type="button" className="sm-add" onClick={() => setAdding(true)} disabled={adding}>
                <Icon.Plus /> Add User
              </button>
              <button type="button" className="sm-icon-btn" aria-label="Close user management" onClick={onClose}>
                <Icon.Close />
              </button>
            </div>
          </div>
          <div className="sm-bar um-stats">
            <StrategyStat icon="Account" value={counts?.users ?? "—"} label="Users" />
            <StrategyStat icon="Check" value={counts?.active ?? "—"} label="Active" />
            <StrategyStat icon="Pause" value={counts?.withoutStrategies ?? "—"} label="Without strategies" />
          </div>
        </header>
        <div className="um-body">
          {adding ? <UserCreateForm onCreate={create} onCancel={() => setAdding(false)} /> : null}
          <label className="um-search">
            <Icon.Search />
            <input type="search" aria-label="Search users" placeholder="Search by username or email" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          {error ? (
            <p className="login-error" role="alert">
              {error}
            </p>
          ) : null}
          {list === null && !error ? <p className="sm-meta">Loading users…</p> : null}
          {list?.users.length ? (
            <div className="um-table">
              <div className="um-row um-head" aria-hidden="true">
                <span>User</span>
                <span>Strategies</span>
                <span>Created</span>
                <span>Status</span>
                <span>Actions</span>
              </div>
              <ul>
                {list.users.map((user) => (
                  <UserRow
                    key={user.id}
                    user={user}
                    saving={savingId === user.id}
                    onStrategies={(strategies) => void assign(user.id, strategies)}
                    onAction={(action, input) => act(user.id, action, input)}
                    onDelete={() => change(user.id, userUrl(user.id), { method: "DELETE" })}
                  />
                ))}
              </ul>
            </div>
          ) : null}
          {list && !list.users.length ? <p className="sm-script-empty">No users match that search.</p> : null}
          {list ? <AccountPager page={list.page} total={list.total} size={USERS_PAGE_SIZE} onPage={setPage} label="User pages" /> : null}
        </div>
      </div>
    </div>,
    document.body
  );
}
