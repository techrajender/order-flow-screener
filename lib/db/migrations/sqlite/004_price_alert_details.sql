-- Optional note, on/off switch, and above/below direction for price alerts.
ALTER TABLE price_alerts ADD COLUMN note TEXT;
ALTER TABLE price_alerts ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE price_alerts ADD COLUMN direction TEXT;
