/// <reference lib="webworker" />

import {
  decideSmcExecution,
  type SmcExecutionCommand,
  type SmcOpenTrade,
  type SmcStrategySettings,
  type SmcTradeSignal,
} from "@/lib/engine/smcStrategy";

export interface SmcExecutionWorkerRequest {
  id: number;
  settings: SmcStrategySettings;
  symbol: string;
  signal: SmcTradeSignal;
  price: number;
  openTrades: SmcOpenTrade[];
  lastEntryAt?: number;
  now?: number;
}

self.onmessage = (event: MessageEvent<SmcExecutionWorkerRequest>) => {
  const request = event.data;
  const command: SmcExecutionCommand = decideSmcExecution(request);
  self.postMessage({ id: request.id, command });
};
