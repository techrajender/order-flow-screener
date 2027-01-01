import type { ExchangeAdapter } from "@/lib/exchange/adapter";
import { ExchangeRequestError } from "@/lib/exchange/errors";

function notLive(): never {
  throw new ExchangeRequestError("This exchange is saved. Live trading starts when its adapter is added.", 400);
}

export const customAdapter: ExchangeAdapter = {
  provider: "custom",
  async connect(account) {
    return account;
  },
  mapSymbol(symbol) {
    return symbol.trim();
  },
  async place() {
    notLive();
  },
  async modify() {
    notLive();
  },
  async close() {
    notLive();
  },
};
