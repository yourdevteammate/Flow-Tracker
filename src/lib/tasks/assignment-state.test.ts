import { describe, expect, test } from "bun:test";
import {
  keepConfirmedAssignment,
  normalizeMembershipIds,
  sameMembershipIds,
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

  test("compares multiple assignees without depending on order", () => {
    expect(sameMembershipIds(["member-a", "member-b"], ["member-b", "member-a"])).toBe(true);
  });

  test("keeps a confirmed selection when a delayed response is stale", () => {
    const confirmed = [
      { membershipId: "member-a", name: "Aliyan", avatarUrl: null },
      { membershipId: "member-b", name: "Tech Team", avatarUrl: null },
    ];
    const result = keepConfirmedAssignment(task, task.id, confirmed);
    expect(result?.assignees).toEqual(confirmed);
  });

  test("keeps one remaining assignee when another is removed", () => {
    const oneAssignee = [{ membershipId: "member-b", name: "Tech Team", avatarUrl: null }];
    const result = keepConfirmedAssignment(task, task.id, oneAssignee);
    expect(result?.assignees).toEqual(oneAssignee);
  });

  test("supports clearing every assignee", () => {
    const assignedTask = {
      ...task,
      assignees: [{ membershipId: "member-a", name: "Aliyan", avatarUrl: null }],
    };
    const result = keepConfirmedAssignment(assignedTask, task.id, []);
    expect(result?.assignees).toEqual([]);
  });

  test("does not change a different task", () => {
    const result = keepConfirmedAssignment(task, "task-2", [
      { membershipId: "member-a", name: "Aliyan", avatarUrl: null },
    ]);
    expect(result).toBe(task);
  });
});