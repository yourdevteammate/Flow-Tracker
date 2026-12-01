import { describe, expect, it, vi } from "vitest";

const { calls, reads, timers, query } = vi.hoisted(() => {
const calls: { name: string; input: unknown }[] = [];
const reads: unknown[][] = [];
const timers = [{
  id: "timer-new", organization_id: "company", workspace_id: "other-workspace",
  organization_membership_id: "person", project_id: null, task_id: null,
  description: "Existing timer", started_at: "2026-12-01T12:00:00Z", projects: null, tasks: null,
}];
const query = {
  select(value: string) { reads.push(["select", value]); return this; },
  eq(key: string, value: string) { reads.push(["eq", key, value]); return this; },
  order(key: string, value: { ascending: boolean }) { reads.push(["order", key, value]); return this; },
  async limit(count: number) { reads.push(["limit", count]); return { data: timers.slice(0, count), error: null }; },
};
return { calls, reads, timers, query };
});
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: () => query,
  rpc: async (name: string, input: unknown) => { calls.push({ name, input }); return { error: null }; },
} }));
const { fetchActiveTimer, switchTimer } = await import("./api");

describe("company-wide timer adapter", () => {
  it("reads the newest timer without a single-row assumption or workspace filter", async () => {
    const timer = await fetchActiveTimer("person");
    expect(timer?.workspaceId).toBe("other-workspace");
    expect(timer?.id).toBe("timer-new");
    expect(reads).toContainEqual(["eq", "organization_membership_id", "person"]);
    expect(reads).toContainEqual(["order", "started_at", { ascending: false }]);
    expect(reads).toContainEqual(["limit", 1]);
    expect(reads.some((r) => r[1] === "workspace_id")).toBe(false);
  });
  it("switches through one atomic server operation, not a cache-dependent stop/start pair", async () => {
    await switchTimer({ workspaceId: "next-workspace", projectId: "next-project", taskId: "next-task" });
    expect(calls).toEqual([{ name: "start_timer", input: {
      p_workspace_id: "next-workspace", p_project_id: "next-project", p_task_id: "next-task", p_description: null,
    } }]);
  });
});