import { expect, test } from "bun:test";
import type { Invoice } from "./repository.ts";
import { renderStatement } from "./report.ts";

const invoice = (number: string, customer: string, amountCents: number, dueDate: string): Invoice => ({
  number,
  customer,
  amountCents,
  issuedAt: Date.UTC(2025, 0, 15, 12),
  dueDate,
});

const invoices = [invoice("INV-0001", "Acme", 150000, "2025-02-14"), invoice("INV-0002", "Globex", 2550, "2025-01-29")];

test("renders one line per invoice and a total", () => {
  expect(renderStatement(invoices, "USD").split("\n")).toEqual([
    "INV-0001  Acme  $1,500.00  due 2025-02-14",
    "INV-0002  Globex  $25.50  due 2025-01-29",
    "Total  $1,525.50",
  ]);
});

test("an empty statement has a zero total", () => {
  expect(renderStatement([], "USD")).toBe("Total  $0.00");
});

test("uses the given currency", () => {
  expect(renderStatement(invoices.slice(0, 1), "EUR")).toEndWith("Total  €1,500.00");
});
