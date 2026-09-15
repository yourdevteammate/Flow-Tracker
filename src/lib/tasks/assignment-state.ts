import type { TaskAssignee, TaskRow } from "@/lib/tasks/api";

export function normalizeMembershipIds(ids: string[]): string[] {
  return [...new Set(ids.filter(Boolean))].sort();
}

export function sameMembershipIds(left: string[], right: string[]): boolean {
  const a = normalizeMembershipIds(left);
  const b = normalizeMembershipIds(right);
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

export function replaceTaskAssignees(
  task: TaskRow,
  taskId: string,
  assignees: TaskAssignee[],
): TaskRow {
  return task.id === taskId ? { ...task, assignees } : task;
}

export function keepConfirmedAssignment(
  task: TaskRow | null | undefined,
  taskId: string,
  assignees: TaskAssignee[],
): TaskRow | null | undefined {
  if (!task || task.id !== taskId) return task;
  return sameMembershipIds(
    task.assignees.map((assignee) => assignee.membershipId),
    assignees.map((assignee) => assignee.membershipId),
  )
    ? task
    : { ...task, assignees };
}