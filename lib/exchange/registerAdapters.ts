import { registerExchangeAdapter } from "@/lib/exchange/adapter";
import { customAdapter } from "@/lib/exchange/adapters/customAdapter";
import { wavexoneAdapter } from "@/lib/exchange/adapters/wavexoneAdapter";

let registered = false;

export function ensureExchangeAdapters(): void {
  if (registered) return;
  registerExchangeAdapter(wavexoneAdapter);
  registerExchangeAdapter(customAdapter);
  registered = true;
}
