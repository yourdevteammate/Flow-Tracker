/**
 * Pure timesheet-export logic (no I/O). A time record always belongs to the
 * week of its own entry date — never to the task's dates.
 */

export interface ExportEntry {
  id: string;
  person: string;
  date: string; // YYYY-MM-DD (workspace-local calendar day)
  project: string;
  client: string;
  task: string;
  description: string;
  startedAt: string | null;
  endedAt: string | null;
  seconds: number;
  billable: boolean;
  status: string;
}

export type ExportGroupBy = "week" | "day" | "project";

const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
};
const fmt = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(iso: string, days: number): string {
  const d = parse(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return fmt(d);
}

/** First day of the week containing `iso`. weekStart: 0 = Sunday, 1 = Monday. */
export function weekOf(iso: string, weekStart = 1): string {
  const d = parse(iso);
  const diff = (d.getUTCDay() - weekStart + 7) % 7;
  d.setUTCDate(d.getUTCDate() - diff);
  return fmt(d);
}

export function inRange(iso: string, from: string, to: string) {
  return iso >= from && iso <= to;
}

export const hours = (seconds: number) => Math.round((seconds / 3600) * 100) / 100;

export interface ExportGroup {
  key: string;
  label: string;
  entries: ExportEntry[];
  seconds: number;
}

export function groupEntries(
  entries: ExportEntry[],
  by: ExportGroupBy,
  weekStart = 1,
): ExportGroup[] {
  const map = new Map<string, ExportGroup>();
  for (const e of entries) {
    const key = by === "week" ? weekOf(e.date, weekStart) : by === "day" ? e.date : e.project;
    const label =
      by === "week" ? `Week of ${key} – ${addDays(key, 6)}` : by === "day" ? key : key || "No project";
    const g = map.get(key) ?? { key, label, entries: [], seconds: 0 };
    g.entries.push(e);
    g.seconds += e.seconds;
    map.set(key, g);
  }
  const groups = [...map.values()];
  for (const g of groups) g.entries.sort((a, b) => a.date.localeCompare(b.date));
  return groups.sort((a, b) => a.key.localeCompare(b.key));
}

export interface ExportTotals {
  seconds: number;
  billableSeconds: number;
  nonBillableSeconds: number;
  byProject: { project: string; seconds: number }[];
}

export function totals(entries: ExportEntry[]): ExportTotals {
  let seconds = 0;
  let billableSeconds = 0;
  const proj = new Map<string, number>();
  for (const e of entries) {
    seconds += e.seconds;
    if (e.billable) billableSeconds += e.seconds;
    const p = e.project || "No project";
    proj.set(p, (proj.get(p) ?? 0) + e.seconds);
  }
  return {
    seconds,
    billableSeconds,
    nonBillableSeconds: seconds - billableSeconds,
    byProject: [...proj.entries()]
      .map(([project, s]) => ({ project, seconds: s }))
      .sort((a, b) => b.seconds - a.seconds),
  };
}

export interface WeekGrid {
  weekStart: string;
  days: string[];
  rows: { label: string; perDay: number[]; seconds: number }[];
  dayTotals: number[];
  seconds: number;
}

/** Mon–Sun (or workspace week) grid per task, one per week in the export. */
export function weekGrids(entries: ExportEntry[], weekStart = 1): WeekGrid[] {
  return groupEntries(entries, "week", weekStart).map((g) => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(g.key, i));
    const rows = new Map<string, number[]>();
    for (const e of g.entries) {
      const label = [e.project || "No project", e.task].filter(Boolean).join(" · ");
      const arr = rows.get(label) ?? Array(7).fill(0);
      arr[days.indexOf(e.date)] += e.seconds;
      rows.set(label, arr);
    }
    const out = [...rows.entries()].map(([label, perDay]) => ({
      label,
      perDay,
      seconds: perDay.reduce((a, b) => a + b, 0),
    }));
    const dayTotals = days.map((_, i) => out.reduce((a, r) => a + r.perDay[i]!, 0));
    return { weekStart: g.key, days, rows: out, dayTotals, seconds: g.seconds };
  });
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const EXPORT_COLUMNS = [
  "Person",
  "Date",
  "Week",
  "Project",
  "Client",
  "Task",
  "Description",
  "Start",
  "End",
  "Hours",
  "Billable",
  "Status",
] as const;

const clock = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : "";

export function entryRow(e: ExportEntry, weekStart = 1): (string | number)[] {
  return [
    e.person,
    e.date,
    weekOf(e.date, weekStart),
    e.project,
    e.client,
    e.task,
    e.description,
    clock(e.startedAt),
    clock(e.endedAt),
    hours(e.seconds),
    e.billable ? "Yes" : "No",
    e.status,
  ];
}

export function buildCsv(entries: ExportEntry[], weekStart = 1): string {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.person.localeCompare(b.person));
  const lines = [EXPORT_COLUMNS.join(",")];
  for (const e of sorted) lines.push(entryRow(e, weekStart).map(csvCell).join(","));
  lines.push(["Total", "", "", "", "", "", "", "", "", hours(totals(entries).seconds), "", ""].join(","));
  return "\uFEFF" + lines.join("\n");
}

export type RangePreset =
  | "this_week" | "last_week" | "last_7" | "last_15" | "this_month" | "last_month" | "last_30" | "last_n" | "custom";

export const MAX_RANGE_DAYS = 366;

/** Inclusive day count between two ISO dates. */
export function daysBetween(from: string, to: string): number {
  return Math.round((parse(to).getTime() - parse(from).getTime()) / 86_400_000) + 1;
}

/** Resolve a preset to [from, to] (inclusive). `today` is YYYY-MM-DD. */
export function rangeFor(p: RangePreset, today: string, weekStart = 1, nDays = 15): [string, string] {
  const wk = weekOf(today, weekStart);
  const [y, m] = today.split("-").map(Number) as [number, number];
  const monthStart = (yy: number, mm: number) => fmt(new Date(Date.UTC(yy, mm - 1, 1)));
  const monthEnd = (yy: number, mm: number) => fmt(new Date(Date.UTC(yy, mm, 0)));
  const lastN = (n: number) => [addDays(today, -(Math.max(1, Math.floor(n)) - 1)), today] as [string, string];
  switch (p) {
    case "this_week": return [wk, addDays(wk, 6)];
    case "last_week": return [addDays(wk, -7), addDays(wk, -1)];
    case "last_7": return lastN(7);
    case "last_15": return lastN(15);
    case "last_30": return lastN(30);
    case "last_n": return lastN(nDays);
    case "this_month": return [monthStart(y, m), monthEnd(y, m)];
    case "last_month": return [monthStart(y, m - 1), monthEnd(y, m - 1)];
    default: return [today, today];
  }
}

/** null when valid, otherwise a user-facing reason. */
export function validateRange(from: string, to: string): string | null {
  if (!from || !to) return "Choose a start and end date";
  if (from > to) return "End date is before start date";
  if (daysBetween(from, to) > MAX_RANGE_DAYS) return "Choose a range of one year or less";
  return null;
}
