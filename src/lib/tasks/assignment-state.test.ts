import { describe, expect, test } from "bun:test";
import {
  normalizeMembershipIds,
  replaceTaskAssignees,
} from "./assignment-state";
import type { TaskRow } from "@/lib/tasks/api";

const task = {
  id: "task-1",
  assignees: [],
} as unknown as TaskRow;

describe("task assignment state", () => {
  test("normalizes duplicate membership ids", () => {
    expect(normalizeMembershipIds(["member-b", "member-a", "member-b"])).toEqual([
      "member-a",
      "member-b",
    ]);
  });

  test("replaces a task with the database-confirmed multiple assignees", () => {
    const confirmed = [
      { membershipId: "member-a", name: "Aliyan", avatarUrl: null },
      { membershipId: "member-b", name: "Tech Team", avatarUrl: null },
    ];
    const result = replaceTaskAssignees(task, task.id, confirmed);
    expect(result.assignees).toEqual(confirmed);
  });

  test("keeps one remaining assignee when another is removed", () => {
    const oneAssignee = [{ membershipId: "member-b", name: "Tech Team", avatarUrl: null }];
    const result = replaceTaskAssignees(task, task.id, oneAssignee);
    expect(result.assignees).toEqual(oneAssignee);
  });

  test("supports clearing every assignee", () => {
    const assignedTask = {
      ...task,
      assignees: [{ membershipId: "member-a", name: "Aliyan", avatarUrl: null }],
    };
    const result = replaceTaskAssignees(assignedTask, task.id, []);
    expect(result.assignees).toEqual([]);
  });

  test("does not change a different task", () => {
    const result = replaceTaskAssignees(task, "task-2", [
      { membershipId: "member-a", name: "Aliyan", avatarUrl: null },
    ]);
    expect(result).toBe(task);
  });
});