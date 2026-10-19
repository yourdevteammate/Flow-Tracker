import { describe, expect, it } from "vitest";
import { buildCsv, groupEntries, inRange, totals, weekGrids, weekOf, type ExportEntry } from "./export";

const e = (date: string, seconds: number, project = "Alpha", billable = true): ExportEntry => ({
  id: date + seconds,
  person: "Ali",
  date,
  project,
  client: "",
  task: "Design",
  description: "",
  startedAt: null,
  endedAt: null,
  seconds,
  billable,
  status: "draft",
});

describe("timesheet export", () => {
  it("time belongs to the week of its own date (Monday weeks)", () => {
    expect(weekOf("2026-10-19", 1)).toBe("2026-10-19"); // Monday
    expect(weekOf("2026-10-18", 1)).toBe("2026-10-12"); // Sunday → previous week
    expect(weekOf("2026-10-18", 0)).toBe("2026-10-18"); // Sunday-start week
  });

  it("1–15 October range includes both ends and nothing outside", () => {
    expect(inRange("2026-10-01", "2026-10-01", "2026-10-15")).toBe(true);
    expect(inRange("2026-10-15", "2026-10-01", "2026-10-15")).toBe(true);
    expect(inRange("2026-09-30", "2026-10-01", "2026-10-15")).toBe(false);
    expect(inRange("2026-10-16", "2026-10-01", "2026-10-15")).toBe(false);
  });

  it("groups by week and sums subtotals", () => {
    const g = groupEntries([e("2026-10-01", 3600), e("2026-10-06", 1800), e("2026-10-07", 1800)], "week");
    expect(g.map((x) => [x.key, x.seconds])).toEqual([
      ["2026-09-28", 3600],
      ["2026-10-05", 3600],
    ]);
  });

  it("splits billable and non-billable and totals by project", () => {
    const t = totals([e("2026-10-01", 3600), e("2026-10-02", 1800, "Beta", false)]);
    expect(t.seconds).toBe(5400);
    expect(t.billableSeconds).toBe(3600);
    expect(t.nonBillableSeconds).toBe(1800);
    expect(t.byProject[0]).toEqual({ project: "Alpha", seconds: 3600 });
  });

  it("week grid places hours on the right weekday", () => {
    const [w] = weekGrids([e("2026-10-07", 7200)]);
    expect(w!.dayTotals).toEqual([0, 0, 7200, 0, 0, 0, 0]);
  });

  it("CSV ends with a grand total in hours", () => {
    const csv = buildCsv([e("2026-10-01", 5400)]);
    expect(csv.trim().split("\n").at(-1)).toContain("1.5");
  });
});
