import { loadSettings } from "./settings.ts";

/** Calendar dates are `YYYY-MM-DD` strings. Instants are milliseconds since the epoch. */

const pad = (n: number): string => String(n).padStart(2, "0");

function calendarDate(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** The date an invoice issued at `issuedAt` falls due, `termsDays` days after the issue date (default: the configured net days). */
export function dueDate(issuedAt: number, termsDays: number = loadSettings().netDays): string {
  const due = new Date(issuedAt);
  due.setUTCDate(due.getUTCDate() + termsDays);
  return calendarDate(due);
}

/** An invoice is overdue once today's date is after its due date; on the due date itself it is not. */
export function isOverdue(due: string, now: number): boolean {
  return calendarDate(new Date(now)) > due;
}
