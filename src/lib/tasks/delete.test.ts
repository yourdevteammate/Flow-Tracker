import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteProjectSection, deleteTask } from "./api";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn(async () => ({ data: { ok: true }, error: null })) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

describe("task and section deletion", () => {
  beforeEach(() => rpc.mockClear());

  it("deletes a task through the tracked-time-preserving RPC", async () => {
    await deleteTask("task-1");
    expect(rpc).toHaveBeenCalledWith("delete_task", { p_task_id: "task-1" });
  });

  it("moves section tasks to No section when no destination is selected", async () => {
    await deleteProjectSection("section-1", null);
    expect(rpc).toHaveBeenCalledWith("delete_project_section", {
      p_section_id: "section-1",
      p_move_to_section_id: null,
    });
  });

  it("moves section tasks to the exact selected destination", async () => {
    await deleteProjectSection("section-1", "section-2");
    expect(rpc).toHaveBeenCalledWith("delete_project_section", {
      p_section_id: "section-1",
      p_move_to_section_id: "section-2",
    });
  });
});
