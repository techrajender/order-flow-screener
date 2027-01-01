-- Live tickets keep the account and exchange order id used for later modify and close.
ALTER TABLE orders ADD COLUMN account_id TEXT;
ALTER TABLE orders ADD COLUMN remote_order_id TEXT;
