import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
import { fetchCompanyOverview } from "./api";

describe("owner overview read", () => {
  beforeEach(() => rpc.mockReset());
  it("sends workspace and calendar boundaries, never a caller-supplied owner", async () => {
    rpc.mockResolvedValue({ data: { projects: [], members: [], tracking_now: 0 }, error: null });
    await fetchCompanyOverview("workspace-1", "2026-12-07", "2026-12-07");
    expect(rpc).toHaveBeenCalledWith("company_overview", {
      p_workspace_id: "workspace-1",
      p_today: "2026-12-07",
      p_week_start: "2026-12-07",
    });
  });
  it("propagates owner permission denial without a fallback read", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "permission denied" } });
    await expect(fetchCompanyOverview("workspace-1", "2026-12-07", "2026-12-07")).rejects.toThrow(
      "permission denied",
    );
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
