import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Panel, StatusBadge } from "@/components/app/common";
import { fetchProjectSyncState, INHOUSE_KEYS, setProjectSync } from "@/lib/inhouse-sync/api";

/** Per-project switch for the two-way sync with the in-house platform. */
export function ProjectSyncSetting({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const state = useQuery({ queryKey: INHOUSE_KEYS.project(projectId), queryFn: () => fetchProjectSyncState(projectId) });
  const [externalId, setExternalId] = useState("");
  const serverExternalId = state.data?.externalId ?? "";
  useEffect(() => setExternalId(serverExternalId), [serverExternalId]);

  const save = useMutation({
    mutationFn: (enabled: boolean) => setProjectSync(projectId, enabled, externalId.trim() || null),
    onSuccess: (result, enabled) => {
      toast.success(
        !enabled ? "Sync turned off for this project"
          : result.queued > 0 ? `Sync turned on — sending the project and ${result.queued - 1} task${result.queued - 1 === 1 ? "" : "s"}`
          : "Sync settings saved",
      );
      void queryClient.invalidateQueries({ queryKey: ["inhouse-sync"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!state.data) return null;
  const { connected, enabled, pending, failed } = state.data;

  return (
    <Panel
      title="In-house platform sync"
      actions={enabled ? <StatusBadge tone={failed > 0 ? "danger" : pending > 0 ? "warning" : "success"}>
        {failed > 0 ? `${failed} failed` : pending > 0 ? `${pending} waiting` : "In sync"}
      </StatusBadge> : undefined}
      bodyClassName="space-y-3 p-3"
    >
      {!connected ? (
        <p className="text-[13px] text-muted-foreground">
          The in-house platform is not connected for this workspace yet. An owner or admin can connect it on the{" "}
          <Link to="/integrations" className="text-primary underline-offset-2 hover:underline">Integrations</Link> page.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div className="min-w-0">
              <Label htmlFor="project-sync-switch" className="text-[13px] font-medium">Keep this project in sync</Label>
              <p className="text-[12px] text-muted-foreground">
                Changes to this project and its tasks are sent to your in-house platform, and its changes appear here.
                Turning this on sends the project and its current tasks.
              </p>
            </div>
            <Switch id="project-sync-switch" checked={enabled} disabled={save.isPending} onCheckedChange={(next) => save.mutate(next)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="project-sync-external-id" className="text-[12px]">Project ID in your platform (optional)</Label>
            <div className="flex gap-2">
              <Input id="project-sync-external-id" className="h-8 max-w-xs" maxLength={200} value={externalId}
                placeholder="e.g. INHOUSE-PRJ-101" disabled={save.isPending} onChange={(event) => setExternalId(event.target.value)} />
              {enabled ? (
                <Button size="sm" variant="outline" disabled={save.isPending || !externalId.trim() || externalId.trim() === serverExternalId}
                  onClick={() => save.mutate(true)}>Save ID</Button>
              ) : null}
            </div>
            <p className="text-[12px] text-muted-foreground">
              Fill this in to link a project that already exists there. Leave it empty and your platform creates a new one.
            </p>
          </div>
        </>
      )}
    </Panel>
  );
}
