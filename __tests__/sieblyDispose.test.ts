import { disposeSieblyClient, formatSdkLogArg, type SieblyClient } from "@/lib/adapters/siebly";

describe("siebly websocket helpers", () => {
  it("formats browser WebSocket error events instead of [object Event]", () => {
    const event = { type: "error", target: { url: "wss://fstream.binance.com/ws" } };
    Object.setPrototypeOf(event, Event.prototype);
    expect(formatSdkLogArg(event)).toBe("error wss://fstream.binance.com/ws");
    expect(formatSdkLogArg("plain")).toBe("plain");
  });

  it("closes connecting sockets as well as live ones", () => {
    jest.useFakeTimers();
    const keys = ["usdm"];
    const closed: Array<{ key: string; force?: boolean }> = [];
    const client: SieblyClient = {
      on: () => undefined,
      removeAllListeners: () => undefined,
      close: (key, force) => {
        closed.push({ key: String(key), force });
        keys.length = 0;
      },
      isConnected: () => false,
      getWsStore: () => ({ getKeys: () => keys }),
    };
    disposeSieblyClient(client);
    expect(closed).toEqual([{ key: "usdm", force: true }]);
    jest.useRealTimers();
  });
});
