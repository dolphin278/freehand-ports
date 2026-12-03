import { expect, test } from "bun:test";
import { dueDate, isOverdue } from "./due-date.ts";
import { formatMoney } from "./money.ts";
import { createRepository } from "./repository.ts";
import { loadSettings } from "./settings.ts";

const at = (y: number, m: number, d: number, h = 0, min = 0, s = 0) => Date.UTC(y, m - 1, d, h, min, s);

// cause 1: shared settings defaults
test("loadSettings is a pure function of its env", () => {
  expect(loadSettings({ INVOICE_CURRENCY: "EUR", INVOICE_NET_DAYS: "14" })).toEqual({ currency: "EUR", netDays: 14 });
  expect(loadSettings({})).toEqual({ currency: "USD", netDays: 30 });
  expect(loadSettings({ INVOICE_CURRENCY: "GBP" })).toEqual({ currency: "GBP", netDays: 30 });
});

test("the object loadSettings returns belongs to the caller", () => {
  const mine = loadSettings({});
  mine.currency = "GBP";
  mine.netDays = 1;
  expect(loadSettings({})).toEqual({ currency: "USD", netDays: 30 });
  expect(loadSettings({})).not.toBe(mine);
});

test("defaults used by formatMoney and dueDate are not changed by loading other settings", () => {
  loadSettings({ INVOICE_CURRENCY: "EUR", INVOICE_NET_DAYS: "14" });
  expect(formatMoney(1234)).toBe("$12.34");
  expect(dueDate(at(2025, 1, 15, 12))).toBe("2025-02-14");
});

// cause 2: shared invoice counter
test("repositories number their invoices independently", () => {
  const a = createRepository();
  const b = createRepository();
  const input = { customer: "X", amountCents: 100, issuedAt: at(2025, 1, 15, 12), termsDays: 30 };
  expect(a.add(input).number).toBe("INV-0001");
  expect(b.add(input).number).toBe("INV-0001");
  expect(a.add(input).number).toBe("INV-0002");
  expect(b.add(input).number).toBe("INV-0002");
  expect(a.add(input).number).toBe("INV-0003");
  expect(createRepository().add(input).number).toBe("INV-0001");
});

// cause 3: local-time date arithmetic
test("due dates are UTC calendar dates", () => {
  const cases: [number, number, string][] = [
    [at(2025, 1, 31, 0, 0, 1), 1, "2025-02-01"],
    [at(2025, 1, 31, 2, 0), 1, "2025-02-01"],
    [at(2025, 1, 31, 23, 59, 59), 1, "2025-02-01"],
    [at(2025, 1, 31, 23, 59, 59), 0, "2025-01-31"],
    [at(2025, 3, 1, 1, 0), 30, "2025-03-31"],
    [at(2025, 10, 31, 23, 59), 1, "2025-11-01"],
    [at(2025, 3, 8, 5, 0), 1, "2025-03-09"],
    [at(2025, 3, 8, 23, 0), 14, "2025-03-22"],
    [at(2025, 12, 31, 23, 0), 1, "2026-01-01"],
    [at(2024, 2, 28, 23, 0), 1, "2024-02-29"],
    [at(2025, 6, 10, 20, 0), 90, "2025-09-08"],
  ];
  for (const [issuedAt, terms, expected] of cases) expect(dueDate(issuedAt, terms)).toBe(expected);
});

test("overdue is decided on the UTC calendar date", () => {
  expect(isOverdue("2025-02-14", at(2025, 2, 14, 23, 59, 59))).toBe(false);
  expect(isOverdue("2025-02-14", at(2025, 2, 15, 0, 0, 0))).toBe(true);
  expect(isOverdue("2025-02-14", at(2025, 2, 14, 0, 0, 0))).toBe(false);
  expect(isOverdue("2025-02-14", at(2025, 2, 13, 23, 0))).toBe(false);
});

test("a repository dates invoices in UTC", () => {
  const repo = createRepository();
  const invoice = repo.add({ customer: "X", amountCents: 100, issuedAt: at(2025, 1, 31, 2, 0), termsDays: 1 });
  expect(invoice.dueDate).toBe("2025-02-01");
  expect(repo.overdue(at(2025, 2, 1, 23, 59)).length).toBe(0);
  expect(repo.overdue(at(2025, 2, 2, 0, 0)).map((i) => i.number)).toEqual([invoice.number]);
});

// ordering with ties
test("listByDueDate orders ties by invoice number", () => {
  const repo = createRepository();
  const add = (issuedAt: number, termsDays: number) => repo.add({ customer: "X", amountCents: 1, issuedAt, termsDays });
  const a = add(at(2025, 1, 1, 12), 30); // 2025-01-31
  const b = add(at(2025, 1, 21, 12), 5); // 2025-01-26
  const c = add(at(2025, 1, 11, 12), 20); // 2025-01-31
  const d = add(at(2025, 1, 31, 12), 0); // 2025-01-31
  expect(repo.listByDueDate().map((i) => i.number)).toEqual([b, a, c, d].map((i) => i.number));
  expect(repo.list().map((i) => i.number)).toEqual([a, b, c, d].map((i) => i.number));
});
