import { requireApiUser } from "@/lib/auth/dal";
import { orderLedgerIsEmpty, readOrderLedger, writeOrderLedger } from "@/lib/db/ordersDb";
import type {
  CancelledChartOrder,
  ChartOrder,
  ClosedChartOrder,
  OrderLedgerSnapshot,
  PillDisplayMode,
  PriceAlert,
} from "@/lib/engine/chartOrders";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object";
}

function asOrders(value: unknown): ChartOrder[] {
  return Array.isArray(value) ? (value as ChartOrder[]) : [];
}

function asHistory(value: unknown): ClosedChartOrder[] {
  return Array.isArray(value) ? (value as ClosedChartOrder[]) : [];
}

function asCancelled(value: unknown): CancelledChartOrder[] {
  return Array.isArray(value) ? (value as CancelledChartOrder[]) : [];
}

function asAlerts(value: unknown): PriceAlert[] {
  return Array.isArray(value) ? (value as PriceAlert[]) : [];
}

function parseSnapshot(body: unknown): OrderLedgerSnapshot | null {
  if (!isRecord(body)) return null;
  const pillDisplay: PillDisplayMode = body.pillDisplay === "pips" ? "pips" : "usd";
  return {
    orders: asOrders(body.orders),
    history: asHistory(body.history),
    cancelled: asCancelled(body.cancelled),
    priceAlerts: asAlerts(body.priceAlerts),
    defaultLeverage: typeof body.defaultLeverage === "number" ? body.defaultLeverage : 100,
    pillDisplay,
    showZoneFill: body.showZoneFill !== false,
    zoneBox: parseZoneBox(body.zoneBox),
  };
}

function parseZoneBox(value: unknown): OrderLedgerSnapshot["zoneBox"] {
  if (value === null) return null;
  if (!isRecord(value)) return undefined;
  if (typeof value.leftRatio === "number" && typeof value.rightRatio === "number") {
    return { leftRatio: value.leftRatio, rightRatio: value.rightRatio };
  }
  return undefined;
}

export async function GET() {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  try {
    return Response.json(
      { ...(await readOrderLedger(auth.user.id)), empty: await orderLedgerIsEmpty(auth.user.id) },
      { headers: { "cache-control": "no-store" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read orders";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const auth = await requireApiUser();
  if ("response" in auth) return auth.response;
  try {
    const snapshot = parseSnapshot(await request.json());
    if (!snapshot) return Response.json({ error: "Invalid order snapshot" }, { status: 400 });
    return Response.json(await writeOrderLedger(auth.user.id, snapshot), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save orders";
    return Response.json({ error: message }, { status: 500 });
  }
}
