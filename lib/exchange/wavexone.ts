import {
  DENIED_ENDPOINTS,
  ENDPOINTS,
  type EndpointKey,
  type EndpointSpec,
} from "@/lib/exchange/waveXOneEndpoints";
import { normalizeExchangeBaseUrl } from "@/lib/exchange/symbols";
import { ExchangeRequestError } from "@/lib/exchange/errors";
import type { ExchangeAccount } from "@/lib/exchange/types";

export { ExchangeRequestError };

const MAX_PHASE = 2;

export function getEndpointSpec(key: EndpointKey): EndpointSpec {
  const spec = ENDPOINTS[key];
  if (!spec) throw new ExchangeRequestError(`Unknown endpoint ${key}`, 400);
  if (spec.name in DENIED_ENDPOINTS) {
    throw new ExchangeRequestError(DENIED_ENDPOINTS[spec.name] ?? `Blocked endpoint ${spec.name}`, 400);
  }
  if (spec.phase > MAX_PHASE) {
    throw new ExchangeRequestError(`${spec.name} is not enabled in this phase`, 400);
  }
  return spec;
}

export function waveXOneTradingUrl(baseUrl: string, spec: EndpointSpec, params: Record<string, string> = {}): string {
  const root = normalizeExchangeBaseUrl(baseUrl);
  if (!root) throw new ExchangeRequestError("Account URL is invalid", 400);
  // Live Wave X One paths come from the endpoint registry, such as
  // /trade/placeorder.php, /book/orders.php, and /dashboard/api/accountList.php.
  const path =
    spec.file ??
    (spec.transport === "charting"
      ? `/charting/${spec.name}`
      : spec.transport === "portal"
        ? `/portal/${spec.name}`
        : `/trade/${spec.name}.php`);
  const url = new URL(path, `${root}/`);
  if (spec.method === "GET") {
    for (const [key, value] of Object.entries(params)) {
      if (value !== "") url.searchParams.set(key, value);
    }
  }
  return url.toString();
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function readRemoteId(payload: unknown): string | null {
  if (typeof payload === "string" && payload.trim()) {
    const preferred = payload.match(/"?(?:order_id|orderId|orderID|ticket)"?\s*[:=]\s*"?([A-Za-z0-9_-]+)/i);
    if (preferred?.[1]) return preferred[1];
    const fallback = payload.match(/"?id"?\s*[:=]\s*"?([A-Za-z0-9_-]+)/i);
    return fallback?.[1] ?? null;
  }
  if (Array.isArray(payload) && payload[0]) return readRemoteId(payload[0]);
  const row = asRecord(payload);
  if (!row) return null;
  for (const key of ["order_id", "orderId", "orderID", "ticket"]) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  if (row.data) {
    const nested = readRemoteId(row.data);
    if (nested) return nested;
  }
  if (row.result) {
    const nested = readRemoteId(row.result);
    if (nested) return nested;
  }
  const id = row.id;
  if (typeof id === "string" && id.trim()) return id.trim();
  if (typeof id === "number" && Number.isFinite(id)) return String(id);
  return null;
}

function textValue(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function flagIsFalse(value: unknown): boolean {
  return value === false || value === 0 || value === "0" || value === "false";
}

function flagIsTrue(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "true";
}

/** Wave X One can return HTTP 200 with a failure message in the body. */
export function readWaveXOneFailure(payload: unknown): string | null {
  if (typeof payload === "string" && payload.trim()) {
    const text = payload.trim();
    if (/^(error|failed|fail|invalid|denied|unauthori[sz]ed)\b/i.test(text)) return text.slice(0, 180);
    if (/\b(invalid token|order failed|not enough|insufficient)\b/i.test(text) && !/\bsuccess/i.test(text)) {
      return text.slice(0, 180);
    }
    return null;
  }
  const row = asRecord(payload);
  if (!row) return null;
  if (flagIsFalse(row.success) || flagIsFalse(row.status) || flagIsFalse(row.ok)) {
    return textValue(row.message) || textValue(row.error) || textValue(row.msg) || "Wave X One rejected the request";
  }
  const status = textValue(row.status)?.toLowerCase();
  if (status && /^(error|failed|fail|0)$/.test(status)) {
    return textValue(row.message) || textValue(row.error) || textValue(row.msg) || "Wave X One rejected the request";
  }
  if (typeof row.error === "string" && row.error.trim() && !flagIsTrue(row.success) && status !== "success") {
    return row.error.trim().slice(0, 180);
  }
  return null;
}

export type WaveTicketState = "pending" | "open" | "closed";

export interface WaveTicket {
  remoteOrderId: string;
  state: WaveTicketState;
  symbol: string | null;
  side: "buy" | "sell" | null;
  qty: number | null;
  entryPrice: number | null;
  closePrice: number | null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const next = Number(value);
    return Number.isFinite(next) ? next : null;
  }
  return null;
}

function ticketState(row: Record<string, unknown>): WaveTicketState {
  const status = (
    textValue(row.status) ||
    textValue(row.state) ||
    textValue(row.order_status) ||
    textValue(row.orderStatus) ||
    ""
  ).toLowerCase();
  if (/cancel|closed|close|square|complete|done/.test(status)) return "closed";
  if (/pending|limit|stop|placed|working/.test(status)) return "pending";
  if (/open|filled|active|running|live/.test(status)) return "open";
  const type = (textValue(row.type) || textValue(row.order_type) || textValue(row.orderType) || "").toLowerCase();
  if (type === "limit" || type === "stop" || type === "pending") return "pending";
  return "open";
}

function ticketSide(row: Record<string, unknown>): "buy" | "sell" | null {
  const raw = (textValue(row.bs) || textValue(row.side) || textValue(row.buy_sell) || textValue(row.action) || "").toLowerCase();
  if (raw === "buy" || raw === "b" || raw === "1") return "buy";
  if (raw === "sell" || raw === "s" || raw === "2") return "sell";
  return null;
}

function readTicket(row: Record<string, unknown>): WaveTicket | null {
  const remoteOrderId = readRemoteId(row);
  if (!remoteOrderId) return null;
  return {
    remoteOrderId,
    state: ticketState(row),
    symbol: textValue(row.symbol) || textValue(row.pair) || textValue(row.instrument),
    side: ticketSide(row),
    qty: asNumber(row.lot) ?? asNumber(row.qty) ?? asNumber(row.volume) ?? asNumber(row.lots),
    entryPrice: asNumber(row.price) ?? asNumber(row.open_price) ?? asNumber(row.entry) ?? asNumber(row.trigger),
    closePrice: asNumber(row.close_price) ?? asNumber(row.closePrice) ?? asNumber(row.exit) ?? asNumber(row.square_price),
  };
}

function collectTickets(payload: unknown, into: WaveTicket[]) {
  if (Array.isArray(payload)) {
    for (const item of payload) collectTickets(item, into);
    return;
  }
  const row = asRecord(payload);
  if (!row) return;
  const ticket = readTicket(row);
  if (ticket && (row.order_id || row.orderId || row.orderID || row.ticket || row.lot || row.symbol || row.status || row.bs)) {
    into.push(ticket);
  }
  for (const key of ["data", "result", "orders", "pending", "positions", "open", "history", "closed"]) {
    if (row[key]) collectTickets(row[key], into);
  }
}

export function readWaveTickets(payload: unknown): { parsed: boolean; tickets: WaveTicket[] } {
  if (payload == null) return { parsed: false, tickets: [] };
  if (typeof payload === "string") {
    try {
      return readWaveTickets(JSON.parse(payload) as unknown);
    } catch {
      return { parsed: false, tickets: [] };
    }
  }
  const tickets: WaveTicket[] = [];
  collectTickets(payload, tickets);
  const unique = new Map(tickets.map((ticket) => [ticket.remoteOrderId, ticket]));
  if (Array.isArray(payload) || asRecord(payload)) return { parsed: true, tickets: [...unique.values()] };
  return { parsed: false, tickets: [] };
}

/** Wave X One fingerprints are even-length hex plus `_` and the account id. */
export function isValidWaveXOneFingerprint(value: string | null | undefined): boolean {
  const match = typeof value === "string" ? /^([0-9a-f]+)_([1-9][0-9]*)$/i.exec(value.trim()) : null;
  return Boolean(match && match[1].length % 2 === 0);
}

export function readFingerprint(payload: unknown): string | null {
  if (typeof payload === "string") {
    const match = payload.match(/[A-Fa-f0-9]{8,}_[A-Za-z0-9]+/);
    return match?.[0] ?? null;
  }
  const row = asRecord(payload);
  if (!row) return null;
  for (const key of ["fingerprint", "fingerPrint", "finger_print"]) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  if (row.data) return readFingerprint(row.data);
  if (row.result) return readFingerprint(row.result);
  return null;
}

export function readAccountRef(payload: unknown, token?: string): string | null {
  if (Array.isArray(payload)) {
    if (token) {
      const match = payload.find((item) => {
        const row = asRecord(item);
        return row && String(row.token ?? "") === token;
      });
      if (match) return readAccountRef(match);
    }
    if (payload[0]) return readAccountRef(payload[0]);
    return null;
  }
  const row = asRecord(payload);
  if (!row) {
    return null;
  }
  for (const key of ["account_id", "accountId", "accountid", "id"]) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  if (Array.isArray(row.accounts) && row.accounts[0]) return readAccountRef(row.accounts, token);
  if (Array.isArray(row.data) && row.data[0]) return readAccountRef(row.data, token);
  if (row.data) return readAccountRef(row.data, token);
  return null;
}

async function parseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export async function callWaveXOne(
  account: Pick<ExchangeAccount, "baseUrl" | "token">,
  key: EndpointKey,
  params: Record<string, string | number | null | undefined>
): Promise<unknown> {
  const spec = getEndpointSpec(key);
  const query: Record<string, string> = {};
  for (const name of spec.params ?? []) {
    const value = params[name];
    if (value === undefined || value === null) continue;
    query[name] = String(value);
  }
  if (spec.params?.includes("token") && !query.token) query.token = account.token;

  const url = waveXOneTradingUrl(account.baseUrl, spec, query);
  const headers: Record<string, string> = {};
  if (!spec.unauthenticated) headers.Authorization = `Bearer ${account.token}`;

  let body: BodyInit | undefined;
  if (spec.method === "POST") {
    if (spec.encoding === "json") {
      headers["content-type"] = "application/json";
      body = JSON.stringify(query);
    } else {
      headers["content-type"] = "application/x-www-form-urlencoded";
      body = new URLSearchParams(query).toString();
    }
  }

  const response = await fetch(url, {
    method: spec.method,
    headers,
    body,
    cache: "no-store",
  });
  const payload = await parseBody(response);
  if (!response.ok) {
    const detail = typeof payload === "string" ? payload.slice(0, 180) : JSON.stringify(payload).slice(0, 180);
    throw new ExchangeRequestError(detail || `Wave X One ${spec.name} failed`, response.status);
  }
  const failure = readWaveXOneFailure(payload);
  if (failure) throw new ExchangeRequestError(failure, 502);
  return payload;
}

export async function ensureWaveXOneFingerprint(account: ExchangeAccount): Promise<{
  fingerprint: string;
  accountRef: string | null;
}> {
  if (isValidWaveXOneFingerprint(account.fingerprint)) {
    return { fingerprint: account.fingerprint as string, accountRef: account.accountRef };
  }

  let accountRef = account.accountRef;
  if (!accountRef) {
    try {
      const list = await callWaveXOne(account, "accountList", { token: account.token });
      accountRef = readAccountRef(list, account.token);
    } catch {
      // accountList is optional when the user already saved a usable fingerprint.
    }
  }
  if (!accountRef) {
    try {
      const user = await callWaveXOne(account, "getUser", { token: account.token });
      accountRef = readAccountRef(user);
    } catch {
      // Fall through to the fingerprint error below.
    }
  }
  if (!accountRef) {
    throw new ExchangeRequestError("Could not read the Wave X One account id for this token", 400);
  }

  const created = await callWaveXOne(account, "createFingerprint", {
    token: account.token,
    account_id: accountRef,
  });
  const fingerprint = readFingerprint(created);
  if (!fingerprint || !isValidWaveXOneFingerprint(fingerprint)) {
    throw new ExchangeRequestError("Wave X One did not return a fingerprint", 502);
  }
  return { fingerprint, accountRef };
}

export function waveOrderType(kind: "market" | "pending", orderTypeLabel: string): string {
  if (kind === "market") return "market";
  return /stop/i.test(orderTypeLabel) ? "stop" : "limit";
}
