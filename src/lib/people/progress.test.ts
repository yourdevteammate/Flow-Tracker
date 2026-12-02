import { describe, expect, it } from "vitest";
import { completionRate, onTimeRate, personProjectStatus } from "./progress";

const base = {
  today: "2026-12-02",
  projectCompleted: false,
  projectStart: null,
  assignedTotal: 0,
  assignedOpen: 0,
  openFutureTasks: 0,
  hoursLogged: 0,
  plannerFuture: false,
  plannerStarted: false,
};

describe("personProjectStatus", () => {
  it("finished when the project is completed", () => {
    expect(personProjectStatus({ ...base, projectCompleted: true, assignedOpen: 2, assignedTotal: 2 })).toBe("finished");
  });
  it("finished when all of the person's tasks are complete", () => {
    expect(personProjectStatus({ ...base, assignedTotal: 3, assignedOpen: 0 })).toBe("finished");
  });
  it("upcoming when the project starts in the future", () => {
    expect(personProjectStatus({ ...base, projectStart: "2027-01-10", assignedTotal: 1, assignedOpen: 1 })).toBe("upcoming");
  });
  it("upcoming when the person's only assignments start in the future", () => {
    expect(personProjectStatus({ ...base, assignedTotal: 1, assignedOpen: 1, openFutureTasks: 1 })).toBe("upcoming");
    expect(personProjectStatus({ ...base, plannerFuture: true })).toBe("upcoming");
  });
  it("in progress with an open task on a started project", () => {
    expect(personProjectStatus({ ...base, projectStart: "2026-11-01", assignedTotal: 2, assignedOpen: 1 })).toBe("in_progress");
  });
  it("in progress with logged time and no tasks", () => {
    expect(personProjectStatus({ ...base, hoursLogged: 3 })).toBe("in_progress");
  });
});

describe("team rates", () => {
  it("completion rate counts open tasks due by month end", () => {
    expect(completionRate({ completedTasks: 3, openDueTasks: 1 })).toBe(75);
    expect(completionRate({ completedTasks: 0, openDueTasks: 0 })).toBeNull();
  });
  it("on-time rate uses completed tasks with a due date", () => {
    expect(onTimeRate({ onTimeTasks: 1, completedWithDue: 4 })).toBe(25);
    expect(onTimeRate({ onTimeTasks: 0, completedWithDue: 0 })).toBeNull();
  });
});
