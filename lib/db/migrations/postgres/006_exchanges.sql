-- User-added exchanges. Accounts belong to one exchange.
CREATE TABLE IF NOT EXISTS exchanges (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  name TEXT NOT NULL,
  base_url TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

ALTER TABLE exchange_accounts ADD COLUMN IF NOT EXISTS exchange_id TEXT;

CREATE INDEX IF NOT EXISTS idx_exchange_accounts_exchange ON exchange_accounts (exchange_id);
