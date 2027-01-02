import type { ClosedChartOrder } from "@/lib/engine/chartOrders";
import type { StrategyProfile } from "@/lib/engine/strategyProfiles";

export function closedStrategyTrades(profile: StrategyProfile, history: ClosedChartOrder[]): ClosedChartOrder[] {
  return history.filter((order) => order.algo && (order.strategyLabel ?? "").includes(profile.name));
}
