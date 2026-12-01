import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ range: vi.fn(), rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));
import { fetchPendingTimesheetApprovals } from "./api";
const row = { id: "sheet-1", membership_id: "member-1", member_name: "Member One", period_start: "2026-10-05", period_end: "2026-10-11", submitted_at: "2026-10-12T09:00:00Z", total_seconds: 5400 };
beforeEach(() => { mocks.rpc.mockReset(); mocks.range.mockReset(); mocks.rpc.mockReturnValue({ range: mocks.range }); });
describe("pending approvals reads", () => {
  it("requests caller-authorized pending weeks for only the active workspace", async () => {
    mocks.range.mockResolvedValue({ data: [row, { ...row, id: "sheet-2", period_start: "2026-10-12", period_end: "2026-10-18" }], error: null });
    const rows = await fetchPendingTimesheetApprovals("workspace-1");
    expect(mocks.rpc).toHaveBeenCalledWith("list_pending_timesheet_approvals", { p_workspace_id: "workspace-1" });
    expect(rows.map((r) => r.periodStart)).toEqual(["2026-10-05", "2026-10-12"]);
    expect(rows[0]?.totalSeconds).toBe(5400);
  });
  it("continues beyond a full page instead of hiding older submissions", async () => {
    mocks.range.mockResolvedValueOnce({ data: Array.from({ length: 500 }, (_, i) => ({ ...row, id: `sheet-${i}` })), error: null });
    mocks.range.mockResolvedValueOnce({ data: [{ ...row, id: "sheet-501" }], error: null });
    expect((await fetchPendingTimesheetApprovals("workspace-1")).length).toBe(501);
    expect(mocks.range).toHaveBeenNthCalledWith(2, 500, 999);
  });
  it("surfaces read errors rather than reporting no pending approvals", async () => {
    mocks.range.mockResolvedValue({ data: null, error: { message: "Permission denied" } });
    await expect(fetchPendingTimesheetApprovals("workspace-1")).rejects.toThrow("Permission denied");
  });
});
