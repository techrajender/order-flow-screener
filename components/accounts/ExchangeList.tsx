"use client";

import AccountPager from "@/components/accounts/AccountPager";
import ExchangeCard from "@/components/accounts/ExchangeCard";
import PaperExchangeCard from "@/components/accounts/PaperExchangeCard";
import { EXCHANGE_PAGE_SIZE } from "@/components/accounts/types";
import { pageCount, pageSlice } from "@/components/accounts/pagination";
import { Icon } from "@/components/ui/Icons";
import { Button, Segmented } from "@/components/ui/Primitives";
import type { ExchangeConnection, PublicExchangeAccount } from "@/lib/exchange/types";

export default function ExchangeList({
  exchanges,
  accounts,
  accountsByExchange,
  page,
  onPage,
  onAddExchange,
  onAddAccount,
  onRemoveExchange,
  onUseAccount,
  onUsePaper,
  onEditAccount,
  onDeleteAccount,
}: {
  exchanges: ExchangeConnection[];
  accounts: PublicExchangeAccount[];
  accountsByExchange: Map<string, PublicExchangeAccount[]>;
  page: number;
  onPage: (page: number) => void;
  onAddExchange: () => void;
  onAddAccount: (exchange: ExchangeConnection) => void;
  onRemoveExchange: (exchange: ExchangeConnection) => void;
  onUseAccount: (account: PublicExchangeAccount) => void;
  onUsePaper: () => void;
  onEditAccount: (account: PublicExchangeAccount) => void;
  onDeleteAccount: (account: PublicExchangeAccount) => void;
}) {
  const currentPage = Math.min(page, pageCount(exchanges.length, EXCHANGE_PAGE_SIZE));
  const visibleExchanges = pageSlice(exchanges, currentPage, EXCHANGE_PAGE_SIZE);
  const defaultAccount = accounts.find((account) => account.active) ?? null;
  const liveAccount = defaultAccount ?? accounts[0] ?? null;
  const mode = defaultAccount ? "live" : "paper";

  return (
    <section className="account-list">
      <div className="account-default-banner">
        <em>Default</em>
        <div>
          <strong>{defaultAccount ? defaultAccount.name : "Paper"}</strong>
          <span>
            {defaultAccount
              ? "Live trades go through this account"
              : "Paper trades stay local and do not call an exchange"}
          </span>
        </div>
        <Segmented
          size="xs"
          value={mode}
          options={[
            { value: "paper", label: "Paper" },
            {
              value: "live",
              label: "Live",
              disabled: !liveAccount,
              title: liveAccount ? `Trade through ${liveAccount.name}` : "Add an account to trade live",
            },
          ]}
          onChange={(next) => {
            if (next === "paper") onUsePaper();
            else if (liveAccount) onUseAccount(liveAccount);
          }}
          ariaLabel="Default trading mode"
        />
      </div>

      <PaperExchangeCard active={!defaultAccount} />

      <div className="account-list-head">
        <h3>Exchanges</h3>
        <div className="account-list-counts">
          <span>
            {exchanges.length} exchange{exchanges.length === 1 ? "" : "s"}
          </span>
          <span>
            {accounts.length} account{accounts.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      {exchanges.length === 0 && (
        <div className="account-empty">
          <strong>No exchange yet</strong>
          <p className="account-hint">Paper is the default. Add a venue when you want live orders.</p>
          <Button className="is-primary" onClick={onAddExchange}>
            <Icon.Plus />
            Add exchange
          </Button>
        </div>
      )}

      {visibleExchanges.map((exchange) => (
        <ExchangeCard
          key={exchange.id}
          exchange={exchange}
          accounts={accountsByExchange.get(exchange.id) ?? []}
          onAddAccount={onAddAccount}
          onRemove={onRemoveExchange}
          onUseAccount={onUseAccount}
          onEditAccount={onEditAccount}
          onDeleteAccount={onDeleteAccount}
        />
      ))}

      {exchanges.length > 0 && (
        <button type="button" className="exchange-add-row" onClick={onAddExchange}>
          <Icon.Plus />
          Add exchange
        </button>
      )}

      <AccountPager
        page={currentPage}
        total={exchanges.length}
        size={EXCHANGE_PAGE_SIZE}
        label="Exchanges"
        onPage={onPage}
      />
    </section>
  );
}
