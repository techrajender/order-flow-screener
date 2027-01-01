"use client";

import { Icon } from "@/components/ui/Icons";
import { Button } from "@/components/ui/Primitives";
import type { DrawerView } from "@/components/accounts/types";

const TITLES: Record<DrawerView, { title: string; hint: string }> = {
  list: { title: "Accounts", hint: "Trades go through the default account" },
  "add-exchange": { title: "Add exchange", hint: "Pick a venue, then set the connection" },
  "add-account": { title: "Add account", hint: "Save the token and slippage for this exchange" },
  "edit-account": { title: "Edit account", hint: "Update slippage or make this the default" },
};

export default function AccountDrawerHeader({
  view,
  onAddExchange,
  onClose,
}: {
  view: DrawerView;
  onAddExchange: () => void;
  onClose: () => void;
}) {
  const copy = TITLES[view];
  return (
    <header className="account-drawer-header">
      <div>
        <strong>{copy.title}</strong>
        <span>{copy.hint}</span>
      </div>
      <div className="account-header-actions">
        {view === "list" && (
          <Button className="chip account-add-btn" data-hint="Add exchange" aria-label="Add exchange" onClick={onAddExchange}>
            <Icon.Plus />
            Exchange
          </Button>
        )}
        <button type="button" className="order-icon-btn" aria-label="Close accounts" onClick={onClose}>
          <Icon.Close />
        </button>
      </div>
    </header>
  );
}
