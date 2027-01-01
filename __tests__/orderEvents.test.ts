import { readWaveTickets, readWaveXOneFailure } from "@/lib/exchange/wavexone";
import { closeReasonFromPrices, statusEventFromTicket } from "@/lib/exchange/orderEvents";
import { useChartOrderStore } from "@/lib/store/chartOrderStore";

describe("Wave X One ticket parsing", () => {
  it("reads pending, open, and closed tickets from nested payloads", () => {
    const parsed = readWaveTickets({
      data: [
        { order_id: "11", status: "pending", symbol: "X:BTCUSD", bs: "buy", lot: "0.1", price: "49000" },
        { orderId: "12", status: "open", symbol: "X:BTCUSD", bs: "sell", lot: 0.2, open_price: 50100 },
        { ticket: "13", status: "closed", close_price: "49800" },
      ],
    });
    expect(parsed.parsed).toBe(true);
    expect(parsed.tickets).toEqual([
      expect.objectContaining({ remoteOrderId: "11", state: "pending", entryPrice: 49000 }),
      expect.objectContaining({ remoteOrderId: "12", state: "open", side: "sell", entryPrice: 50100 }),
      expect.objectContaining({ remoteOrderId: "13", state: "closed", closePrice: 49800 }),
    ]);
  });

  it("treats an unreadable body as unparsed so a live ticket is left open", () => {
    expect(readWaveTickets(null)).toEqual({ parsed: false, tickets: [] });
    expect(readWaveTickets("not-json")).toEqual({ parsed: false, tickets: [] });
  });

  it("reads a Wave X One failure inside an HTTP 200 body", () => {
    expect(readWaveXOneFailure({ success: false, message: "Invalid token" })).toBe("Invalid token");
    expect(readWaveXOneFailure({ status: "error", error: "Order failed" })).toBe("Order failed");
    expect(readWaveXOneFailure("Invalid token")).toBe("Invalid token");
    expect(readWaveXOneFailure({ success: true, order_id: "99" })).toBeNull();
  });
});

describe("live order status events", () => {
  const pending = {
    id: "ord-1",
    status: "pending" as const,
    accountId: "acct-1",
    remoteOrderId: "11",
    entryPrice: 49000,
    tpPrice: 51000,
    slPrice: 48000,
  };

  it("emits filled when a pending ticket opens on the exchange", () => {
    expect(
      statusEventFromTicket(pending, {
        remoteOrderId: "11",
        state: "open",
        symbol: "X:BTCUSD",
        side: "buy",
        qty: 0.1,
        entryPrice: 49010,
        closePrice: null,
      })
    ).toEqual({ localOrderId: "ord-1", status: "filled", entryPrice: 49010 });
  });

  it("emits open after a filled ticket is confirmed still live", () => {
    expect(
      statusEventFromTicket(
        { ...pending, status: "filled" },
        {
          remoteOrderId: "11",
          state: "open",
          symbol: "X:BTCUSD",
          side: "buy",
          qty: 0.1,
          entryPrice: 49010,
          closePrice: null,
        }
      )
    ).toEqual({ localOrderId: "ord-1", status: "open", entryPrice: 49010 });
  });

  it("emits closed with TP when the exchange close price matches take profit", () => {
    expect(
      statusEventFromTicket(
        { ...pending, status: "open" },
        {
          remoteOrderId: "11",
          state: "closed",
          symbol: "X:BTCUSD",
          side: "buy",
          qty: 0.1,
          entryPrice: 49000,
          closePrice: 51000,
        }
      )
    ).toEqual({ localOrderId: "ord-1", status: "closed", closePrice: 51000, closeReason: "tp" });
    expect(closeReasonFromPrices(pending, 48000)).toBe("sl");
  });

  it("cancels a pending ticket that the exchange closed, and ignores a missing ticket", () => {
    expect(
      statusEventFromTicket(pending, {
        remoteOrderId: "11",
        state: "closed",
        symbol: null,
        side: null,
        qty: null,
        entryPrice: null,
        closePrice: null,
      })
    ).toEqual({ localOrderId: "ord-1", status: "cancelled" });
    expect(statusEventFromTicket(pending, null)).toBeNull();
  });

  it("does not locally fill or close a live ticket that has an exchange id", () => {
    const store = useChartOrderStore.getState();
    store.clearSymbolOrders("BTCUSDT");
    store.setPanelOpen(true);
    store.ensureDraft("BTCUSDT", 50000, 0.1);
    store.updateDraft(
      "BTCUSDT",
      { kind: "pending", side: "buy", entryPrice: 49900, qty: 0.1, tpslEnabled: true, tpPrice: 50100, slPrice: 49800 },
      50000,
      0.1
    );
    const placed = store.placeDraft("BTCUSDT", 49999, 50000, 50000, 0.1);
    expect(placed?.id).toBeTruthy();
    store.setOrderExchangeIds(placed!.id, "acct-1", "11");
    store.syncMarketOrders("BTCUSDT", 49900, 49901, 49900);
    expect(useChartOrderStore.getState().orders.find((order) => order.id === placed?.id)?.status).toBe("pending");

    store.setOrderLiveStatus(placed!.id, "filled", 49900);
    store.syncMarketOrders("BTCUSDT", 49800, 49801, 49800);
    expect(useChartOrderStore.getState().orders.find((order) => order.id === placed?.id)?.status).toBe("filled");
    store.setOrderLiveStatus(placed!.id, "open", 49900);
    expect(useChartOrderStore.getState().orders.find((order) => order.id === placed?.id)?.status).toBe("open");
    store.clearSymbolOrders("BTCUSDT");
  });
});
