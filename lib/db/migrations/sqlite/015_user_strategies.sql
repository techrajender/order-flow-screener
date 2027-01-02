-- Strategies a super admin has assigned to each user. Super admins always have every strategy.
CREATE TABLE IF NOT EXISTS user_strategies (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  strategy_id TEXT NOT NULL,
  assigned_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, strategy_id)
);

-- Users created before assignments existed keep the strategies they already had.
INSERT INTO user_strategies (user_id, strategy_id, assigned_at)
SELECT users.id, catalog.strategy_id, users.created_at
FROM users
CROSS JOIN (
  SELECT 'chochReversal' AS strategy_id
  UNION ALL SELECT 'obReversal'
  UNION ALL SELECT 'sweepReversal'
  UNION ALL SELECT 'bosContinuation'
  UNION ALL SELECT 'fvgRetracement'
  UNION ALL SELECT 'zoneRetest'
) AS catalog
WHERE users.role = 'user';
