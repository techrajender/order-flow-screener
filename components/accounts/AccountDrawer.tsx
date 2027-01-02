"use client";

import { useEffect, useMemo, useState } from "react";
import AccountDrawerHeader from "@/components/accounts/AccountDrawerHeader";
import AccountForm from "@/components/accounts/AccountForm";
import AddExchangeForm from "@/components/accounts/AddExchangeForm";
import ExchangeList from "@/components/accounts/ExchangeList";
import { EMPTY_ACCOUNT_FORM, type AccountFormState, type DrawerView, type ExchangeProviderDef } from "@/components/accounts/types";
import { getExchangeProvider } from "@/lib/exchange/providers";
import type { ExchangeConnection, PublicExchangeAccount } from "@/lib/exchange/types";
import { refreshExchangeAccounts, useExchangeAccountStore } from "@/lib/store/exchangeAccountStore";
import "./AccountDrawer.css";

export default function AccountDrawer() {
  const open = useExchangeAccountStore((s) => s.drawerOpen);
  const setOpen = useExchangeAccountStore((s) => s.setDrawerOpen);
  const exchanges = useExchangeAccountStore((s) => s.exchanges);
  const accounts = useExchangeAccountStore((s) => s.accounts);
  const catalog = useExchangeAccountStore((s) => s.catalog);
  const [view, setView] = useState<DrawerView>("list");
  const [selectedProvider, setSelectedProvider] = useState<ExchangeProviderDef | null>(null);
  const [selectedExchangeId, setSelectedExchangeId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [exchangeName, setExchangeName] = useState("");
  const [exchangeUrl, setExchangeUrl] = useState("");
  const [form, setForm] = useState<AccountFormState>(EMPTY_ACCOUNT_FORM);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [exchangePage, setExchangePage] = useState(1);
  const [pendingRemove, setPendingRemove] = useState<ExchangeConnection | null>(null);
  const [removing, setRemoving] = useState(false);

  const selectedExchange = exchanges.find((exchange) => exchange.id === selectedExchangeId) ?? null;
  const selectedProviderDef = selectedExchange ? getExchangeProvider(selectedExchange.provider) : selectedProvider;

  useEffect(() => {
    void refreshExchangeAccounts().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!open) return;
    void refreshExchangeAccounts().catch(() => undefined);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (pendingRemove && !removing) {
        setPendingRemove(null);
        return;
      }
      if (view !== "list") {
        setView("list");
        setError(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, pendingRemove, removing, setOpen, view]);

  const accountsByExchange = useMemo(() => {
    const grouped = new Map<string, PublicExchangeAccount[]>();
    for (const account of accounts) {
      const key = account.exchangeId || account.provider;
      grouped.set(key, [...(grouped.get(key) ?? []), account]);
    }
    return grouped;
  }, [accounts]);

  if (!open) return null;

  const goList = () => {
    setView("list");
    setSelectedProvider(null);
    setSelectedExchangeId(null);
    setEditingId(null);
    setForm(EMPTY_ACCOUNT_FORM);
    setError(null);
  };

  const startAddExchange = () => {
    setView("add-exchange");
    setSelectedProvider(null);
    setExchangeName("");
    setExchangeUrl("");
    setError(null);
  };

  const pickProvider = (provider: ExchangeProviderDef) => {
    setSelectedProvider(provider);
    setExchangeName(provider.label);
    setExchangeUrl(provider.defaultUrl);
    setError(null);
  };

  const startAddAccount = (exchange: ExchangeConnection) => {
    setSelectedExchangeId(exchange.id);
    setEditingId(null);
    setForm({ ...EMPTY_ACCOUNT_FORM, name: `${exchange.name} account`, makeDefault: true });
    setView("add-account");
    setError(null);
  };

  const startEdit = (account: PublicExchangeAccount) => {
    setEditingId(account.id);
    setSelectedExchangeId(account.exchangeId);
    setForm({
      name: account.name,
      token: "",
      fingerprint: account.fingerprint ?? "",
      slippagePips: String(account.slippagePips),
      slippageUnit: account.slippageUnit ?? "pips",
      makeDefault: account.active,
    });
    setView("edit-account");
    setError(null);
  };

  const saveExchange = async () => {
    if (!selectedProvider) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/exchanges", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: selectedProvider.id,
          name: exchangeName,
          baseUrl: exchangeUrl,
        }),
      });
      const body = (await response.json()) as { error?: string; exchange?: ExchangeConnection };
      if (!response.ok) throw new Error(body.error || "Could not save the exchange");
      await refreshExchangeAccounts();
      if (body.exchange) startAddAccount(body.exchange);
      else goList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the exchange");
    } finally {
      setSaving(false);
    }
  };

  const saveAccount = async () => {
    if (!selectedExchange && view !== "edit-account") return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        exchangeId: selectedExchange?.id,
        name: form.name,
        baseUrl: selectedExchange?.baseUrl,
        token: form.token,
        fingerprint: form.fingerprint.trim() || null,
        slippagePips: Number(form.slippagePips),
        slippageUnit: form.slippageUnit,
        active: form.makeDefault,
      };
      const response = await fetch(editingId ? `/api/accounts/${editingId}` : "/api/accounts", {
        method: editingId ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error || "Could not save the account");
      await refreshExchangeAccounts();
      goList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the account");
    } finally {
      setSaving(false);
    }
  };

  const activate = async (account: PublicExchangeAccount) => {
    await fetch(`/api/accounts/${account.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        exchangeId: account.exchangeId,
        baseUrl: account.baseUrl,
        active: true,
        slippagePips: account.slippagePips,
        slippageUnit: account.slippageUnit ?? "pips",
      }),
    });
    await refreshExchangeAccounts();
  };

  const selectPaper = async () => {
    const active = accounts.find((account) => account.active);
    if (!active) return;
    const response = await fetch(`/api/accounts/${active.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        exchangeId: active.exchangeId,
        baseUrl: active.baseUrl,
        active: false,
        slippagePips: active.slippagePips,
        slippageUnit: active.slippageUnit ?? "pips",
      }),
    });
    if (!response.ok) {
      const body = (await response.json()) as { error?: string };
      setError(body.error || "Could not switch to Paper");
      return;
    }
    await refreshExchangeAccounts();
  };

  const removeAccount = async (account: PublicExchangeAccount) => {
    await fetch(`/api/accounts/${account.id}`, { method: "DELETE" });
    await refreshExchangeAccounts();
  };

  const removeExchange = async (exchange: ExchangeConnection) => {
    setRemoving(true);
    setError(null);
    try {
      const response = await fetch(`/api/exchanges/${exchange.id}`, { method: "DELETE" });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error || "Could not remove the exchange");
      await refreshExchangeAccounts();
      setPendingRemove(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove the exchange");
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="account-drawer-root">
      <div className="account-drawer-backdrop" aria-hidden="true" />
      <aside className="account-drawer" aria-label="Exchange accounts">
        <AccountDrawerHeader view={view} onAddExchange={startAddExchange} onClose={() => setOpen(false)} />
        <div className="account-drawer-body">
          {view === "list" && (
            <ExchangeList
              exchanges={exchanges}
              accounts={accounts}
              accountsByExchange={accountsByExchange}
              page={exchangePage}
              onPage={setExchangePage}
              onAddExchange={startAddExchange}
              onAddAccount={startAddAccount}
              onRemoveExchange={setPendingRemove}
              onUseAccount={(account) => void activate(account)}
              onUsePaper={() => void selectPaper()}
              onEditAccount={startEdit}
              onDeleteAccount={(account) => void removeAccount(account)}
            />
          )}
          {view === "add-exchange" && (
            <AddExchangeForm
              catalog={catalog}
              selectedProvider={selectedProvider}
              name={exchangeName}
              url={exchangeUrl}
              error={error}
              saving={saving}
              onPick={pickProvider}
              onName={setExchangeName}
              onUrl={setExchangeUrl}
              onSave={() => void saveExchange()}
              onCancel={goList}
            />
          )}
          {(view === "add-account" || view === "edit-account") && (
            <AccountForm
              mode={view}
              exchange={selectedExchange}
              provider={selectedProviderDef}
              form={form}
              error={error}
              saving={saving}
              onChange={setForm}
              onSave={() => void saveAccount()}
              onCancel={goList}
            />
          )}
          {error && view === "list" && <p className="account-error">{error}</p>}
        </div>
      </aside>
      {pendingRemove && (
        <div
          className="account-remove-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !removing) setPendingRemove(null);
          }}
        >
          <section className="account-remove-dialog" role="dialog" aria-modal="true" aria-labelledby="account-remove-title">
            <h2 id="account-remove-title">Remove {pendingRemove.name}?</h2>
            <p>This deletes the exchange and every account saved under it.</p>
            <div className="account-form-actions">
              <button type="button" className="ui-button" disabled={removing} onClick={() => setPendingRemove(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="ui-button is-primary"
                disabled={removing}
                onClick={() => void removeExchange(pendingRemove)}
              >
                {removing ? "Removing…" : "Remove"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
