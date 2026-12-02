import { describe, expect, it } from "vitest";
import { csvGroups, csvMonthMatrix, groupHours, monthMatrix, reconcile, sumHours, type HoursCell } from "./hours";

const cell = (o: Partial<HoursCell>): HoursCell => ({
  month: "2026-09-01", clientId: "c1", clientName: "Acme", clientDeleted: false,
  projectId: "p1", projectName: "Site", projectType: "client", projectArchived: false,
  membershipId: "m1", memberName: "Alice", totalSeconds: 3600, billableSeconds: 1800, entryCount: 1, ...o,
});
const cells = [
  cell({}),
  cell({ membershipId: "m2", memberName: "Bob", totalSeconds: 7200, billableSeconds: 7200 }),
  cell({ clientId: null, clientName: null, projectId: "p2", projectName: "Ops", projectType: "internal", month: "2026-12-01", totalSeconds: 5400, billableSeconds: 0 }),
  cell({ clientId: "c2", clientName: "Old Co", clientDeleted: true, month: "2026-01-01", totalSeconds: 900, billableSeconds: 900 }),
];
const total = 3600 + 7200 + 5400 + 900;

describe("report hours", () => {
  it("regrouping by client, member and month preserves totals", () => {
    for (const by of ["client", "member", "month", "project"] as const) {
      expect(sumHours(groupHours(cells, by)).totalSeconds).toBe(total);
    }
  });
  it("sub-breakdowns add up to their group", () => {
    for (const g of groupHours(cells, "client", "project")) {
      expect(sumHours(g.children).totalSeconds).toBe(g.totalSeconds);
    }
  });
  it("deleted clients keep their hours and internal time groups last", () => {
    const g = groupHours(cells, "client");
    expect(g.find((x) => x.key === "c2")?.name).toBe("Old Co (deleted)");
    expect(g[g.length - 1]!.name).toBe("Internal / no client");
  });
  it("billable + non-billable equals total", () => {
    const t = sumHours(cells);
    expect(t.billableSeconds + (t.totalSeconds - t.billableSeconds)).toBe(total);
    expect(t.billableSeconds).toBe(1800 + 7200 + 900);
  });
  it("month matrix puts January and December in the right columns", () => {
    const rows = monthMatrix(cells, 2026, "client");
    const old = rows.find((r) => r.key === "c2")!;
    expect(old.months[0]).toBe(900);
    const internal = rows.find((r) => r.name === "Internal / no client")!;
    expect(internal.months[11]).toBe(5400);
    expect(rows.reduce((a, r) => a + r.totalSeconds, 0)).toBe(total);
  });
  it("CSV grand totals equal the on-screen total", () => {
    const csv = csvGroups("Client", "Project", groupHours(cells, "client", "project"));
    expect(csv.trim().split("\n").pop()).toBe(`All,Total,${(total / 3600).toFixed(2)},2.75,2.00`);
    const m = csvMonthMatrix("Member", 2026, monthMatrix(cells, 2026, "member"));
    expect(m.trim().split("\n").pop()!.endsWith(`,${(total / 3600).toFixed(2)}`)).toBe(true);
  });
  it("reconciles against the Team Time total", () => {
    expect(reconcile(cells, total)).toBe(true);
    expect(reconcile(cells, total - 1)).toBe(false);
  });
});
