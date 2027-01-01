-- Core paper-order ledger. Open, closed, and cancelled tickets share one table.
CREATE TABLE IF NOT EXISTS orders (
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
  status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'closed', 'cancelled')),
  created_at INTEGER NOT NULL,
  close_price REAL,
  close_reason TEXT,
  closed_at INTEGER,
  pnl REAL
);

CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);
CREATE INDEX IF NOT EXISTS idx_orders_symbol ON orders (symbol);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders (created_at);

CREATE TABLE IF NOT EXISTS price_alerts (
  id TEXT PRIMARY KEY,
  symbol TEXT NOT NULL,
  price REAL NOT NULL,
  created_at INTEGER NOT NULL,
  triggered_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_price_alerts_symbol ON price_alerts (symbol);

CREATE TABLE IF NOT EXISTS order_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
