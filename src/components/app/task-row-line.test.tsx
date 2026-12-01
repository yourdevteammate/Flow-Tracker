// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { TaskRowLine } from "./task-row-line";
import type { TaskRow } from "@/lib/tasks/api";

const { updateTask } = vi.hoisted(() => ({ updateTask: vi.fn(async () => undefined) }));
vi.mock("@/lib/tasks/api", () => ({ updateTask }));
vi.mock("./task-timer-button", () => ({ TaskTimerButton: ({ disabled }: { disabled: boolean }) => <button aria-label="Test timer" disabled={disabled} /> }));
vi.mock("./task-assignee-picker", () => ({ TaskAssigneeControl: () => null }));
vi.mock("./task-row-controls", () => ({ TaskDueDateControl: () => null, TaskPriorityControl: () => null, TaskStatusControl: () => null, TaskTagsControl: () => null }));
vi.mock("@/components/app/common", () => ({ StatusBadge: () => null }));

const task = { id: "task", projectId: "project", title: "Original", status: "completed", blocked: false, assignees: [], description: "Keep", sectionId: "section", startDate: "2026-12-01", dueDate: "2026-12-03", estimatedMinutes: 60 } as unknown as TaskRow;

async function renderRow(allowTimerOnCompleted: boolean) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const onChanged = vi.fn();
  await act(async () => root.render(<TaskRowLine task={task} organizationId="org" workspaceId="workspace" trackedSeconds={0} canEdit canManageMembers={false} allowTimerOnCompleted={allowTimerOnCompleted} onOpen={vi.fn()} onToggle={vi.fn()} onChanged={onChanged} />));
  return { container, onChanged, close: async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); } };
}

describe("shared task row", () => {
  it("preserves project timers on completed tasks", async () => {
    const row = await renderRow(true);
    try { expect(row.container.querySelector('button[aria-label="Test timer"]')?.hasAttribute("disabled")).toBe(false); }
    finally { await row.close(); }
  });
  it("preserves My Tasks disabled timers on completed tasks", async () => {
    const row = await renderRow(false);
    try { expect(row.container.querySelector('button[aria-label="Test timer"]')?.hasAttribute("disabled")).toBe(true); }
    finally { await row.close(); }
  });
  it("renames through the existing partial-update API without clearing metadata", async () => {
    updateTask.mockClear();
    const row = await renderRow(true);
    try {
      const rename = row.container.querySelector('button[aria-label="Rename Original"]');
      if (!rename) throw new Error("Missing rename control");
      await act(async () => rename.dispatchEvent(new MouseEvent("click", { bubbles: true })));
      const input = row.container.querySelector("input");
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      if (!input || !setter) throw new Error("Missing rename input");
      await act(async () => { setter.call(input, "Renamed"); input.dispatchEvent(new Event("input", { bubbles: true })); });
      await act(async () => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
      expect(updateTask).toHaveBeenCalledWith("task", { title: "Renamed" });
      expect(row.onChanged).toHaveBeenCalledTimes(1);
    } finally { await row.close(); }
  });
});