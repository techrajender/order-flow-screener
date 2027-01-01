-- Slippage can be stored in pips or points.
ALTER TABLE exchange_accounts ADD COLUMN IF NOT EXISTS slippage_unit TEXT NOT NULL DEFAULT 'pips';
