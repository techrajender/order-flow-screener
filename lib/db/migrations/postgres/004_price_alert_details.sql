-- Optional note, on/off switch, and above/below direction for price alerts.
ALTER TABLE price_alerts ADD COLUMN IF NOT EXISTS note TEXT;
ALTER TABLE price_alerts ADD COLUMN IF NOT EXISTS enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE price_alerts ADD COLUMN IF NOT EXISTS direction TEXT;
