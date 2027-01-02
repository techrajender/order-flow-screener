# Paper orders

Orders in this terminal are simulated until you add an exchange and an account.
With Paper as the default, nothing is sent to an exchange and the order window is
marked **SIM**. With a default live account, Place, modify, close and cancel go
through that account and the order window is marked **LIVE**.

Exchange setup, URL, token, and slippage are described in [accounts.md](./accounts.md).
Live Place, success, and error handling are described in [live-trading.md](./live-trading.md).
Wave X One URLs, fingerprint, and trading calls are described in [wavexone.md](./wavexone.md).

You can place market and pending orders, drag entry, take profit and stop loss
on the candlestick chart, and manage open trades in the Positions panel.

## SMC strategy

Click **Strategy** to open the Strategy Manager. The manager lists reversal and
continuation strategies, each with Details, Setup, Filters, Scripts & Risk,
and Backtest. Details explains how the selected strategy works and shows its catalog
defaults. Setup is split into conditions, structure, timeframe and session,
confluence scoring, and execution mode. The manager follows the terminal theme,
opens as a right-side drawer, and stays open until you close it. The strategy list is
wide enough to show each strategy name. Strategy how-it-works lives on the Details
tab. Conditions, sessions, and scripts use toggle buttons with info icons.
Related values, such as confluence scores, structure fields, and script risk,
appear only while that toggle is on. Execution Mode keeps Signal Only, Manual
Confirm, and Auto Trade on one row. Turn a strategy on or off, choose scripts, pick
a preset, and save the changes. Auto trade stays off until you turn it on.
Settings belong to the signed-in user.

- Choose one or more SMC strategies: Sweep reversal, Zone retest, BOS
  continuation, CHoCH reversal, and Premium / discount.
- Choose the scripts the strategy may trade. With none selected, it uses the
  manager scripts. Quantity, stop loss, take profit, min/max loss, and max
  open are set on each script. Scripts & Risk shows three scripts in each row,
  with a per-script stop mode of percent, points, or risk to reward. Select
  scripts, then use Bulk to enable or disable them and apply stop settings.
- Choose the candle interval, or keep **Chart** to follow the open chart.
- Set how often the workers scan for a setup, from 5 seconds to 5 minutes. Quantity, stop, and target are set per script.

An analysis worker reads SMC bias, liquidity sweeps, order blocks, fair value
gaps, and premium / discount. An execution worker then decides whether to
open, close, or wait, using those risk limits. A long looks for discount,
a sell-side sweep or bullish zone retest, and confirmation. A short is the
mirror in premium. After an algo places an order, that ticket stays open until
stop loss or take profit is hit. Turning the algo off stops new trades from it
and leaves the open ticket running to stop loss or take profit.

The strategy manages only the trades it opened. Manual tickets stay manual.
When the strategy places an order, the blotter marks the ticket as **Algo** and
shows the saved algo and the strategy that opened it.
It pauses while the terminal is locked or a recording is replaying. Paper
and live routing follow the default account, same as the order window.

## Where it appears

- Switch the chart to **Candles**, or keep at least one candle pane in a split
  layout. The **Order** button is on the chart toolbar.
- Click **Order** to open the order window. Click it again, or use the close
  button, to hide it.
- In the classic layout the order column is a full-height stack on the right of
  the chart, studies and positions. The ticket sits above a separate Orders
  panel. The order book stays further right.
- When the chart is maximized, or the workspace is in grid layout, that same
  stack stays inside the chart panel.
- Order lines are drawn on a single candlestick chart, and on each candle pane
  in a split layout. Cluster, profile and other views do not draw them.

Opening or closing the order window clears the current draft. The next draft
starts around the live price.

## Place an order

1. Choose **Market** or **Pending**.
2. Choose **BUY** or **SELL**. The buttons show the best ask and best bid.
3. Set the volume. The default is `0.01`. Shortcuts are `0.01`, `0.05`, `0.1`,
   `0.2`, `0.5` and `1`. Gold is entered in lots; crypto, stocks and other
   instruments use the quantity directly.
4. For a pending order, set the trigger as a **Price** or as **Pips away** from
   the market. The window labels the result as Buy Limit, Buy Stop, Sell Limit
   or Sell Stop. A whole price such as `49600` is shown as `49600.00` after you
   leave the field. Take profit and stop loss in price mode use the same format.
5. **Take Profit / Stop Loss** starts on. The prices stay empty until you type
   them or drag them on the chart. You can enter them as a price, pips, dollars
   or percent. The labels beside the fields can show USD or pips.
