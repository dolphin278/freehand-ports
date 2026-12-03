/** Invoice numbers look like `INV-0001`: a sequence counted from one, zero-padded to four digits. */
export function formatInvoiceNumber(sequence: number): string {
  return `INV-${String(sequence).padStart(4, "0")}`;
}

let sequence = 0;

/** The next invoice number: INV-0001, then INV-0002, and so on. */
export function nextInvoiceNumber(): string {
  sequence += 1;
  return formatInvoiceNumber(sequence);
}
