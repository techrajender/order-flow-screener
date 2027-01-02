# Wave X One integration

Wave X One is the live trading adapter in this terminal. Account setup is in
[accounts.md](./accounts.md). Place success, errors, and local blotter updates
are in [live-trading.md](./live-trading.md).

The default host is `https://trade.wavexone.com`. You can add more than one
Wave X One server, each with its own URL and accounts.

## Add Wave X One

1. Click **Account**.
2. Click **+ Exchange**.
3. Pick **Wave X One**.
4. Confirm the name and URL. The URL defaults to `https://trade.wavexone.com`.
5. Click **Add exchange**.
6. On that exchange card, click **+ Account**.
7. Paste the account token. Leave fingerprint blank to let the server create
   one, or paste a fingerprint yourself.
8. Set slippage in pips or points.
9. Turn **Make default** on if live trades should go through this account.
10. Click **Add account**.

Saving an account stores the token on the server and tries to connect. Connect
reads or creates the Wave X One fingerprint. If that connect call fails, the
account is still saved. The next Place, modify, or close tries the fingerprint
again.

The account list shows a masked token hint such as `••••1234`. Edit can leave
the token blank to keep the saved token.

## Stored fields

Accounts and exchanges use the same database as orders: SQLite at
`data/orders.sqlite` by default, or Postgres when `ORDERS_DB=postgres`.

| Field | Use |
| --- | --- |
| URL | Trading host. Paths after the host are stripped, so a pasted place-order URL still saves as `https://trade.wavexone.com`. |
| Token | Wave X One account token. Sent as a query param and as `Authorization: Bearer`. |
| Fingerprint | Per-account id required by order mutations. Format is `<hex>_<accountId>`. |
| Account ref | Wave X One account id used to create the fingerprint. |
| Slippage | Signed pips or points applied on Place and on pending trigger edits. |
| Default | One account can be active. Paper is the default when no account is active. |

After a successful Place, the order stores `accountId` and, when the response
contains a readable id, `remoteOrderId`. The same pair is also written to
`exchange_order_links`. Modify, close, and close all send those ids so the
call reaches the account and ticket that placed the trade.

## Request shape

Trading calls use the live Wave X One paths:

- Place: `{baseUrl}/trade/placeorder.php`
- Account id and fingerprint: `{baseUrl}/dashboard/api/accountList.php` and `{baseUrl}/dashboard/api/create_fingerprint.php`
- Tickets, modify, and close: `{baseUrl}/book/{name}.php`

Query params carry the token and order fields. Example Place URL, with a
placeholder token:

`https://trade.wavexone.com/trade/placeorder.php?type=market&bs=buy&lot=0.1&sl=0&target=0&symbol=X:BTCUSD&token=XXXXXXXXXX&fingerprint=...&clicked=yes`

The adapter builds that URL from the saved host. It does not reuse a
fingerprint copied from an example URL.

Authenticated calls also send `Authorization: Bearer <token>`. `getuser` is
the unauthenticated lookup used when the account id is still unknown.

Place, modify, close, and fingerprint creation are mutations. They are sent
once. The adapter does not retry them.

## Fingerprint

Every order mutation needs a fingerprint.

1. If the account already has a fingerprint in the issued `hex_accountId` form,
   that value is used.
2. Otherwise the server calls `accountList`, then `getuser` if needed, to read
   the Wave X One account id. A saved value that is not an issued fingerprint
   is treated as missing and replaced.
3. It then calls `create_fingerprint` with `token` and `account_id`.
4. The returned fingerprint is saved on the account.

If the account id or fingerprint cannot be read, Place fails with that error
and the local order is left uncreated.

## Symbols

The chart symbol is mapped before it is sent:

| Terminal symbol | Wave X One symbol |
| --- | --- |
| `BTCUSDT` | `X:BTCUSD` |
| `BTCUSD` | `X:BTCUSD` |
| `X:BTCUSD` | `X:BTCUSD` |

A name that already contains `:` is uppercased and sent as-is.

## Calls this adapter makes

