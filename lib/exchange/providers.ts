import { DEFAULT_WAVEXONE_URL, type ExchangeProvider } from "@/lib/exchange/types";

export type ExchangeFieldKey = "token" | "fingerprint";

export interface ExchangeProviderField {
  key: ExchangeFieldKey;
  label: string;
  type: "text" | "password";
  required?: boolean;
  placeholder?: string;
}

export interface ExchangeProviderDef {
  id: ExchangeProvider;
  label: string;
  defaultUrl: string;
  live: boolean;
  hint: string;
  fields: ExchangeProviderField[];
}

export const EXCHANGE_CATALOG: ExchangeProviderDef[] = [
  {
    id: "wavexone",
    label: "Wave X One",
    defaultUrl: DEFAULT_WAVEXONE_URL,
    live: true,
    hint: "Place uses /trade/placeorder.php with the account token.",
    fields: [
      {
        key: "token",
        label: "Token",
        type: "password",
        required: true,
        placeholder: "Account token",
      },
      {
        key: "fingerprint",
        label: "Fingerprint",
        type: "text",
        placeholder: "Filled automatically when the exchange returns it",
      },
    ],
  },
  {
    id: "custom",
    label: "Custom exchange",
    defaultUrl: "",
    live: false,
    hint: "Save any exchange URL and token now. Live trading starts when that adapter is added.",
    fields: [
      {
        key: "token",
        label: "Token",
        type: "password",
        required: true,
        placeholder: "Account token or API key",
      },
    ],
  },
];

export function getExchangeProvider(id: string | undefined | null): ExchangeProviderDef | null {
  if (!id) return null;
  return EXCHANGE_CATALOG.find((provider) => provider.id === id) ?? null;
}

export function requireExchangeProvider(id: string | undefined | null): ExchangeProviderDef {
  const provider = getExchangeProvider(id);
  if (!provider) throw new Error("Choose an exchange from the catalog");
  return provider;
}
