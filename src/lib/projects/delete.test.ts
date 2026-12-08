import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteProject } from "./api";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn(async () => ({ data: { tracked_time_preserved: true }, error: null })) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

describe("project deletion", () => {
  beforeEach(() => rpc.mockClear());

  it("uses the permission-checked project deletion RPC that preserves tracked time", async () => {
    await deleteProject("project-1");
    expect(rpc).toHaveBeenCalledWith("delete_project", { p_project_id: "project-1" });
  });

  it("surfaces a refusal instead of claiming the project was deleted", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "Stop all running timers on this project before deleting it" } });
    await expect(deleteProject("project-1")).rejects.toThrow("Stop all running timers");
  });
});
