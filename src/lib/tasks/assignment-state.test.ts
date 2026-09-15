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
});