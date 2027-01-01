"use client";

import { formatSlippageSelection } from "@/lib/exchange/slippage";
import type { PublicExchangeAccount } from "@/lib/exchange/types";

export default function AccountItem({
  account,
  onUse,
  onEdit,
  onDelete,
}: {
  account: PublicExchangeAccount;
  onUse: (account: PublicExchangeAccount) => void;
  onEdit: (account: PublicExchangeAccount) => void;
  onDelete: (account: PublicExchangeAccount) => void;
}) {
  return (
    <div className={`account-card ${account.active ? "is-active" : ""}`}>
      <div className="account-card-copy">
        <div className="account-card-title">
          <strong>{account.name}</strong>
          {account.active && <em>Default</em>}
        </div>
        <span>
          Token {account.tokenHint}
          <i aria-hidden="true">·</i>
          {formatSlippageSelection(account.slippagePips, account.slippageUnit ?? "pips")}
        </span>
      </div>
      <div className="account-card-actions">
        {!account.active && (
          <button type="button" className="ui-button chip" onClick={() => onUse(account)}>
            Use live
          </button>
        )}
        <button type="button" className="ui-button chip" onClick={() => onEdit(account)}>
          Edit
        </button>
        <button type="button" className="ui-button chip is-quiet-action" onClick={() => onDelete(account)}>
          Delete
        </button>
      </div>
    </div>
  );
}
