-- Per-user SMC strategy settings.
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS strategy TEXT NOT NULL DEFAULT '{}';
