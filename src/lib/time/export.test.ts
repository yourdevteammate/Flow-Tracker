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

import { daysBetween, rangeFor, validateRange } from "./export";
describe("export date ranges", () => {
  it("last 15 days ending 19 Oct is 5–19 Oct", () => {
    expect(rangeFor("last_15", "2026-10-19")).toEqual(["2026-10-05", "2026-10-19"]);
  });
  it("last N days with N=1 is today only", () => {
    expect(rangeFor("last_n", "2026-10-19", 1, 1)).toEqual(["2026-10-19", "2026-10-19"]);
  });
  it("1–15 Oct is 15 days", () => {
    expect(daysBetween("2026-10-01", "2026-10-15")).toBe(15);
  });
  it("rejects ranges over 366 days", () => {
    expect(validateRange("2025-01-01", "2026-10-19")).not.toBeNull();
    expect(validateRange("2026-10-01", "2026-10-15")).toBeNull();
  });
  it("last month from January is December of prior year", () => {
    expect(rangeFor("last_month", "2026-01-10")).toEqual(["2025-12-01", "2025-12-31"]);
  });
});

import { toISODate, fromISODate } from "./api";
describe("calendar dates without UTC drift", () => {
  it("keeps local midnight and late-night dates unchanged", () => {
    expect(toISODate(new Date(2026, 11, 1, 0, 15))).toBe("2026-12-01");
    expect(toISODate(new Date(2026, 11, 1, 23, 45))).toBe("2026-12-01");
    expect(toISODate(fromISODate("2026-12-01"))).toBe("2026-12-01");
    expect(fromISODate("2026-12-01").getHours()).toBe(0);
  });
  it("counts calendar days and places weeks across daylight-saving transitions", () => {
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(3);
    expect(daysBetween("2026-10-31", "2026-11-02")).toBe(3);
    expect(weekOf("2026-03-08", 1)).toBe("2026-03-02");
    expect(rangeFor("this_month", "2026-03-08")).toEqual(["2026-03-01", "2026-03-31"]);
  });
});
