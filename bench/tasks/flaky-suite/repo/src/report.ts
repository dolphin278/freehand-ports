import { formatMoney } from "./money.ts";
import type { Currency } from "./settings.ts";
import type { Invoice } from "./repository.ts";

/** One line per invoice, then a total line. Amounts use `currency`, or the configured one. */
export function renderStatement(invoices: readonly Invoice[], currency?: Currency): string {
  const lines = invoices.map(
    (i) => `${i.number}  ${i.customer}  ${formatMoney(i.amountCents, currency)}  due ${i.dueDate}`,
  );
  const total = invoices.reduce((sum, i) => sum + i.amountCents, 0);
  lines.push(`Total  ${formatMoney(total, currency)}`);
  return lines.join("\n");
}
