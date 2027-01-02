-- Strategy tickets keep whether they were opened by the algo and which strategy fired.
ALTER TABLE orders ADD COLUMN algo INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN strategy_id TEXT;
ALTER TABLE orders ADD COLUMN strategy_label TEXT;
