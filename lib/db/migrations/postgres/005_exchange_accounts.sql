-- Exchange trading accounts: URL, token, fingerprint, and slippage.
CREATE TABLE IF NOT EXISTS exchange_accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  provider TEXT NOT NULL,
  base_url TEXT NOT NULL,
  token TEXT NOT NULL,
  fingerprint TEXT,
  account_ref TEXT,
  slippage_pips DOUBLE PRECISION NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_exchange_accounts_active ON exchange_accounts (active);

CREATE TABLE IF NOT EXISTS exchange_order_links (
  local_order_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  remote_order_id TEXT NOT NULL,
  created_at BIGINT NOT NULL
);
