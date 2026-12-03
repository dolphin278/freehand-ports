/** Invoice numbers look like `INV-0001`: a sequence counted from one, zero-padded to four digits. */
export function formatInvoiceNumber(sequence: number): string {
  return `INV-${String(sequence).padStart(4, "0")}`;
}

/** A counter of its own: INV-0001, then INV-0002, and so on. Each repository owns one. */
export function createNumbering(): { next(): string } {
  let sequence = 0;
  return {
    next() {
      sequence += 1;
      return formatInvoiceNumber(sequence);
    },
  };
}
