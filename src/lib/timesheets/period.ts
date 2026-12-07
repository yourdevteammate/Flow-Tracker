import { addDaysISO, fromISODate, toISODate, weekStartISO } from "@/lib/time/api";

export type TimesheetPeriodKind = "weekly" | "semi_monthly" | "monthly";

export const TIMESHEET_PERIOD_LABEL: Record<TimesheetPeriodKind, string> = {
  weekly: "Weekly",
  semi_monthly: "Half-month (1st–15th, 16th–end)",
  monthly: "Monthly",
};

export const isTimesheetPeriodKind = (v: unknown): v is TimesheetPeriodKind =>
  v === "weekly" || v === "semi_monthly" || v === "monthly";

/** Mirrors private.timesheet_period_bounds; the database decides on submit. */
export function periodFor(dateISO: string, kind: TimesheetPeriodKind, weekStart = 1): { start: string; end: string } {
  const d = fromISODate(dateISO);
  if (kind === "weekly") {
    const start = weekStartISO(d, weekStart);
    return { start, end: addDaysISO(start, 6) };
  }
  const y = d.getFullYear();
  const m = d.getMonth();
  const lastDay = toISODate(new Date(y, m + 1, 0));
  if (kind === "monthly") return { start: toISODate(new Date(y, m, 1)), end: lastDay };
  return d.getDate() <= 15
    ? { start: toISODate(new Date(y, m, 1)), end: toISODate(new Date(y, m, 15)) }
    : { start: toISODate(new Date(y, m, 16)), end: lastDay };
}
