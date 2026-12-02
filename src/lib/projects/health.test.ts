import { describe, expect, it } from "vitest";
import { computeHealth } from "./health";

const base = {
  projectType: "client" as const,
  status: "active",
  today: "2026-12-02",
  dueDate: "2027-03-01",
  openTasks: 10,
  overdueOpenTasks: 0,
};

describe("client project health", () => {
  it("shows no indicator for internal, completed and archived projects", () => {
    expect(computeHealth({ ...base, projectType: "internal" })).toBeNull();
    expect(computeHealth({ ...base, status: "completed" })).toBeNull();
    expect(computeHealth({ ...base, status: "archived" })).toBeNull();
  });
  it("lets a manual override win", () => {
    expect(computeHealth({ ...base, dueDate: "2026-11-01", override: "on_track" })).toBe("on_track");
  });
  it("is neutral without an end date, not green", () => {
    expect(computeHealth({ ...base, dueDate: null })).toBe("no_due_date");
  });
  it("is overdue once the end date has passed", () => {
    expect(computeHealth({ ...base, dueDate: "2026-12-01" })).toBe("overdue");
  });
  it("is approaching late when due within 14 days", () => {
    expect(computeHealth({ ...base, dueDate: "2026-12-16" })).toBe("approaching_late");
    expect(computeHealth({ ...base, dueDate: "2026-12-17" })).toBe("on_track");
  });
  it("is approaching late at 20% overdue open tasks, not at 19%", () => {
    expect(computeHealth({ ...base, openTasks: 10, overdueOpenTasks: 2 })).toBe("approaching_late");
    expect(computeHealth({ ...base, openTasks: 100, overdueOpenTasks: 19 })).toBe("on_track");
  });
  it("ignores the task rule when there are no open tasks", () => {
    expect(computeHealth({ ...base, openTasks: 0, overdueOpenTasks: 0 })).toBe("on_track");
  });
  it("respects workspace thresholds", () => {
    const thresholds = { approachingDays: 30, overdueTaskPercent: 50 };
    expect(computeHealth({ ...base, dueDate: "2026-12-30", thresholds })).toBe("approaching_late");
    expect(computeHealth({ ...base, overdueOpenTasks: 4, thresholds })).toBe("on_track");
  });
});
