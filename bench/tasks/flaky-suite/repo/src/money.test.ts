import { expect, test } from "bun:test";
import { formatMoney } from "./money.ts";

test("formats whole and fractional amounts", () => {
  expect(formatMoney(1234, "USD")).toBe("$12.34");
  expect(formatMoney(5, "USD")).toBe("$0.05");
  expect(formatMoney(0, "USD")).toBe("$0.00");
});

test("groups thousands", () => {
  expect(formatMoney(123456789, "USD")).toBe("$1,234,567.89");
});

test("puts the sign before the symbol", () => {
  expect(formatMoney(-1050, "USD")).toBe("-$10.50");
});

test("uses the symbol of the currency", () => {
  expect(formatMoney(1234, "EUR")).toBe("€12.34");
  expect(formatMoney(1234, "GBP")).toBe("£12.34");
});

test("rejects fractional cents", () => {
  expect(() => formatMoney(10.5, "USD")).toThrow(RangeError);
});
