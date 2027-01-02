"use client";

import AccountItem from "@/components/accounts/AccountItem";
import { getExchangeProvider } from "@/lib/exchange/providers";
import type { ExchangeConnection, PublicExchangeAccount } from "@/lib/exchange/types";

export default function ExchangeCard({
  exchange,
  accounts,
  onAddAccount,
  onRemove,
  onUseAccount,
  onEditAccount,
  onDeleteAccount,
}: {
  exchange: ExchangeConnection;
  accounts: PublicExchangeAccount[];
  onAddAccount: (exchange: ExchangeConnection) => void;
  onRemove: (exchange: ExchangeConnection) => void;
  onUseAccount: (account: PublicExchangeAccount) => void;
  onEditAccount: (account: PublicExchangeAccount) => void;
  onDeleteAccount: (account: PublicExchangeAccount) => void;
}) {
  const provider = getExchangeProvider(exchange.provider);
  const live = Boolean(provider?.live);
  const hasDefault = accounts.some((account) => account.active);

  return (
    <article className={`exchange-card ${hasDefault ? "has-default" : ""}`}>
      <div className="exchange-card-head">
        <div className="exchange-mark" aria-hidden="true">
          {exchange.name.slice(0, 1).toUpperCase()}
        </div>
        <div className="exchange-card-copy">
          <div className="exchange-card-title">
            <strong>{exchange.name}</strong>
            <em className={live ? "is-live" : "is-pending"}>{live ? "Live" : "Adapter pending"}</em>
          </div>
          <span className="exchange-card-meta">
            {provider?.label ?? exchange.provider}
            <i aria-hidden="true">·</i>
            <span className="exchange-card-url" title={exchange.baseUrl}>
              {exchange.baseUrl}
            </span>
          </span>
        </div>
        <div className="account-card-actions">
          <button type="button" className="ui-button chip is-primary-action" onClick={() => onAddAccount(exchange)}>
            + Account
          </button>
          <button type="button" className="ui-button chip is-quiet-action" onClick={() => onRemove(exchange)}>
            Remove
          </button>
        </div>
      </div>

      <div className="exchange-accounts">
        <div className="exchange-accounts-head">
          <span>Accounts</span>
          <em>{accounts.length}</em>
        </div>
        <div className="account-item-list">
          {accounts.length === 0 && (
            <button type="button" className="account-empty-row" onClick={() => onAddAccount(exchange)}>
              No account on this exchange yet. Add one to trade from here.
            </button>
          )}
          {accounts.map((account) => (
            <AccountItem
              key={account.id}
              account={account}
              onUse={onUseAccount}
              onEdit={onEditAccount}
              onDelete={onDeleteAccount}
            />
          ))}
        </div>
      </div>
    </article>
  );
}
