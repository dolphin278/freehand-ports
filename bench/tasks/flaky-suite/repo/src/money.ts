import { loadSettings, type Currency } from "./settings.ts";

const SYMBOLS: Record<Currency, string> = { USD: "$", EUR: "€", GBP: "£" };

/** Formats an amount in minor units (cents) as e.g. `-$1,234.50`. Without a currency, the configured one is used. */
export function formatMoney(cents: number, currency: Currency = loadSettings().currency): string {
  if (!Number.isInteger(cents)) throw new RangeError(`amount must be whole cents: ${cents}`);
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const major = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const minor = String(abs % 100).padStart(2, "0");
  return `${sign}${SYMBOLS[currency]}${major}.${minor}`;
}
