/** Invoicing settings, read from environment variables. */

export type Currency = "USD" | "EUR" | "GBP";

export interface Settings {
  currency: Currency;
  /** Payment terms in days, used when an invoice does not state its own. */
  netDays: number;
}

export type Env = Readonly<Record<string, string | undefined>>;

const defaults: Settings = { currency: "USD", netDays: 30 };

const CURRENCIES: readonly Currency[] = ["USD", "EUR", "GBP"];

function isCurrency(value: string): value is Currency {
  return (CURRENCIES as readonly string[]).includes(value);
}

/**
 * `INVOICE_CURRENCY` (USD, EUR or GBP) and `INVOICE_NET_DAYS` (positive integer) override the defaults.
 * An unset variable keeps the default; an invalid one throws.
 */
export function loadSettings(env: Env = process.env): Settings {
  const overrides: Partial<Settings> = {};
  const currency = env.INVOICE_CURRENCY;
  if (currency !== undefined) {
    if (!isCurrency(currency)) throw new RangeError(`unknown currency: ${currency}`);
    overrides.currency = currency;
  }
  const netDays = env.INVOICE_NET_DAYS;
  if (netDays !== undefined) {
    const parsed = Number(netDays);
    if (!Number.isInteger(parsed) || parsed <= 0) throw new RangeError(`invalid net days: ${netDays}`);
    overrides.netDays = parsed;
  }
  return Object.assign(defaults, overrides);
}
