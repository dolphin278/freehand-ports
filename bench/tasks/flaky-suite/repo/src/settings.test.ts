import { expect, test } from "bun:test";
import { dueDate } from "./due-date.ts";
import { formatMoney } from "./money.ts";
import { loadSettings } from "./settings.ts";

test("money and due dates follow the default settings", () => {
  expect(formatMoney(1234)).toBe("$12.34");
  expect(dueDate(Date.UTC(2025, 0, 15, 12))).toBe("2025-02-14");
});

test("an empty environment gives the defaults", () => {
  expect(loadSettings({})).toEqual({ currency: "USD", netDays: 30 });
});

test("a variable that is not set keeps its default", () => {
  expect(loadSettings({ INVOICE_CURRENCY: "GBP" }).netDays).toBe(30);
});

test("reads currency and net days from the environment", () => {
  expect(loadSettings({ INVOICE_CURRENCY: "EUR", INVOICE_NET_DAYS: "14" })).toEqual({ currency: "EUR", netDays: 14 });
});

test("rejects an unknown currency", () => {
  expect(() => loadSettings({ INVOICE_CURRENCY: "XYZ" })).toThrow(RangeError);
});

test("rejects invalid net days", () => {
  expect(() => loadSettings({ INVOICE_NET_DAYS: "0" })).toThrow(RangeError);
  expect(() => loadSettings({ INVOICE_NET_DAYS: "soon" })).toThrow(RangeError);
});
