"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icons";
import { StrategyToggle } from "@/components/strategy/StrategyToggle";
import type { ManagedUser, UserAction, UserActionInput } from "@/lib/auth/managedUser";
import { ALL_STRATEGY_IDS } from "@/lib/auth/strategyAccess";
import { UserAccountActions } from "./UserAccountActions";
import { UserStrategyPicker } from "./UserStrategyPicker";

/** One user in the list. Edit and delete open below the row. */
export function UserRow({
  user,
  saving,
  onStrategies,
  onAction,
  onDelete,
}: {
  user: ManagedUser;
  saving: boolean;
  onStrategies: (strategies: string[]) => void;
  /** Resolves to an error message, or null when it worked. */
  onAction: (action: UserAction, input?: UserActionInput) => Promise<string | null>;
  onDelete: () => Promise<string | null>;
}) {
  const [panel, setPanel] = useState<"edit" | "delete" | null>(null);
  const [error, setError] = useState("");
  const admin = user.role === "superadmin";
  const created = user.createdAt ? new Date(user.createdAt).toLocaleDateString() : "—";
  const show = (next: "edit" | "delete") => {
    setError("");
    setPanel((current) => (current === next ? null : next));
  };
  const run = async (task: Promise<string | null>) => setError((await task) ?? "");

  return (
    <li className={`um-item ${user.active ? "" : "is-inactive"}`}>
      <div className="um-row">
        <div className="um-who">
          <span className={`sm-tile ${admin ? "is-accent" : ""}`} aria-hidden="true">
            {user.username.slice(0, 1).toUpperCase()}
          </span>
          <div className="sm-text">
            <strong title={user.username}>{user.username}</strong>
            <span className="sm-meta" title={user.email ?? undefined}>
              {admin ? "Super admin" : user.signedIn ? "Signed in" : "Signed out"}
              {user.email ? ` · ${user.email}` : ""}
            </span>
          </div>
        </div>
        <span className="um-strategy-count">
          {user.strategies.length} / {ALL_STRATEGY_IDS.length}
          <span className="um-only-narrow"> strategies</span>
        </span>
        <span className="um-created">{created}</span>
        {admin ? (
          <span className="sm-badge is-on um-admin-status">Active</span>
        ) : (
          <>
            <div className="um-status">
              <StrategyToggle
                checked={user.active}
                disabled={saving}
                label={`${user.username} is active`}
                onChange={(next) => void run(onAction(next ? "activate" : "deactivate"))}
              />
              <span>{user.active ? "Active" : "Inactive"}</span>
            </div>
            <div className="um-row-actions">
              <button type="button" className="sm-icon-btn" aria-label={`Edit ${user.username}`} aria-expanded={panel === "edit"} onClick={() => show("edit")}>
                <Icon.Edit />
              </button>
              <button
                type="button"
                className="sm-icon-btn um-delete"
                aria-label={`Delete ${user.username}`}
                aria-expanded={panel === "delete"}
                onClick={() => show("delete")}
              >
                <Icon.Trash />
              </button>
            </div>
          </>
        )}
      </div>
      {error ? (
        <p className="login-error um-row-error" role="alert">
          {error}
        </p>
      ) : null}
      {panel === "edit" ? (
        <div className="um-panel">
          <UserAccountActions user={user} saving={saving} onAction={onAction} />
          <UserStrategyPicker owner={user.username} value={user.strategies} disabled={saving} onChange={onStrategies} />
        </div>
      ) : null}
      {panel === "delete" ? (
        <div className="um-panel" role="group" aria-label={`Delete ${user.username}`}>
          <div className="sm-text um-warning">
            <strong>Delete {user.username}?</strong>
            <span>
              This permanently removes their login, strategies, settings and saved exchange accounts. It does not close trades that are open on an
              exchange. To block sign-in but keep everything, turn the user off instead.
            </span>
          </div>
          <div className="um-actions">
            <button type="button" className="sm-ghost" disabled={saving} onClick={() => setPanel(null)}>
              Cancel
            </button>
            <button type="button" className="sm-ghost um-delete" disabled={saving} onClick={() => void run(onDelete())}>
              <Icon.Trash /> {saving ? "Deleting…" : "Delete user"}
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
}
