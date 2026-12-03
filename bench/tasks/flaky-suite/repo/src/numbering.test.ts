import { expect, test } from "bun:test";
import { formatInvoiceNumber } from "./numbering.ts";

test("pads the sequence to four digits", () => {
  expect(formatInvoiceNumber(7)).toBe("INV-0007");
  expect(formatInvoiceNumber(1234)).toBe("INV-1234");
});

test("does not truncate longer sequences", () => {
  expect(formatInvoiceNumber(12345)).toBe("INV-12345");
});