| Action | Endpoint | Main params |
| --- | --- | --- |
| Read accounts | `accountList` | `token` |
| Read user | `getuser` | `token` |
| Create fingerprint | `create_fingerprint` | `token`, `account_id` |
| Place | `placeorder` | `token`, `type`, `bs`, `symbol`, `lot`, `sl`, `target`, `trigger`, `fingerprint`, `clicked=yes` |
| Modify open trade | `mobileapp_modifyorder` | `token`, `orderID`, `stoploss`, `target`, `fingerprint` |
| Modify pending | `mobileapp_modifypendingorder` | `token`, `orderID`, `stoploss`, `target`, `trigger`, `fingerprint` |
| Close open trade | `squareoff` | `token`, `id`, `fingerprint` |
| Cancel pending | `bulkPendingPositionclose` | `token`, `bulkCloseId`, `fingerprint` |
| List tickets | `orders` | `token` |
| Read one ticket | `singleorder` | `token`, `order_id` |

Place `type` is `market`, `limit`, or `stop`. Buy Limit and Sell Limit use
`limit`. Buy Stop and Sell Stop use `stop`. `bs` is `buy` or `sell`. Empty
take profit, stop loss, or a market trigger is sent as `0`. Stop loss and take
profit are sent as pip distances from the entry price.

The allowed and denied Wave X One routes live in
`lib/exchange/waveXOneEndpoints.ts`. Live trading uses phase 1 and phase 2
routes. Denied routes stay blocked.

## Slippage on Wave X One prices

The server applies slippage before Place:

- Buy: price + slippage × unit size
- Sell: price − slippage × unit size

Pips use the symbol pip size. Points are one tenth of a pip. `+10` and `-1`
are both valid. Take profit and stop loss stay at the prices you set. A later
pending trigger edit applies slippage again to the new trigger.

## Order id

`readRemoteId` looks for `order_id`, `orderId`, `orderID`, `id`, or `ticket`
in the Place response, including nested `data` or `result`. A string body is
scanned for the same keys.

When an id is found, it is saved on the order as `remoteOrderId`. Modify and
close send that id with the order’s `accountId`. When no id is found, the
local order can still appear, and later modify or close stays on this
terminal.

## Success and errors

Wave X One success and error handling follows [live-trading.md](./live-trading.md).

- Place shows **Placing…**, then either the local order or a red error under
  the Place button.
- An HTTP error from Wave X One becomes that red error. The response body is
  included, trimmed to a short message.
- An HTTP 200 reply with a failure message in the body is treated as an error.
  The adapter reads `success: false`, `status: error`, and short failure
  strings such as `Invalid token`.

## Live status

The terminal does not poll Wave X One from the browser. `GET /api/orders/events`
keeps a Server-Sent Events stream open. The server lists tickets with `orders`.
If a saved `remoteOrderId` is missing from that list, it reads `singleorder`.
Status events then update the blotter: pending stays pending, a fill becomes
**Filled** and then **Open**, and an exchange close becomes **Closed**. If the
ticket payload cannot be parsed, the local status is left unchanged.

## Main files

| File | Role |
| --- | --- |
| `lib/exchange/adapters/wavexoneAdapter.ts` | Place, modify, close, ticket reads, and fingerprint for Wave X One |
| `lib/exchange/wavexone.ts` | URL builder, HTTP call, fingerprint, remote id, ticket parsing, and 200-body failures |
| `app/api/orders/events/route.ts` | Server-Sent Events for live ticket status |
| `lib/exchange/waveXOneEndpoints.ts` | Allowed and denied endpoint registry |
| `lib/exchange/symbols.ts` | `BTCUSDT` → `X:BTCUSD` and host cleanup |
| `lib/exchange/providers.ts` | Wave X One catalog entry, default URL, token and fingerprint fields |
| `lib/exchange/registerAdapters.ts` | Registers the Wave X One adapter |
| `app/api/accounts/route.ts` | Save an account and try to connect |
| `lib/db/exchangeAccountsDb.ts` | Token, fingerprint, slippage, and order links |
