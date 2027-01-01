-- Ticket status: pending, filled, open, closed, cancelled. Legacy `active` becomes `open`.
CREATE TABLE orders_status_mig (
  id TEXT PRIMARY KEY,
  symbol TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('buy', 'sell')),
  kind TEXT NOT NULL CHECK (kind IN ('market', 'pending')),
  order_type_label TEXT NOT NULL,
  entry_price REAL NOT NULL,
  qty REAL NOT NULL,
  tp_price REAL,
  sl_price REAL,
  leverage REAL NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'filled', 'open', 'active', 'closed', 'cancelled')),
  created_at INTEGER NOT NULL,
  close_price REAL,
  close_reason TEXT,
  closed_at INTEGER,
  pnl REAL,
  updated_at INTEGER,
  filled_at INTEGER,
  contract_size REAL,
  margin REAL,
  placed_bid REAL,
  placed_ask REAL,
  placed_last REAL,
  account_id TEXT,
  remote_order_id TEXT
);

INSERT INTO orders_status_mig (
  id, symbol, side, kind, order_type_label, entry_price, qty, tp_price, sl_price, leverage, status,
  created_at, close_price, close_reason, closed_at, pnl, updated_at, filled_at, contract_size, margin,
  placed_bid, placed_ask, placed_last, account_id, remote_order_id
)
SELECT
  id, symbol, side, kind, order_type_label, entry_price, qty, tp_price, sl_price, leverage,
  CASE WHEN status = 'active' THEN 'open' ELSE status END,
  created_at, close_price, close_reason, closed_at, pnl, updated_at, filled_at, contract_size, margin,
  placed_bid, placed_ask, placed_last, account_id, remote_order_id
FROM orders;

DROP TABLE orders;
ALTER TABLE orders_status_mig RENAME TO orders;

CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);
CREATE INDEX IF NOT EXISTS idx_orders_symbol ON orders (symbol);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders (created_at);