6. **Background** turns the shaded profit and loss zones on the chart on or off.
   The background starts on, and it appears as soon as take profit or stop loss
   is drawn. By default it runs from the recent candles toward the live price
   and stops before the order pills and the price scale. Drag the left or right
   edge of the shaded box to change its width. The right edge still stops before
   the price scale.
7. Open **More** for risk/reward, margin, leverage (`1` to `100`), pip value,
   contract size, and volume in units and USD.
8. Click **Place**.

Place stays disabled until the ticket is valid:

- Quantity must be greater than 0.
- A pending trigger price must be greater than 0.
- A buy take profit must be above the entry price, and a buy stop loss must be below it.
- A sell take profit must be below the entry price, and a sell stop loss must be above it.
- An empty take profit or stop loss is allowed.

The same checks apply when you drop a line on the chart and when you edit quantity, trigger, take profit or stop loss in Positions. An invalid drop leaves the previous price. An invalid edit stays open and shows the reason.

A market order fills at the current last price. A pending order waits at its
trigger price.

Each ticket keeps a status:

- **Pending** — a limit or stop order waiting for its trigger.
- **Open** — a market order that filled at placement and is still live.
- **Filled** — a pending order that reached its trigger and is now a live position.
- **Closed** — a finished trade in History.
- **Cancelled** — a pending or open ticket removed without a History P/L.

Older tickets stored as `active` now read as **Open**.

Paper tickets change status on this terminal when the last price reaches the
trigger, take profit, or stop loss. Live tickets keep the status from the
exchange. The terminal listens to `GET /api/orders/events` and applies
**Filled**, **Open**, **Closed**, or **Cancelled** as those events arrive.

Switching BUY and SELL moves a pending trigger to the other side of the market
and flips any take profit and stop loss you already set. Switching Market and
Pending does not fill in take profit or stop loss for you.

The reset button restores the draft around the live price.

After an order is placed, its lines stay on the chart. The draft preview hides
until you change the ticket again. You can place several orders on the same
symbol.

The Orders panel under the ticket shows that symbol’s open and pending orders.
The ticket stays first in the column and keeps the space it needs to place an
order. The ticket and the Orders panel each scroll on their own. The Orders
panel starts at the height of its rows, then stops growing so the ticket stays
usable. Collapse Orders to leave only its header, so the ticket fills the rest
of the column. Expand it again from the header or the chevron. **Maximize
Orders** fills the same order column with that panel and hides the ticket.
Restore, or Esc, brings the ticket back. The header shows the total live P/L
for open trades on that symbol. **Close all** appears in the header while
Orders is expanded. Each row shows the side, size, order type, status,
live P/L on filled trades, and the entry, take profit, and stop loss. The time
under the P/L is the time since entry, updated every second. A pending order
shows the time since placement under its price. The close button on a filled
trade closes it at the current exit price. The close button on a pending order
cancels it. **Close all** closes open trades into History, the same way **Close
all** does in Positions, and cancels pending orders for that symbol.

## Chart lines and dragging

Each order draws:

- A solid entry line, blue for buy and red for sell
- A dotted green take-profit line and a dotted brown stop-loss line, when those
  prices are set
- A pill on the right with quantity, the order type or live P/L, and a close
  mark
- A price tag on the price scale

While an order is selected, or while you drag one of its lines, a dotted
connector joins entry, take profit and stop loss on the right, with a diamond
at each level. Clicking empty chart space selects nothing, and every order
returns to full strength. Clicking one order dims the others.

Drag the pill or the line up and down to move that price. Prices snap to the
order price step. Drag the left or right edge of the take-profit / stop-loss
background to resize that shaded box. The background stays on by default while
the order is drawn.

The line follows the pointer while you drag, but the order keeps its previous
price until you release. A click that does not move the line leaves the price
unchanged. After you scroll the chart, the drop stays at the price under the
pointer. Dragging toward the top or bottom edge scrolls the chart so the line
can land above or below the prices that were on screen. The chart stays at
that scrolled location after the drop. Releasing the pointer updates the order
and then saves it with `PUT /api/orders`.

| What you drag | Draft | Placed order |
| --- | --- | --- |
| Entry | Moves the trigger on release. A market draft becomes a pending order. | Moves the entry or trigger price on release. A pending order is relabelled Limit or Stop from the new price. |
| Take profit or stop loss | Sets that price on release and turns Take Profit / Stop Loss on. | Updates that price on release. |
| **TP** or **SL** chip on the entry line | Drag the chip away from the entry and release to place that leg. | Same, when that leg is not set yet. |

