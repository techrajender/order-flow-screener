-- Slippage can be stored in pips or points.
ALTER TABLE exchange_accounts ADD COLUMN slippage_unit TEXT NOT NULL DEFAULT 'pips';
