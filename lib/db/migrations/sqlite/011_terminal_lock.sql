-- Terminal PIN lock. pin_hash is a scrypt hash; locked_at is the lock start time in ms.
ALTER TABLE users ADD COLUMN pin_hash TEXT;
ALTER TABLE users ADD COLUMN locked_at INTEGER;
