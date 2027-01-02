-- Scope trading data and settings to the signed-in user.
ALTER TABLE orders ADD COLUMN user_id TEXT;
ALTER TABLE price_alerts ADD COLUMN user_id TEXT;
ALTER TABLE order_events ADD COLUMN user_id TEXT;
ALTER TABLE exchanges ADD COLUMN user_id TEXT;
ALTER TABLE exchange_accounts ADD COLUMN user_id TEXT;
ALTER TABLE exchange_order_links ADD COLUMN user_id TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders (user_id);
CREATE INDEX IF NOT EXISTS idx_price_alerts_user_id ON price_alerts (user_id);
CREATE INDEX IF NOT EXISTS idx_order_events_user_id ON order_events (user_id);
CREATE INDEX IF NOT EXISTS idx_exchanges_user_id ON exchanges (user_id);
CREATE INDEX IF NOT EXISTS idx_exchange_accounts_user_id ON exchange_accounts (user_id);
CREATE INDEX IF NOT EXISTS idx_exchange_order_links_user_id ON exchange_order_links (user_id);

CREATE TABLE IF NOT EXISTS order_settings_user (
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);

INSERT OR IGNORE INTO order_settings_user (user_id, key, value)
SELECT COALESCE((SELECT id FROM users WHERE role = 'superadmin' ORDER BY created_at ASC LIMIT 1), ''), key, value
FROM order_settings;

DROP TABLE order_settings;
ALTER TABLE order_settings_user RENAME TO order_settings;

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id TEXT PRIMARY KEY,
  ui TEXT NOT NULL DEFAULT '{}',
  layouts TEXT NOT NULL DEFAULT '{}',
  alerts TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL
);

UPDATE orders SET user_id = (SELECT id FROM users WHERE role = 'superadmin' ORDER BY created_at ASC LIMIT 1)
WHERE user_id IS NULL OR user_id = '';
UPDATE price_alerts SET user_id = (SELECT id FROM users WHERE role = 'superadmin' ORDER BY created_at ASC LIMIT 1)
WHERE user_id IS NULL OR user_id = '';
UPDATE order_events SET user_id = (SELECT id FROM users WHERE role = 'superadmin' ORDER BY created_at ASC LIMIT 1)
WHERE user_id IS NULL OR user_id = '';
UPDATE exchanges SET user_id = (SELECT id FROM users WHERE role = 'superadmin' ORDER BY created_at ASC LIMIT 1)
WHERE user_id IS NULL OR user_id = '';
UPDATE exchange_accounts SET user_id = (SELECT id FROM users WHERE role = 'superadmin' ORDER BY created_at ASC LIMIT 1)
WHERE user_id IS NULL OR user_id = '';
UPDATE exchange_order_links SET user_id = (SELECT id FROM users WHERE role = 'superadmin' ORDER BY created_at ASC LIMIT 1)
WHERE user_id IS NULL OR user_id = '';
