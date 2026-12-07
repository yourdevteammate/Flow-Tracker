import { addDays, endOfMonth, startOfMonth, startOfWeek, subMonths } from "date-fns";
import { toISODate } from "@/lib/time/api";

export const DASHBOARD_PERIODS = [
  "today",
  "yesterday",
  "this_week",
  "last_week",
  "this_month",
  "last_month",
] as const;
export type DashboardPeriod = (typeof DASHBOARD_PERIODS)[number];

export const PERIOD_LABEL: Record<DashboardPeriod, string> = {
  today: "Today",
  yesterday: "Yesterday",
  this_week: "This week",
  last_week: "Last week",
  this_month: "This month",
  last_month: "Last month",
};

export function isDashboardPeriod(v: unknown): v is DashboardPeriod {
  return typeof v === "string" && (DASHBOARD_PERIODS as readonly string[]).includes(v);
}

/** Inclusive local calendar range for a dashboard period (weeks start Monday). */
export function periodRange(period: DashboardPeriod, now: Date = new Date()) {
  const week = startOfWeek(now, { weekStartsOn: 1 });
  const [from, to] = (() => {
    switch (period) {
      case "today":
        return [now, now];
      case "yesterday":
        return [addDays(now, -1), addDays(now, -1)];
      case "this_week":
        return [week, addDays(week, 6)];
      case "last_week":
        return [addDays(week, -7), addDays(week, -1)];
      case "this_month":
        return [startOfMonth(now), endOfMonth(now)];
      case "last_month": {
        const m = subMonths(now, 1);
        return [startOfMonth(m), endOfMonth(m)];
      }
    }
  })();
  return { from: toISODate(from), to: toISODate(to) };
}

/** Range for a period moved back/forward by `offset` of its own unit (day, week or month). */
export function shiftedPeriodRange(period: DashboardPeriod, offset: number, now: Date = new Date()) {
  const unit = period === "today" || period === "yesterday" ? "day" : period.endsWith("week") ? "week" : "month";
  const moved =
    unit === "day" ? addDays(now, offset) : unit === "week" ? addDays(now, offset * 7) : subMonths(now, -offset);
  return periodRange(period, moved);
}
