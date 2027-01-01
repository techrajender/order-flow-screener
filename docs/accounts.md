# Exchange accounts

The top bar **Account** button opens a drawer for trading exchanges and the
accounts under them. **Paper** is always listed first. When Paper is the
default, orders stay on this terminal and no exchange call is sent. The
platform is built so more exchanges can be added later. Wave X One is the live
adapter today. **Custom exchange** stores a URL and token for a venue that does
not have a trading adapter yet.

Accounts and exchanges are saved in the same database as orders: SQLite at
`data/orders.sqlite` by default, or Postgres when `ORDERS_DB=postgres`. The
account list API returns a masked token hint such as `••••1234`. The full
token stays on the server.

## Add an exchange

1. Click **Account**.
2. Click **+ Exchange**.
3. Pick **Wave X One** or **Custom exchange**.
4. Confirm the name and URL. Wave X One defaults to `https://trade.wavexone.com`.
5. Click **Add exchange**.

You can add more than one exchange, including two Wave X One servers.

## Add an account

1. On the exchange card, click **+ Account**.
2. Paste the account token.
3. Choose **Pips** or **Points**, then set slippage. Shortcuts are `-10`, `-5`,
   `-1`, `0`, `1`, `5`, and `10`. The form shows the current choice, such as
   **Pips selected +10**.
4. Turn **Make default** on to send trades through this account, or off to keep
   Paper as the default.
5. Click **Add account**.

Use **Paper** or **Live** at the top of the drawer to choose the default.
**Use live** picks which account Live should use. **Edit** changes slippage.
**Delete** removes an account. **Remove** on an exchange deletes that exchange
and its accounts. The drawer stays open until you close it.

If a Wave X One fingerprint is empty, the server asks the exchange for the
account id and creates a fingerprint. You can also paste a fingerprint yourself.

## Slippage

Place uses the current bid, ask, or last price, then applies the account
slippage in the selected unit. One pip is ten points.

- Buy prices move up when slippage is positive, and down when it is negative.
- Sell prices move down when slippage is positive, and up when it is negative.

A pending order trigger uses the same rule. Take profit and stop loss stay at
the prices you set. Editing a pending trigger applies slippage again to the new
trigger.

## Order routing

With Paper as the default, Place keeps the existing local paper path and does
not call an exchange.

With a default Wave X One account, Place, modify, close, and cancel go through
that account. The server calls trading routes as
`{url}/trade/{name}.php`, for example:

`https://trade.wavexone.com/trade/placeorder.php?type=market&bs=buy&lot=0.1&sl=0&target=0&symbol=X:BTCUSD&clicked=yes`

`BTCUSDT` is sent as `X:BTCUSD`. After a successful place, the local order is
linked to the remote order id so later modify, close, and cancel reach the
same ticket.

A new exchange plugs in by adding a catalog entry in `lib/exchange/providers.ts`
and registering an adapter in `lib/exchange/registerAdapters.ts`.

Paper fills and the blotter still update locally after the exchange call
succeeds.

## Main files

| File | Role |
| --- | --- |
| `components/AccountDrawer.tsx` | Drawer entry point |
| `components/accounts/` | Exchange list, account items, pager, add and edit forms |
| `app/api/exchanges/` | Save and list exchanges |
| `app/api/accounts/` | Save accounts and return masked tokens |
| `app/api/exchange/` | Place, modify, close, and link live orders |
| `lib/exchange/providers.ts` | Exchange catalog and account fields |
| `lib/exchange/adapter.ts` | Generic trading adapter registry |
| `lib/exchange/adapters/` | Wave X One and custom adapters |
| `lib/exchange/wavexone.ts` | Wave X One URL, fingerprint, and request adapter |
| `lib/exchange/waveXOneEndpoints.ts` | Allowed and denied endpoint registry |
| `lib/exchange/slippage.ts` | Signed pip slippage |
| `lib/db/exchangesDb.ts` | Exchange storage |
| `lib/db/exchangeAccountsDb.ts` | Account and order-link storage |
| `lib/db/migrations/*/005_exchange_accounts.sql` | Account tables |
| `lib/db/migrations/*/006_exchanges.sql` | Exchange tables |
