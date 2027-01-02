# Postgres, Redis and Docker Compose

The terminal can keep using SQLite on a laptop. For a shared or production
setup, run Postgres for the ledger and Redis for the cache.

## Local services

```bash
docker compose up -d postgres redis
```

| Service | Default |
| --- | --- |
| Postgres | `localhost:5433`, user `rapox`, database `rapox` |
| Redis | `localhost:6379` |

The repo `.env` already points Next.js and Compose at those ports.
`.env.local` overrides `.env` when both set the same key.

```bash
ORDERS_DB=postgres
DATABASE_URL=postgres://rapox:rapox@localhost:5433/rapox
REDIS_URL=redis://localhost:6379
```

Migrations still run when the app first opens the database.

## Full stack

```bash
docker compose --profile app up --build
```

The app container waits for Postgres and Redis health checks, then serves
port 3000. `GET /api/health` reports database and Redis status.

## What Redis caches

- Session user for 20 seconds, cleared on logout
- User preferences for 30 seconds, cleared on save
- Account and exchange lists for 15 seconds, cleared on change
- Watchlist 24h tickers for 4 seconds
- KuCoin / HTX contract details for 60 seconds
- Open interest, funding, and recent public trades for 2 to 5 seconds
- Failed sign-in and unlock attempts

Order placement, the order ledger, and KuCoin WebSocket tokens are not
cached. If Redis is missing or down, those reads go to the database or the
exchange.
