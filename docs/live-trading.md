# Live trading

This terminal can send orders to a default exchange account. Wave X One is the
live adapter today. Account setup, URL, token, and slippage are described in
[accounts.md](./accounts.md). Wave X One URLs, fingerprint, symbols, and
trading endpoints are described in [wavexone.md](./wavexone.md). Paper tickets,
chart dragging, and the Positions panel are described in [orders.md](./orders.md).

When Paper is the default, the order window is marked **SIM** and Place stays
on this terminal. When a live account is the default, the order window is
marked **LIVE**. Place, modify, close, and cancel then go through that account
before the local blotter updates.

## Default account

Trades follow the default shown at the top of the Account drawer.

- **Paper** keeps every ticket local. No exchange call is sent.
- **Live** sends tickets through the default account. Turn **Make default** on
  for that account, or pick **Live** in the drawer.
- A custom exchange can be saved with a URL and token. Live trading for that
  venue starts when its adapter is added. Place on a custom default fails with
  that message.

The full token stays on the server. The account list shows a masked hint such
as `••••1234`.

## Place a live order

1. Set a Wave X One account as the default.
2. Open the order window. Confirm it is marked **LIVE**.
3. Fill the ticket and click **Place**.

The Place button shows **Placing…** while the request is in flight. The client
posts the ticket to `/api/exchange/place`. The server:

1. Loads the default account.
2. Applies that account’s slippage to bid, ask, last, and entry.
3. Leaves take profit and stop loss at the prices you set.
4. Calls the exchange adapter.

## Wave X One

When the default account is Wave X One, the server calls
`{url}/trade/{name}.php`. Place uses `placeorder`. `BTCUSDT` is sent as
`X:BTCUSD`. The token and fingerprint travel with the request. If the
fingerprint is empty, the server reads the account id and creates one.

Endpoint names, query params, symbol mapping, and fingerprint setup are in
[wavexone.md](./wavexone.md).

The local order is created only after the exchange call succeeds. A market
order is stored as open. A pending order is stored as pending. The draft then
resets around the live price.

## What success looks like

A successful live Place has no separate “Order placed” banner. The Place
button returns from **Placing…** to **Place**, and the order appears in the
order-window list and on the chart.

The local order then stores `accountId` for the account that placed it. If the
exchange response contains a readable id such as `order_id`, `orderId`, `id`,
or `ticket`, that value is stored on the order as `remoteOrderId` and also in
`exchange_order_links`. Later take profit, stop loss, close, and close all use
those two ids to reach the same ticket on the same account. History keeps both
ids after the trade closes.

## What an error looks like

On Place, close, cancel, or **Clear** from the order window, a red error line
appears under the Place button. The text is the server or exchange message, or
a fallback such as `Could not place the exchange order`.

Typical Place failures:

- The default account belongs to a custom exchange with no live adapter yet.
- Wave X One rejects the token, fingerprint, or order.
- The Wave X One URL cannot be reached.
- The account id or fingerprint cannot be read.

On a Place error, the local order is left uncreated. The draft stays as you
left it, so the ticket can be sent again after the cause is fixed.

The adapter treats a Wave X One reply as success when the HTTP status is OK.
A failure message inside an HTTP 200 body is not read yet. In that case the
terminal can still record the local order.

## Modify, close, and chart drag

| Action | Exchange call | If the exchange fails | Error shown |
| --- | --- | --- | --- |
| Place from the order window | First | Local order is left uncreated | Yes, under Place |
| Close or cancel from the order window | First | Local order stays | Yes, under Place |
| Clear from the order window | First, one by one | Remaining local orders stay | Yes, under Place |
| Close, cancel, or Close all from Positions | First | Local order stays | No message |
| Edit TP/SL or pending price in Positions | After the local edit | Local prices already changed | No message |
| Drag entry, TP, or SL on the chart | After the local drag | Chart line stays at the new price | No message |

A failed close from Positions leaves the trade open. A failed modify from
Positions or a chart drag can leave the local prices different from the
exchange until the next successful edit.

Pending modify uses `modifyPendingOrder`. An open trade uses `modifyOrder`.
Pending cancel uses `bulkCancelPending`. An open trade uses `closePosition`.

## Other live cases

- **No saved exchange id.** Place can still succeed locally when the response
  has no readable id. The order still keeps `accountId`. Later modify or close
  then updates this terminal only, because there is no remote id to send.
- **Live TP and SL.** With a live default account, this terminal skips local
  pending fills and local TP/SL closes. Those fills stay with the exchange.
- **One send per click.** Place, modify, and close are sent once. A timeout or
  network drop is reported as a failure. The exchange may still have accepted
  the order, so a second Place can create a second live ticket.
- **Slippage.** Buy prices move up when slippage is positive, and down when it
  is negative. Sell prices move the other way. One pip is ten points. Editing a
  pending trigger applies slippage again to the new trigger.

## Add another exchange

1. Add a catalog entry in `lib/exchange/providers.ts`.
2. Register an adapter in `lib/exchange/registerAdapters.ts`.
3. Implement `connect`, `place`, `modify`, and `close` on that adapter.

Until that adapter exists, the exchange can still be saved as **Custom
exchange**. Place on that default returns the live-trading-pending error.

## Main files

| File | Role |
| --- | --- |
| `lib/exchange/liveOrders.ts` | Client place, modify, close, and chart-drop routing |
| `lib/exchange/trade.ts` | Server place against the default account; modify and close against the order’s `accountId` and `remoteOrderId` |
| `lib/exchange/adapters/wavexoneAdapter.ts` | Wave X One place, modify, and close |
| `lib/exchange/adapters/customAdapter.ts` | Saved custom exchange; live calls return the pending-adapter error |
| `lib/exchange/wavexone.ts` | Wave X One URL, fingerprint, and HTTP call |
| `docs/wavexone.md` | Wave X One URLs, fingerprint, symbols, and endpoints |
| `lib/exchange/slippage.ts` | Signed pip and point slippage |
| `app/api/exchange/place/route.ts` | Place a live order |
| `app/api/exchange/modify/route.ts` | Modify a live order |
| `app/api/exchange/close/route.ts` | Close or cancel a live order |
| `app/api/exchange/link/route.ts` | Save the local-to-remote order id |
| `lib/db/exchangeAccountsDb.ts` | Accounts and `exchange_order_links` |
| `hooks/useChartOrderExecution.ts` | Local fills and TP/SL; skipped while a live default is set |
