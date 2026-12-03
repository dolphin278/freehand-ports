import { expect, test } from "bun:test";
import { dueDate, isOverdue } from "./due-date.ts";

test("adds the terms to the issue date", () => {
  expect(dueDate(Date.UTC(2025, 0, 15, 12), 30)).toBe("2025-02-14");
});

test("rolls over month and year ends", () => {
  expect(dueDate(Date.UTC(2025, 11, 20, 12), 30)).toBe("2026-01-19");
});

test("counts the leap day", () => {
  expect(dueDate(Date.UTC(2024, 1, 1, 12), 30)).toBe("2024-03-02");
  expect(dueDate(Date.UTC(2025, 1, 1, 12), 30)).toBe("2025-03-03");
});

test("an invoice issued just after midnight is dated that day", () => {
  expect(dueDate(Date.UTC(2025, 0, 31, 0, 30), 1)).toBe("2025-02-01");
});

test("an invoice issued just before midnight is dated that day", () => {
  expect(dueDate(Date.UTC(2025, 0, 31, 23, 30), 1)).toBe("2025-02-01");
});

test("zero terms fall due on the issue date", () => {
  expect(dueDate(Date.UTC(2025, 5, 10, 8), 0)).toBe("2025-06-10");
});

test("an invoice is not overdue on its due date", () => {
  expect(isOverdue("2025-02-14", Date.UTC(2025, 1, 14, 23, 59))).toBe(false);
});

test("an invoice is overdue the day after its due date", () => {
  expect(isOverdue("2025-02-14", Date.UTC(2025, 1, 15, 0, 1))).toBe(true);
});
