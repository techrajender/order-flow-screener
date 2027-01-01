"use client";

import type { AccountFormState, ExchangeProviderDef } from "@/components/accounts/types";
import { Button, Segmented } from "@/components/ui/Primitives";
import { formatSlippagePips, formatSlippageSelection } from "@/lib/exchange/slippage";
import type { ExchangeConnection } from "@/lib/exchange/types";

const SLIPPAGE_SHORTCUTS = [-10, -5, -1, 0, 1, 5, 10];
const SLIPPAGE_UNITS = [
  { value: "pips" as const, label: "Pips" },
  { value: "points" as const, label: "Points" },
];

export default function AccountForm({
  mode,
  exchange,
  provider,
  form,
  error,
  saving,
  onChange,
  onSave,
  onCancel,
}: {
  mode: "add-account" | "edit-account";
  exchange: ExchangeConnection | null;
  provider: ExchangeProviderDef | null;
  form: AccountFormState;
  error: string | null;
  saving: boolean;
  onChange: (form: AccountFormState) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const editing = mode === "edit-account";
  const slippage = Number(form.slippagePips);
  const selected = formatSlippageSelection(Number.isFinite(slippage) ? slippage : 0, form.slippageUnit);

  return (
    <section className="account-form account-form-card">
      <div className="account-form-hero">
        <div className="exchange-mark" aria-hidden="true">
          {(exchange?.name ?? "A").slice(0, 1).toUpperCase()}
        </div>
        <div>
          <h3>{editing ? "Edit account" : "Add account"}</h3>
          <p className="account-hint">
            {exchange ? `${exchange.name} · ${exchange.baseUrl}` : "Choose the account details for this exchange"}
          </p>
        </div>
      </div>

      <div className="account-form-grid">
        <label>
          Name
          <input value={form.name} onChange={(e) => onChange({ ...form, name: e.target.value })} />
        </label>
        {(provider?.fields ?? []).map((field) => (
          <label key={field.key} className={field.key === "token" ? "is-wide" : ""}>
            {field.label}
            <input
              type={field.type}
              value={form[field.key]}
              placeholder={
                field.key === "token" && editing ? "Leave blank to keep the saved token" : field.placeholder
              }
              onChange={(e) => onChange({ ...form, [field.key]: e.target.value })}
              autoComplete="off"
            />
          </label>
        ))}
      </div>

      <div className="account-slippage">
        <div className="account-slippage-head">
          <label htmlFor="account-slippage-input">Slippage</label>
          <Segmented
            size="xs"
            value={form.slippageUnit}
            options={SLIPPAGE_UNITS}
            onChange={(slippageUnit) => onChange({ ...form, slippageUnit })}
            ariaLabel="Slippage unit"
          />
        </div>
        <p className="account-slippage-selected" aria-live="polite">
          {selected}
        </p>
        <div className="account-slippage-row">
          <button
            type="button"
            className="ui-button"
            onClick={() => onChange({ ...form, slippagePips: String((Number.isFinite(slippage) ? slippage : 0) - 1) })}
            aria-label="Lower slippage"
          >
            −
          </button>
          <input
            id="account-slippage-input"
            type="number"
            step="1"
            value={form.slippagePips}
            onChange={(e) => onChange({ ...form, slippagePips: e.target.value })}
          />
          <button
            type="button"
            className="ui-button"
            onClick={() => onChange({ ...form, slippagePips: String((Number.isFinite(slippage) ? slippage : 0) + 1) })}
            aria-label="Raise slippage"
          >
            +
          </button>
        </div>
        <div className="account-slippage-shortcuts">
          {SLIPPAGE_SHORTCUTS.map((value) => (
            <button
              key={value}
              type="button"
              className={`ui-button chip ${slippage === value ? "is-active" : ""}`}
              onClick={() => onChange({ ...form, slippagePips: String(value) })}
            >
              {formatSlippagePips(value)}
            </button>
          ))}
        </div>
        <p className="account-hint">
          Place and modify use the current price with this slippage. Buy prices move up and sell prices move down when
          slippage is positive. One pip is ten points.
        </p>
      </div>

      <div className="account-default-toggle">
        <span>
          <strong>Make default</strong>
          {form.makeDefault
            ? "On. Live trades go through this account."
            : "Off. Paper stays local and does not call an exchange."}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={form.makeDefault}
          aria-label={form.makeDefault ? "Make default on" : "Make default off"}
          className={`order-switch ${form.makeDefault ? "is-on" : ""}`}
          onClick={() => onChange({ ...form, makeDefault: !form.makeDefault })}
        >
          <span />
        </button>
      </div>

      {error && <p className="account-error">{error}</p>}
      <div className="account-form-actions">
        <Button className="is-primary" disabled={saving} onClick={onSave}>
          {saving ? "Saving…" : editing ? "Save account" : "Add account"}
        </Button>
        <Button disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </section>
  );
}
