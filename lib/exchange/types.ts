import type { SlippageUnit } from "@/lib/exchange/slippage";

export type ExchangeProvider = string;
export type { SlippageUnit };

export interface ExchangeConnection {
  id: string;
  provider: ExchangeProvider;
  name: string;
  baseUrl: string;
  createdAt: number;
  updatedAt: number;
}

export interface ExchangeAccount {
  id: string;
  userId?: string;
  exchangeId: string;
  name: string;
  provider: ExchangeProvider;
  baseUrl: string;
  token: string;
  fingerprint: string | null;
  accountRef: string | null;
  slippagePips: number;
  slippageUnit: SlippageUnit;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface PublicExchangeAccount {
  id: string;
  exchangeId: string;
  name: string;
  provider: ExchangeProvider;
  baseUrl: string;
  tokenHint: string;
  fingerprint: string | null;
  accountRef: string | null;
  slippagePips: number;
  slippageUnit: SlippageUnit;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ExchangeAccountInput {
  exchangeId?: string;
  name?: string;
  provider?: ExchangeProvider;
  baseUrl: string;
  token?: string;
  fingerprint?: string | null;
  slippagePips?: number;
  slippageUnit?: SlippageUnit;
  active?: boolean;
}

export interface ExchangeConnectionInput {
  provider: ExchangeProvider;
  name?: string;
  baseUrl?: string;
}

export const DEFAULT_WAVEXONE_URL = "https://trade.wavexone.com";
