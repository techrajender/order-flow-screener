-- Extra ticket details captured at placement and fill.
ALTER TABLE orders ADD COLUMN updated_at INTEGER;
ALTER TABLE orders ADD COLUMN filled_at INTEGER;
ALTER TABLE orders ADD COLUMN contract_size REAL;
ALTER TABLE orders ADD COLUMN margin REAL;
ALTER TABLE orders ADD COLUMN placed_bid REAL;
ALTER TABLE orders ADD COLUMN placed_ask REAL;
ALTER TABLE orders ADD COLUMN placed_last REAL;
