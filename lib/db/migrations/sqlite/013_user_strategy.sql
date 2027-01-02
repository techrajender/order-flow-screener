-- Per-user SMC strategy settings.
ALTER TABLE user_preferences ADD COLUMN strategy TEXT NOT NULL DEFAULT '{}';
