const PREFIX = "rapox";

export const cacheKeys = {
  session: (tokenHash: string) => `${PREFIX}:session:${tokenHash}`,
  userRev: (userId: string) => `${PREFIX}:userrev:${userId}`,
  preferences: (userId: string) => `${PREFIX}:prefs:${userId}`,
  accounts: (userId: string) => `${PREFIX}:accounts:${userId}`,
  exchanges: (userId: string) => `${PREFIX}:exchanges:${userId}`,
  market: (venue: string, op: string, id: string) => `${PREFIX}:mkt:${venue}:${op}:${id}`,
  tickers: (market: string) => `${PREFIX}:mkt:tickers:${market}`,
  loginLimit: (ip: string, username: string) => `${PREFIX}:rl:login:${ip}:${username.toLowerCase()}`,
  unlockLimit: (userId: string) => `${PREFIX}:rl:unlock:${userId}`,
};
