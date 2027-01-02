import { saveExchangeFingerprint } from "@/lib/db/exchangeAccountsDb";
import type { AdapterModifyInput, AdapterPlaceInput, AdapterTicket, ExchangeAdapter } from "@/lib/exchange/adapter";
import { toExchangeSymbol } from "@/lib/exchange/symbols";
import type { ExchangeAccount } from "@/lib/exchange/types";
import {
  callWaveXOne,
  ensureWaveXOneFingerprint,
  readRemoteId,
  readWaveTickets,
  waveOrderType,
} from "@/lib/exchange/wavexone";

function priceText(value: number | null | undefined): string {
  return value && value > 0 ? String(value) : "0";
}

/** Wave X One Place expects stop loss and target as pip distances, not prices. */
function pipText(price: number | null | undefined, entryPrice: number, pipSize: number): string {
  if (!price || price <= 0 || !(entryPrice > 0) || !(pipSize > 0)) return "0";
  return String(Math.max(0, Math.abs(Math.round((price - entryPrice) / pipSize))));
}

async function readyAccount(account: ExchangeAccount): Promise<ExchangeAccount> {
  const ready = await ensureWaveXOneFingerprint(account);
  if (ready.fingerprint !== account.fingerprint || ready.accountRef !== account.accountRef) {
    if (account.userId) {
      await saveExchangeFingerprint(account.userId, account.id, ready.fingerprint, ready.accountRef);
    }
  }
  return { ...account, fingerprint: ready.fingerprint, accountRef: ready.accountRef };
}

export const wavexoneAdapter: ExchangeAdapter = {
  provider: "wavexone",

  async connect(account) {
    try {
      return await readyAccount(account);
    } catch {
      return account;
    }
  },

  mapSymbol(symbol) {
    return toExchangeSymbol(symbol);
  },

  async place(account, input: AdapterPlaceInput) {
    const live = await readyAccount(account);
    const payload = await callWaveXOne(live, "placeOrder", {
      token: live.token,
      type: waveOrderType(input.kind, input.orderTypeLabel),
      bs: input.side,
      symbol: toExchangeSymbol(input.symbol),
      lot: input.qty,
      sl: pipText(input.slPrice, input.entryPrice, input.pipSize),
      target: pipText(input.tpPrice, input.entryPrice, input.pipSize),
      trigger: input.kind === "pending" ? priceText(input.entryPrice) : "0",
      fingerprint: live.fingerprint,
      clicked: "yes",
    });
    return { remoteOrderId: readRemoteId(payload) };
  },

  async modify(account, input: AdapterModifyInput) {
    const live = await readyAccount(account);
    if (input.kind === "pending") {
      await callWaveXOne(live, "modifyPendingOrder", {
        token: live.token,
        orderID: input.remoteOrderId,
        stoploss: priceText(input.slPrice),
        target: priceText(input.tpPrice),
        trigger: priceText(input.entryPrice),
        fingerprint: live.fingerprint,
      });
      return;
    }
    await callWaveXOne(live, "modifyOrder", {
      token: live.token,
      orderID: input.remoteOrderId,
      stoploss: priceText(input.slPrice),
      target: priceText(input.tpPrice),
      fingerprint: live.fingerprint,
    });
  },

  async close(account, remoteOrderId, pending) {
    const live = await readyAccount(account);
    if (pending) {
      await callWaveXOne(live, "bulkCancelPending", {
        token: live.token,
        bulkCloseId: remoteOrderId,
        fingerprint: live.fingerprint,
      });
      return;
    }
    await callWaveXOne(live, "closePosition", {
      token: live.token,
      id: remoteOrderId,
      fingerprint: live.fingerprint,
    });
  },

  async listTickets(account) {
    const live = await readyAccount(account);
    const payload = await callWaveXOne(live, "orders", { token: live.token, snapshot: "1" });
    return readWaveTickets(payload);
  },

  async readTicket(account, remoteOrderId): Promise<AdapterTicket | null> {
    const live = await readyAccount(account);
    const payload = await callWaveXOne(live, "singleOrder", {
      token: live.token,
      order_id: remoteOrderId,
    });
    const parsed = readWaveTickets(payload);
    return parsed.tickets.find((ticket) => ticket.remoteOrderId === remoteOrderId) ?? parsed.tickets[0] ?? null;
  },
};
