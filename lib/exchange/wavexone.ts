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
  // Live Wave X One trading calls use /trade/{name}.php, as in
  // https://trade.wavexone.com/trade/placeorder.php?type=market&bs=buy&...
  const path =
    spec.transport === "charting"
      ? `/charting/${spec.name}`
      : spec.transport === "portal"
        ? `/portal/${spec.name}`
        : `/trade/${spec.name}.php`;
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
    const match = payload.match(/"?(?:order_id|orderId|orderID|id)"?\s*[:=]\s*"?([A-Za-z0-9_-]+)/i);
    return match?.[1] ?? null;
  }
  const row = asRecord(payload);
  if (!row) return null;
  for (const key of ["order_id", "orderId", "orderID", "id", "ticket"]) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  if (row.data) return readRemoteId(row.data);
  if (row.result) return readRemoteId(row.result);
  return null;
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

export function readAccountRef(payload: unknown): string | null {
  const row = asRecord(payload);
  if (!row) {
    if (Array.isArray(payload) && payload[0]) return readAccountRef(payload[0]);
    return null;
  }
  for (const key of ["account_id", "accountId", "accountid", "id"]) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  if (Array.isArray(row.accounts) && row.accounts[0]) return readAccountRef(row.accounts[0]);
  if (Array.isArray(row.data) && row.data[0]) return readAccountRef(row.data[0]);
  if (row.data) return readAccountRef(row.data);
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
  return payload;
}

export async function ensureWaveXOneFingerprint(account: ExchangeAccount): Promise<{
  fingerprint: string;
  accountRef: string | null;
}> {
  if (account.fingerprint) {
    return { fingerprint: account.fingerprint, accountRef: account.accountRef };
  }

  let accountRef = account.accountRef;
  if (!accountRef) {
    try {
      const list = await callWaveXOne(account, "accountList", { token: account.token });
      accountRef = readAccountRef(list);
    } catch {
      // accountList is optional when the user already saved a fingerprint.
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
  if (!fingerprint) {
    throw new ExchangeRequestError("Wave X One did not return a fingerprint", 502);
  }
  return { fingerprint, accountRef };
}

export function waveOrderType(kind: "market" | "pending", orderTypeLabel: string): string {
  if (kind === "market") return "market";
  return /stop/i.test(orderTypeLabel) ? "stop" : "limit";
}
