"use client";

import type { ExchangeProviderDef } from "@/components/accounts/types";
import { Icon } from "@/components/ui/Icons";
import { Button } from "@/components/ui/Primitives";

export default function AddExchangeForm({
  catalog,
  selectedProvider,
  name,
  url,
  error,
  saving,
  onPick,
  onName,
  onUrl,
  onSave,
  onCancel,
}: {
  catalog: ExchangeProviderDef[];
  selectedProvider: ExchangeProviderDef | null;
  name: string;
  url: string;
  error: string | null;
  saving: boolean;
  onPick: (provider: ExchangeProviderDef) => void;
  onName: (value: string) => void;
  onUrl: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <section className="account-form exchange-add">
      <div className="exchange-add-intro">
        <h3>Add exchange</h3>
        <p className="account-hint">Choose a venue, then confirm the name and URL.</p>
      </div>

      <ol className="exchange-steps" aria-label="Add exchange steps">
        <li className={selectedProvider ? "is-done" : "is-current"}>
          <span>1</span>
          Venue
        </li>
        <li className={selectedProvider ? "is-current" : ""}>
          <span>2</span>
          Connection
        </li>
      </ol>

      <div className="exchange-catalog" role="listbox" aria-label="Exchange catalog">
        {catalog.map((provider) => {
          const selected = selectedProvider?.id === provider.id;
          return (
            <button
              key={provider.id}
              type="button"
              role="option"
              aria-selected={selected}
              className={`exchange-pick ${selected ? "is-selected" : ""}`}
              onClick={() => onPick(provider)}
            >
              <span className="exchange-mark" aria-hidden="true">
                {provider.label.slice(0, 1).toUpperCase()}
              </span>
              <span className="exchange-pick-copy">
                <span className="exchange-pick-title">
                  <strong>{provider.label}</strong>
                  <em className={provider.live ? "is-live" : "is-pending"}>{provider.live ? "Live" : "Saved"}</em>
                </span>
                <span>{provider.hint}</span>
              </span>
              {selected && (
                <span className="exchange-pick-check" aria-hidden="true">
                  <Icon.Check />
                </span>
              )}
            </button>
          );
        })}
      </div>

      {selectedProvider && (
        <div className="exchange-connect">
          <div className="exchange-connect-head">
            <h3>Connection</h3>
            <span>{selectedProvider.label}</span>
          </div>
          <div className="account-form-grid is-stack">
            <label>
              Name
              <input value={name} onChange={(e) => onName(e.target.value)} />
            </label>
            <label>
              URL
              <input
                value={url}
                placeholder={selectedProvider.defaultUrl || "https://"}
                onChange={(e) => onUrl(e.target.value)}
              />
            </label>
          </div>
          <p className="account-hint">
            {selectedProvider.defaultUrl
              ? `Default URL is ${selectedProvider.defaultUrl}. You can point this at another server.`
              : "Paste the exchange base URL. Accounts under this exchange reuse it."}
          </p>
        </div>
      )}

      {error && <p className="account-error">{error}</p>}
      <div className="account-form-actions">
        <Button className="is-primary" disabled={saving || !selectedProvider} onClick={onSave}>
          {saving ? "Saving…" : "Add exchange"}
        </Button>
        <Button disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </section>
  );
}
