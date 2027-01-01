import type { ExchangeProviderDef } from "@/lib/exchange/providers";

export type DrawerView = "list" | "add-exchange" | "add-account" | "edit-account";

export interface AccountFormState {
  name: string;
  token: string;
  fingerprint: string;
  slippagePips: string;
  slippageUnit: "pips" | "points";
  makeDefault: boolean;
}

export const EMPTY_ACCOUNT_FORM: AccountFormState = {
  name: "",
  token: "",
  fingerprint: "",
  slippagePips: "0",
  slippageUnit: "pips",
  makeDefault: true,
};

export const EXCHANGE_PAGE_SIZE = 5;

export type { ExchangeProviderDef };
