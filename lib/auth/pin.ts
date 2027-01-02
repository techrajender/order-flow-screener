import { randomInt } from "node:crypto";
import { PIN_LENGTH } from "@/lib/auth/constants";

export { PIN_LENGTH };

export function isValidPin(value: string): boolean {
  return new RegExp(`^\\d{${PIN_LENGTH}}$`).test(value);
}

export function generatePin(): string {
  return String(randomInt(0, 10 ** PIN_LENGTH)).padStart(PIN_LENGTH, "0");
}
