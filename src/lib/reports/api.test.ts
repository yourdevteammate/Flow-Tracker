import { describe, expect, it } from "bun:test";
import { csvMembers, totalsByMember, totalsByProject, totalsByClient, totalsByTeam } from "./api";
import type { TeamTimeEntry } from "@/lib/team-time/api";

const entry = (id: string, membershipId: string, durationSeconds: number, billable: boolean): TeamTimeEntry => ({
  id, membershipId, durationSeconds, billable, projectId: "project-1", projectName: "Project",
  projectColor: null, taskId: null, taskTitle: null, entryDate: "2026-12-01",
  startedAt: null, endedAt: null, description: null, note: null, source: "manual", approvalStatus: "draft",
});
const entries = [entry("a", "member-1", 3600, true), entry("b", "member-1", 1800, false), entry("c", "member-2", 7200, true)];

describe("member billable reporting", () => {
  it("adds only billable seconds separately for each member", () => {
    const rows = totalsByMember(entries, new Map([["member-1", "Person One"], ["member-2", "Person Two"]]));
    expect(rows.find((r) => r.membershipId === "member-1")).toEqual({ membershipId: "member-1", name: "Person One", total: 5400, billable: 3600, byDay: { "2026-12-01": 5400 } });
    expect(rows.find((r) => r.membershipId === "member-2")?.billable).toBe(7200);
    expect(csvMembers(rows, ["2026-12-01"])).toContain('"Person One","1.50","1.50","1.00"');
  });
  it("project, client and team totals still match the source time entries", () => {
    expect(totalsByProject(entries, []).reduce((n, r) => n + r.total, 0)).toBe(12600);
    expect(totalsByClient(entries, [], []).reduce((n, r) => n + r.total, 0)).toBe(12600);
    expect(totalsByTeam(entries, [], []).reduce((n, r) => n + r.total, 0)).toBe(12600);
  });
});