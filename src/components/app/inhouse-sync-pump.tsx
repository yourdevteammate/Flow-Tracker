import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useOrganization } from "@/lib/auth/organization-context";
import { INHOUSE_KEYS, isInhouseSyncActive } from "@/lib/inhouse-sync/api";
import { flushInhouseSync } from "@/lib/inhouse-sync/inhouse-sync.functions";

/**
 * Sends queued sync changes right after someone edits something, so the
 * in-house platform hears about it within a couple of seconds. Renders
 * nothing and does nothing in workspaces without an active sync.
 */
export function InhouseSyncPump() {
  const { activeOrganization, activeWorkspace } = useOrganization();
  const queryClient = useQueryClient();
  const flush = useServerFn(flushInhouseSync);
  const organizationId = activeOrganization?.id ?? null;
  const workspaceId = activeWorkspace?.id ?? null;
  const active = useQuery({
    queryKey: INHOUSE_KEYS.active(workspaceId),
    queryFn: () => isInhouseSyncActive(workspaceId!),
    enabled: !!workspaceId,
    staleTime: 5 * 60 * 1000,
  });
  const isActive = active.data === true;

  useEffect(() => {
    if (!organizationId || !isActive) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let running = false;
    let again = false;
    let stopped = false;

    const run = async () => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        const result = await flush({ data: { organizationId } });
        if (result.claimed > 0) void queryClient.invalidateQueries({ queryKey: ["inhouse-sync"] });
        if (result.claimed >= 15) again = true;
      } catch {
        // The hourly safety net retries anything left behind.
      } finally {
        running = false;
        if (again && !stopped) {
          again = false;
          schedule();
        }
      }
    };
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void run(), 1500);
    };

    const offQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "invalidate") return;
      if (event.query.queryKey[0] === "inhouse-sync") return;
      schedule();
    });
    const offMutations = queryClient.getMutationCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "success") schedule();
    });
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      offQueries();
      offMutations();
    };
  }, [organizationId, isActive, flush, queryClient]);

  return null;
}
