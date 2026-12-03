import { expect, test } from "bun:test";
import { createRepository } from "./repository.ts";

const issuedAt = Date.UTC(2025, 0, 15, 12);
const add = (repo: ReturnType<typeof createRepository>, customer: string, termsDays: number) =>
  repo.add({ customer, amountCents: 100, issuedAt, termsDays });

test("numbers a repository's invoices from INV-0001", () => {
  const repo = createRepository();
  expect(add(repo, "Acme", 30).number).toBe("INV-0001");
  expect(add(repo, "Acme", 30).number).toBe("INV-0002");
});

test("computes the due date from the stated terms", () => {
  expect(add(createRepository(), "Acme", 14).dueDate).toBe("2025-01-29");
});

test("finds an invoice by number", () => {
  const repo = createRepository();
  const invoice = add(repo, "Acme", 30);
  expect(repo.get(invoice.number)).toEqual(invoice);
  expect(repo.get("INV-9999")).toBeUndefined();
});

test("lists in the order added", () => {
  const repo = createRepository();
  const a = add(repo, "A", 30);
  const b = add(repo, "B", 10);
  expect(repo.list()).toEqual([a, b]);
});

test("orders by due date, ties by number", () => {
  const repo = createRepository();
  const a = add(repo, "A", 30);
  const b = add(repo, "B", 10);
  const c = add(repo, "C", 30);
  expect(repo.listByDueDate()).toEqual([b, a, c]);
});

test("reports invoices past due", () => {
  const repo = createRepository();
  const late = add(repo, "A", 10);
  add(repo, "B", 30);
  expect(repo.overdue(Date.UTC(2025, 1, 1, 12))).toEqual([late]);
});