The close mark on a pill:

- Draft entry: hides the draft lines. The order window stays open.
- Draft take profit or stop loss: clears that leg. If both are cleared, Take
  Profit / Stop Loss turns off.
- Placed entry: cancels the order. A filled trade is cancelled this way, so it
  does not go to History and no P/L is recorded.
- Placed take profit or stop loss: clears that leg only.

To close a filled trade and keep its result, use the close button in the order
window or in Open Positions.

## How orders fill and close

Fills and exits are checked only for the symbol currently on screen. An order
on another symbol waits until you switch to that symbol.

A pending order fills when the last price reaches its trigger:

- Buy Limit and Sell Stop fill when price is at or below the trigger.
- Buy Stop and Sell Limit fill when price is at or above the trigger.

The fill price is the trigger price.

A filled trade closes when price reaches take profit or stop loss. The check
uses the last price, the exit quote (bid for a buy, ask for a sell), and the
high and low of the current candle. The candle range is used only when the
trade was already open before that candle started, so a wick from before the
fill does not close the trade. If both levels are touched, stop loss wins.

A take-profit or stop-loss close is booked at that level’s price. A manual
close uses the bid for a buy and the ask for a sell.

P/L is `(exit − entry) × quantity × contract size` for a buy, and the reverse
for a sell. Contract size is `1` for crypto and stocks, `100` for gold, and
`100,000` for forex.

The paper account starts at `$10,000`.

- Balance = starting balance + closed P/L
- Equity = balance + open P/L
- Margin = entry × quantity × contract size ÷ leverage, summed over open trades
- Free margin = equity − margin
- Margin level = equity ÷ margin

Open P/L is marked only for open trades on the current symbol.

## Positions panel

The Positions panel sits under the chart, or under the grid. Drag its top edge
to resize it. Double-click that edge, or use the equalize control, to split the
space evenly with studies. The swap control moves positions above or below
studies.

**Hide positions** folds the panel into one bar:

- Left: Equity, Free Margin, Balance, Margin and Margin level. Margin level is
  green at 100% or higher. Figures that do not fit are left off, starting from
  the right.
- Right: Open and History counts. Pending appears only when there is at least
  one pending order. P/L is the open P/L, in green or red.

Click the bar to open the panel again.

The refresh button saves the current orders, then reloads open orders, pending
orders and history from the database.

Each list shows 20 rows first and loads 20 more when you scroll near the
bottom. The footer under a list shows how many rows are loaded. History day
totals still count every trade in that day, including rows not loaded yet.

### Open Positions

Columns: Symbol, Type, Status, Volume, Open Price, Current Price, T/P, S/L, Entry time,
Exit time, Points, P/L.

- Entry time is the fill time. For a market order that is the placement time.
- Exit time shows **Running** and the time since entry, updated every second.
- Points are the price move in your favour. A buy gains when price rises; a
  sell gains when price falls.
- Click T/P or S/L to edit it. Prices may include commas, such as `49,420.0`.
  Clear the field to remove that leg. Text that is not a price leaves the
  current value unchanged.
- The close button closes that trade. **Close all** closes open trades on the
  current symbol only.
- The footer shows combined risk/reward, then the sum of stop-loss USD and the
  sum of take-profit USD for open trades, all to the left of **Total P/L**.
  **Total P/L** sits immediately left of **Close all**. Expanded and hidden
  Positions use the same stacked figures. R:R, SL and Target have no border
  or fill. **P/L** keeps the bordered fill. A trade with no stop or target is
  left out of that sum. Risk/reward is target USD divided by the absolute
  stop-loss USD, shown as `1 : 2.00`.
- Clicking a row selects that order and opens the order window.

### Pending Orders

Columns: Symbol, Type, Status, Volume, Price, T/P, S/L.

Click Volume, Price, T/P or S/L to edit them. Changing the price can change
Limit to Stop, or Stop to Limit. The close button cancels the order.

### History

Closed trades are grouped by day. The summary counts target hits, stop-loss
hits and manual closes, and shows the target rate among trades that hit a
target or a stop.

Columns: Symbol, Type, Status, Lot, Open price, Close price, T/P, S/L, Position, Open
time, Close time, Duration, Target hit, SL hit, Manual, Points, P/L.

Duration is the time from entry to close. The app keeps the latest 200 closed
trades. **Clear history** removes them from the panel.

