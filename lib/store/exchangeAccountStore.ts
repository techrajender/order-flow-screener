import { create } from "zustand";
import { EXCHANGE_CATALOG, type ExchangeProviderDef } from "@/lib/exchange/providers";
import type { ExchangeConnection, PublicExchangeAccount } from "@/lib/exchange/types";

interface ExchangeAccountStore {
  exchanges: ExchangeConnection[];
  accounts: PublicExchangeAccount[];
  catalog: ExchangeProviderDef[];
  drawerOpen: boolean;
  loaded: boolean;
  setDrawerOpen: (open: boolean) => void;
  setWorkspace: (exchanges: ExchangeConnection[], accounts: PublicExchangeAccount[], catalog?: ExchangeProviderDef[]) => void;
  activeAccount: () => PublicExchangeAccount | null;
}

export const useExchangeAccountStore = create<ExchangeAccountStore>((set, get) => ({
  exchanges: [],
  accounts: [],
  catalog: EXCHANGE_CATALOG,
  drawerOpen: false,
  loaded: false,
  setDrawerOpen: (open) => set({ drawerOpen: open }),
  setWorkspace: (exchanges, accounts, catalog) =>
    set({ exchanges, accounts, catalog: catalog ?? get().catalog, loaded: true }),
  activeAccount: () => get().accounts.find((account) => account.active) ?? null,
}));

export async function refreshExchangeAccounts(): Promise<PublicExchangeAccount[]> {
  const [exchangeResponse, accountResponse] = await Promise.all([
    fetch("/api/exchanges", { cache: "no-store" }),
    fetch("/api/accounts", { cache: "no-store" }),
  ]);
  if (!exchangeResponse.ok || !accountResponse.ok) throw new Error("Could not load accounts");
  const exchangeBody = (await exchangeResponse.json()) as {
    exchanges?: ExchangeConnection[];
    catalog?: ExchangeProviderDef[];
  };
  const accountBody = (await accountResponse.json()) as { accounts?: PublicExchangeAccount[] };
  const exchanges = Array.isArray(exchangeBody.exchanges) ? exchangeBody.exchanges : [];
  const accounts = Array.isArray(accountBody.accounts) ? accountBody.accounts : [];
  useExchangeAccountStore.getState().setWorkspace(exchanges, accounts, exchangeBody.catalog);
  return accounts;
}
