import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, PageHeader, Panel } from "@/components/app/common";
import { UpdateTagBadge } from "@/components/app/project-updates";
import { useIdentity } from "@/components/app/workspace";
import { fetchTargets } from "@/lib/card-statements/api";
import { assignUnmatched, dismissUnmatched, fetchUnmatched, UPDATE_KEYS } from "@/lib/project-updates/api";

export const Route = createFileRoute("/updates/unmatched")({
  head: () => ({ meta: [{ title: "Unmatched updates · Flowtracker" }, { name: "description", content: "Assign incoming project updates that could not be matched to a project." }] }),
  component: UnmatchedRoute,
});

function UnmatchedRoute() {
  const identity = useIdentity();
  if (identity.role !== "owner" && identity.role !== "manager") {
    return <div className="p-6"><Panel><EmptyState title="Only owners and managers can review unmatched updates" /></Panel></div>;
  }
  return <UnmatchedPage workspaceId={identity.workspaceId} />;
}

function UnmatchedPage({ workspaceId }: { workspaceId: string | null }) {
  const qc = useQueryClient();
  const enabled = Boolean(workspaceId);
  const items = useQuery({ queryKey: ["unmatched-updates", workspaceId], queryFn: () => fetchUnmatched(workspaceId!), enabled });
  const projects = useQuery({ queryKey: ["update-targets", workspaceId], queryFn: () => fetchTargets(workspaceId!), enabled });
  const [choice, setChoice] = useState<Record<string, string>>({});
  const refresh = () => { for (const k of UPDATE_KEYS) void qc.invalidateQueries({ queryKey: [k] }); };
  const assign = useMutation({
    mutationFn: ({ id, projectId }: { id: string; projectId: string }) => assignUnmatched(id, projectId),
    onSuccess: () => { toast.success("Update added to the project"); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const dismiss = useMutation({
    mutationFn: (id: string) => dismissUnmatched(id),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="space-y-4 p-6">
      <PageHeader title="Unmatched updates" subtitle="Updates sent from other systems whose project couldn't be identified. Assign each to a project or dismiss it." />
      <Panel>
        {items.isLoading ? <Skeleton className="h-24 w-full" /> : items.error ? (
          <EmptyState title="Could not load updates" description={(items.error as Error).message} />
        ) : (items.data ?? []).length === 0 ? (
          <EmptyState title="Nothing to review" description="Every incoming update was matched to a project." />
        ) : (
          <ul className="divide-y divide-border">
            {(items.data ?? []).map((u) => (
              <li key={u.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                  <span className="font-medium text-foreground">{u.authorName}</span>
                  <span>{new Date(u.occurredAt).toLocaleString()}</span>
                  {u.sourceSystem && <span>· {u.sourceSystem}</span>}
                  <UpdateTagBadge tag={u.tag} />
                  <span>· sent for “{u.projectRef}” — {u.reason}</span>
                </div>
                <p className="whitespace-pre-wrap text-sm">{u.body}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={choice[u.id] ?? ""} onValueChange={(v) => setChoice({ ...choice, [u.id]: v })}>
                    <SelectTrigger className="h-8 w-64" aria-label="Project"><SelectValue placeholder="Choose a project" /></SelectTrigger>
                    <SelectContent>{(projects.data?.projects ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <Button size="sm" disabled={!choice[u.id] || assign.isPending} onClick={() => assign.mutate({ id: u.id, projectId: choice[u.id]! })}>Assign</Button>
                  <Button size="sm" variant="ghost" disabled={dismiss.isPending} onClick={() => dismiss.mutate(u.id)}>Dismiss</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