**Export** on the History tab, and **Export history** in the blotter menu, open
a sliding drawer. Choose **All Scripts** or one symbol, then a date range:
Today, Yesterday, Last 3 days, Last 5 days, Last week and Last month. Custom
**From** and **To** dates sit below that, then the file type, **CSV** or
**Excel**. The drawer shows the duration chosen, the selected dates, scripts,
file type and trade count. The file includes every matching closed trade whose
close time falls on those local dates, oldest first.

Price alerts live in the **Alerts** menu, **Price** tab. They are not shown in
this panel.

## Saving

Orders, history, cancelled orders, price alerts, and a few display settings are
saved in the database for the signed-in user. Chart settings, layouts, and
alert settings are stored the same way.

- Default database: SQLite at `data/orders.sqlite`. Set `ORDERS_DB_PATH` to use
  another file.
- Postgres: set `ORDERS_DB=postgres` and one of `DATABASE_URL`, `POSTGRES_URL`
  or `ORDERS_DATABASE_URL`. `docker compose up -d postgres redis` starts a
  local Postgres 16 instance on host port 5433.
- Redis: set `REDIS_URL` to cache sessions, preferences, account lists and
  public market relays. If Redis is unset or down, the app reads the database
  and upstream APIs directly.
- Migrations run when the app first opens the database. You can also run
  `npm run db:migrate`.

A chart drag does not save while the pointer is moving. The order is updated
and `PUT /api/orders` runs after the drop, about 200 ms later. Other order
changes, such as placing or closing a trade, save the same way. A store change
that does not alter the saved orders, history, cancelled orders or alerts does
not call the API. The save sends the whole order list from that browser tab. If two tabs are open, the later save can overwrite the
other tab’s orders, including a stop-loss edit, or cancel a trade the other tab
does not know about. Use one tab.

History is read from the database for the signed-in user. If that user's
database is empty and this browser still has that same user's saved orders,
those orders are copied into the database on load. Another user's browser
cache is discarded.

A live order also stores `accountId` and, when the exchange returns one,
`remoteOrderId`. Those ids stay on the open order and on History after close.

Every place, fill, edit, close and cancel is also stored in `order_events`.

## Main files

| File | Role |
| --- | --- |
| `components/AccountDrawer.tsx` | Exchanges and accounts drawer |
| `components/ChartOrderPanel.tsx` | Order ticket |
| `components/orders/OrderDock.tsx` | Ticket and Orders stacked in the order column |
| `components/orders/OrdersPanel.tsx` | Orders panel, collapse, and maximize |
| `components/orders/OrderListItem.tsx` | One order row |
| `components/FootprintChart.tsx` | Order button, single-chart lines and dragging |
| `components/SplitCandlestickPane.tsx` | Lines and dragging on a split candle pane |
| `components/PositionsPanel.tsx` | Positions, pending, history, alerts and the collapsed bar |
| `components/positions/OpenPositionRiskStats.tsx` | Shared R:R, stop-loss USD and target USD figures |
| `components/positions/PositionsPnlStat.tsx` | Shared P/L figure for the footer and collapsed bar |
| `components/positions/PositionsBarChip.tsx` | Shared stacked stat with label, value and optional icon |
| `components/positions/HistoryExport.tsx` | History Export button |
| `components/positions/HistoryExportDrawer.tsx` | Sliding history export drawer |
| `components/positions/HistoryExportQuickDates.tsx` | Today, yesterday, last 3/5 days, week and month |
| `components/positions/HistoryExportCustomDates.tsx` | Custom From and To dates |
| `components/positions/HistoryExportFileType.tsx` | CSV or Excel file type |
| `components/positions/HistoryExportSelection.tsx` | Selected duration, dates, scripts and file type |
| `lib/export/historyExport.ts` | History filters, CSV, Excel and filename |
| `lib/render/chartOrderOverlay.ts` | Drawing and hit-testing the chart lines |
| `lib/engine/chartOrders.ts` | Order math, fills, exits and account figures |
| `lib/store/chartOrderStore.ts` | Order state |
| `hooks/useChartOrderExecution.ts` | Fills, exits and alerts on live prices for paper tickets |
| `hooks/useChartOrderDb.ts` | Load and save through `/api/orders` |
| `hooks/useOrderEvents.ts` | Apply live ticket status from `/api/orders/events` |
| `app/api/orders/events/route.ts` | Server-Sent Events for live ticket status |
| `hooks/useOrderPanelPlacement.ts` | Where the order window is shown |
| `app/api/orders/route.ts` | Read and write the ledger |
| `lib/db/ordersDb.ts` | Database reads and writes |
| `lib/db/migrations/` | SQLite and Postgres schema |
