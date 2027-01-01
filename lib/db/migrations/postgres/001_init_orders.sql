-- Core paper-order ledger. Open, closed, and cancelled tickets share one table.
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  symbol TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('buy', 'sell')),
  kind TEXT NOT NULL CHECK (kind IN ('market', 'pending')),
  order_type_label TEXT NOT NULL,
  entry_price DOUBLE PRECISION NOT NULL,
  qty DOUBLE PRECISION NOT NULL,
  tp_price DOUBLE PRECISION,
  sl_price DOUBLE PRECISION,
  leverage DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'closed', 'cancelled')),
  created_at BIGINT NOT NULL,
  close_price DOUBLE PRECISION,
  close_reason TEXT,
  closed_at BIGINT,
  pnl DOUBLE PRECISION
);

CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);
CREATE INDEX IF NOT EXISTS idx_orders_symbol ON orders (symbol);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders (created_at);

CREATE TABLE IF NOT EXISTS price_alerts (
  id TEXT PRIMARY KEY,
  symbol TEXT NOT NULL,
  price DOUBLE PRECISION NOT NULL,
  created_at BIGINT NOT NULL,
  triggered_at BIGINT
);

CREATE INDEX IF NOT EXISTS idx_price_alerts_symbol ON price_alerts (symbol);

CREATE TABLE IF NOT EXISTS order_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
