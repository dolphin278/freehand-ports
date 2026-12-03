import { dueDate, isOverdue } from "./due-date.ts";
import { createNumbering } from "./numbering.ts";

export interface InvoiceInput {
  customer: string;
  amountCents: number;
  /** Instant of issue, milliseconds since the epoch. */
  issuedAt: number;
  /** Payment terms in days; defaults to the configured net days. */
  termsDays?: number;
}

export interface Invoice {
  number: string;
  customer: string;
  amountCents: number;
  issuedAt: number;
  dueDate: string;
}

export interface Repository {
  /** Stores a new invoice and gives it the next number. */
  add(input: InvoiceInput): Invoice;
  get(number: string): Invoice | undefined;
  /** In the order added. */
  list(): Invoice[];
  /** Earliest due date first; invoices due the same day by number. */
  listByDueDate(): Invoice[];
  /** Invoices past due at `now`, in the order added. */
  overdue(now: number): Invoice[];
}

export function createRepository(): Repository {
  const invoices = new Map<string, Invoice>();
  const numbering = createNumbering();
  return {
    add(input) {
      const invoice: Invoice = {
        number: numbering.next(),
        customer: input.customer,
        amountCents: input.amountCents,
        issuedAt: input.issuedAt,
        dueDate: dueDate(input.issuedAt, input.termsDays),
      };
      invoices.set(invoice.number, invoice);
      return invoice;
    },
    get: (number) => invoices.get(number),
    list: () => [...invoices.values()],
    listByDueDate: () =>
      [...invoices.values()].sort((a, b) =>
        a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.number < b.number ? -1 : a.number > b.number ? 1 : 0,
      ),
    overdue: (now) => [...invoices.values()].filter((invoice) => isOverdue(invoice.dueDate, now)),
  };
}
