import type { TaskAssignee, TaskRow } from "@/lib/tasks/api";

export function normalizeMembershipIds(ids: string[]): string[] {
  return [...new Set(ids.filter(Boolean))].sort();
}

export function replaceTaskAssignees(
  task: TaskRow,
  taskId: string,
  assignees: TaskAssignee[],
): TaskRow {
  return task.id === taskId ? { ...task, assignees } : task;
}