import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Blocks, Loader2, PlugZap, RefreshCw, Settings2, Unplug } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog, PageHeader, Panel, EmptyState } from "@/components/app/common";
import { RequirePermission } from "@/components/app/permission";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  drainAsanaQueue,
  listAsanaResources,
  retryPushCreate,
  saveAsanaSelection,
  startAsanaOAuth,
  syncAsanaNow,
} from "@/lib/integrations/asana.functions";
import { useOrganization } from "@/lib/auth/organization-context";
import { InboundUpdatesSettings } from "@/components/app/project-updates";
import { InhouseSyncPanel } from "@/components/app/inhouse-sync-panel";
import { usePermissions } from "@/lib/permissions";
import {
  disconnectConnection,
  createConnection,
  fetchConflicts,
  fetchConnections,
  fetchSyncJobs,
  resolveConflict,
} from "@/lib/integrations/api";
import { supabase } from "@/integrations/supabase/client";
import { runPull } from "@/lib/integrations/engine";
import { PROVIDERS, getProvider, providerLabel } from "@/lib/integrations/registry";
import type { ConnectionRow } from "@/lib/integrations/types";

export const Route = createFileRoute("/integrations")({
  head: () => ({
    meta: [
      { title: "Integrations — connect your project tools" },
      {
        name: "description",
        content:
          "Connect external project tools, watch sync activity and review conflicts from one place.",
      },
      { property: "og:title", content: "Integrations — connect your project tools" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        property: "og:description",
        content: "Manage integration connections, sync history and conflicts for your workspace.",
      },
    ],
  }),
  component: GuardedIntegrationsPage,
});

function GuardedIntegrationsPage() {
  return (
    <RequirePermission
      anyOf={["integrations.manage", "projects.view"]}
      message="You don't have access to integrations."
    >
      <IntegrationsPage />
    </RequirePermission>
  );
}

const STATUS_TONE: Record<string, string> = {
  connected: "bg-emerald-500/10 text-emerald-600",
  disconnected: "bg-muted text-muted-foreground",
  error: "bg-destructive/10 text-destructive",
  expired: "bg-amber-500/10 text-amber-600",
  not_connected: "bg-muted text-muted-foreground",
};

function IntegrationsPage() {
  const { activeOrganization, activeWorkspace, activeRole } = useOrganization();
  const perms = usePermissions();
  const canManage = perms.has("integrations.manage");
  const qc = useQueryClient();
  const orgId = activeOrganization?.id ?? null;
  const workspaceId = activeWorkspace?.id ?? null;
  const [busy, setBusy] = useState<string | null>(null);
  const [configureId, setConfigureId] = useState<string | null>(null);
  const [disconnectTarget, setDisconnectTarget] = useState<ConnectionRow | null>(null);
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestName, setRequestName] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const request = useMutation({
    mutationFn: async (input: { workspaceId: string; name: string; note: string }) => {
      const { error } = await supabase.from("integration_requests").insert({
        workspace_id: input.workspaceId,
        integration_name: input.name,
        note: input.note || null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Integration request submitted");
      setRequestOpen(false);
      setRequestName("");
      setRequestNote("");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const connectionsQuery = useQuery({
    queryKey: ["integration-connections", orgId],
    queryFn: () => fetchConnections(orgId!),
    enabled: !!orgId,
  });

  const connections = useMemo(
    () => (connectionsQuery.data ?? []).filter((connection) => PROVIDERS.some((provider) => provider.available && provider.key === connection.provider)),
    [connectionsQuery.data],
  );
  const connectionIds = connections.map((c) => c.id);

  const jobsQuery = useQuery({
    queryKey: ["sync-jobs", connectionIds.join(",")],
    queryFn: () => fetchSyncJobs(connectionIds),
    enabled: connectionIds.length > 0,
  });

  const conflictsQuery = useQuery({
    queryKey: ["sync-conflicts", connectionIds.join(",")],
    queryFn: () => fetchConflicts(connectionIds),
    enabled: connectionIds.length > 0 && canManage,
  });

  // Live sync activity: the worker runs elsewhere, so the page listens for job
  // changes instead of polling.
  const connectionKey = connectionIds.join(",");
  useEffect(() => {
    if (!connectionKey) return;
    const channel = supabase
      .channel(`sync-jobs-${connectionKey}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "sync_jobs" }, () => {
        void qc.invalidateQueries({ queryKey: ["sync-jobs"] });
        void qc.invalidateQueries({ queryKey: ["sync-conflicts"] });
        void qc.invalidateQueries({ queryKey: ["integration-connections"] });
        void qc.invalidateQueries({ queryKey: ["projects"] });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [connectionKey, qc]);

  function refresh() {
    void qc.invalidateQueries({ queryKey: ["integration-connections"] });
    void qc.invalidateQueries({ queryKey: ["sync-jobs"] });
    void qc.invalidateQueries({ queryKey: ["sync-conflicts"] });
    void qc.invalidateQueries({ queryKey: ["projects"] });
  }

  const connect = useMutation({
    mutationFn: (provider: string) => createConnection(workspaceId!, provider),
    onSuccess: () => {
      toast.success("Connected");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const disconnect = useMutation({
    mutationFn: (id: string) => disconnectConnection(id),
    onSuccess: (res) => {
      toast.success(
        `Disconnected — ${res.projects_released} projects and ${res.tasks_released} tasks kept as your own`,
      );
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Asana comes back from its approval screen with a status in the URL.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get("asana");
    if (!result) return;
    const message = params.get("message");
    if (result === "connected") {
      toast.success("Asana connected — now choose which projects to sync");
      setConfigureId("pending");
    } else {
      toast.error(message || "Could not connect Asana");
    }
    window.history.replaceState({}, "", window.location.pathname);
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const asanaConnection = connections.find(
    (c) => c.provider === "asana" && c.status !== "disconnected",
  );

  useEffect(() => {
    if (configureId === "pending" && asanaConnection) setConfigureId(asanaConnection.id);
  }, [configureId, asanaConnection]);

  // Nothing schedules the sync worker on this database, so a job left waiting
  // (or abandoned mid-run) is picked up when someone opens this page.
  const stuckJobId =
    jobsQuery.data?.find(
      (j) =>
        j.connectionId === asanaConnection?.id && (j.status === "queued" || j.status === "running"),
    )?.id ?? null;
  const drainedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!stuckJobId || !asanaConnection || !canManage) return;
    if (drainedRef.current === stuckJobId) return;
    drainedRef.current = stuckJobId;
    void drainAsanaQueue({ data: { connectionId: asanaConnection.id } })
      .then(() => refresh())
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stuckJobId, asanaConnection?.id, canManage]);


  async function connectAsana() {
    if (!orgId || !workspaceId) return;
    setBusy("asana");
    try {
      const { url } = await startAsanaOAuth({
        data: { organizationId: orgId, workspaceId },
      });
      window.location.href = url;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start Asana sign-in");
      setBusy(null);
    }
  }

  async function sync(connection: ConnectionRow) {
    if (connection.provider === "asana") {
      setBusy(connection.id);
      try {
        const result = await syncAsanaNow({ data: { connectionId: connection.id } });
        if (result.status === "failed") {
          toast.error(result.error ?? "Sync failed");
        } else if (result.status === "requeued") {
          toast.message("Asana asked us to slow down — the sync will retry shortly");
        } else if (result.status === "queued" || result.status === "running") {
          toast.message("Sync is running in the background");
        } else {
          toast.success(
            `Sync ${result.status}: ${result.processed} items updated${
              result.failed ? `, ${result.failed} failed` : ""
            }`,
          );
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not run the sync");
      } finally {
        setBusy(null);
        refresh();
      }
      return;
    }
    const provider = getProvider(connection.provider);
    if (!provider?.available) {
      toast.error(`${providerLabel(connection.provider)} is not available yet`);
      return;
    }
    if (!connection.workspaceId) return;
    setBusy(connection.id);
    try {
      const result = await runPull(provider, {
        connectionId: connection.id,
        organizationId: connection.organizationId,
        workspaceId: connection.workspaceId,
      });
      toast.success(
        `Sync ${result.status}: ${result.created} added, ${result.updated} updated, ${result.unchanged} unchanged`,
      );
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Sync failed");
      refresh();
    } finally {
      setBusy(null);
    }
  }

  async function retryPush(jobId: string) {
    setBusy(jobId);
    try {
      const result = await retryPushCreate({ data: { jobId } });
      toast[result.pushed ? "success" : "error"](
        result.pushed ? "Project created in Asana" : (result.reason ?? "Asana refused again"),
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not retry");
    } finally {
      setBusy(null);
      refresh();
    }
  }

  const connectionByProvider = new Map(
    connections.filter((c) => c.status !== "disconnected").map((c) => [c.provider, c]),
  );

  return (
    <div>
      <ConfirmDialog open={!!disconnectTarget} onOpenChange={(open) => { if (!open) setDisconnectTarget(null); }}
        title={`Disconnect ${disconnectTarget ? providerLabel(disconnectTarget.provider) : "Asana"}?`}
        description="Syncing will stop and this connection will be removed. All previously imported projects, tasks, and tracked time remain in Flowtracker."
        destructive confirmLabel="Disconnect" pending={disconnect.isPending}
        onConfirm={() => { if (disconnectTarget && !disconnect.isPending) disconnect.mutate(disconnectTarget.id); }} />
      <PageHeader title="Integrations" />
      {activeRole === "owner" && workspaceId ? <div className="mb-4"><InboundUpdatesSettings workspaceId={workspaceId} /></div> : null}
      <Dialog open={requestOpen} onOpenChange={(open) => { if (!request.isPending) setRequestOpen(open); }}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader><DialogTitle>Request an integration</DialogTitle></DialogHeader>
          <form className="space-y-3" onSubmit={(event) => {
            event.preventDefault();
            const name = requestName.trim();
            if (!workspaceId || !name || name.length > 120 || requestNote.length > 2000 || request.isPending) return;
            request.mutate({ workspaceId, name, note: requestNote.trim() });
          }}>
            <div className="space-y-1.5">
              <Label htmlFor="integration-request-name">Integration name</Label>
              <Input id="integration-request-name" required maxLength={120} value={requestName} disabled={request.isPending} onChange={(event) => setRequestName(event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="integration-request-note">Note (optional)</Label>
              <Textarea id="integration-request-note" maxLength={2000} value={requestNote} disabled={request.isPending} onChange={(event) => setRequestNote(event.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={request.isPending} onClick={() => setRequestOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={!workspaceId || !requestName.trim() || request.isPending}>{request.isPending ? "Submitting…" : "Submit request"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <div className="p-4">
        <Tabs defaultValue="providers">
          <TabsList className="h-8">
            <TabsTrigger value="providers" className="text-xs">
              Providers
            </TabsTrigger>
            <TabsTrigger value="activity" className="text-xs">
              Sync activity
            </TabsTrigger>
            {canManage && orgId && workspaceId ? (
              <TabsTrigger value="inhouse" className="text-xs">
                In-house platform
              </TabsTrigger>
            ) : null}
            {canManage ? (
              <TabsTrigger value="conflicts" className="text-xs">
                Conflicts
              </TabsTrigger>
            ) : null}
          </TabsList>

          <TabsContent value="providers" className="mt-3">
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {PROVIDERS.map((provider) => {
                const connection = connectionByProvider.get(provider.key);
                return (
                  <Panel key={provider.key} bodyClassName="space-y-3 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <Blocks className="h-4 w-4 text-muted-foreground" />
                          <span className="text-[13px] font-semibold">{provider.label}</span>
                        </div>
                        <p className="mt-1 text-[12px] text-muted-foreground">
                          {provider.description}
                        </p>
                      </div>
                      <Badge
                        variant="secondary"
                        className={STATUS_TONE[connection?.status ?? "not_connected"]}
                      >
                        {connection ? connection.status.replace("_", " ") : "not connected"}
                      </Badge>
                    </div>

                    {connection ? (
                      <dl className="space-y-1 text-[12px] text-muted-foreground">
                        <div className="flex justify-between">
                          <dt>Workspace</dt>
                          <dd>{connection.workspaceName ?? "—"}</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>Last sync</dt>
                          <dd>
                            {connection.lastSyncedAt
                              ? new Date(connection.lastSyncedAt).toLocaleString()
                              : "Never"}
                          </dd>
                        </div>
                      </dl>
                    ) : null}

                    <div className="flex flex-wrap gap-2">
                      {connection ? (
                        <>
                          <Button
                            size="sm"
                            className="h-8"
                            disabled={!canManage || busy === connection.id}
                            onClick={() => void sync(connection)}
                          >
                            {busy === connection.id ? (
                              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                            )}
                            Run sync
                          </Button>
                          {provider.key === "asana" ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8"
                              disabled={!canManage}
                              onClick={() => setConfigureId(connection.id)}
                            >
                              <Settings2 className="mr-1.5 h-3.5 w-3.5" />
                              Choose projects
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8"
                            disabled={!canManage || disconnect.isPending}
                            onClick={() => setDisconnectTarget(connection)}
                          >
                            <Unplug className="mr-1.5 h-3.5 w-3.5" />
                            Disconnect
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="sm"
                          className="h-8"
                          disabled={
                            !canManage ||
                            !workspaceId ||
                            connect.isPending ||
                            busy === provider.key
                          }
                          onClick={() =>
                            provider.key === "asana"
                              ? void connectAsana()
                              : connect.mutate(provider.key)
                          }
                        >
                          <PlugZap className="mr-1.5 h-3.5 w-3.5" />
                          Connect
                        </Button>
                      )}
                    </div>
                  </Panel>
                );
              })}
            </div>
            <Button className="mt-3" size="sm" variant="outline" disabled={!workspaceId} onClick={() => setRequestOpen(true)}>
              Request an integration
            </Button>
            {!canManage ? (
              <p className="mt-3 text-[12px] text-muted-foreground">
                You can see connection status here. Only owners and admins can change it.
              </p>
            ) : null}
          </TabsContent>

          {canManage && orgId && workspaceId ? (
            <TabsContent value="inhouse" className="mt-3">
              <InhouseSyncPanel organizationId={orgId} workspaceId={workspaceId} />
            </TabsContent>
          ) : null}

          <TabsContent value="activity" className="mt-3">
            <Panel title="Recent syncs" bodyClassName="p-0">
              {jobsQuery.isLoading ? (
                <div className="p-6 text-center text-[12px] text-muted-foreground">Loading…</div>
              ) : (jobsQuery.data?.length ?? 0) === 0 ? (
                <EmptyState
                  title="No syncs yet"
                  description="Run a sync from the providers tab to see activity here."
                />
              ) : (
                <table className="w-full text-[12px]">
                  <thead className="border-b border-border text-left text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Provider</th>
                      <th className="px-3 py-2 font-medium">Started by</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium">Items</th>
                      <th className="px-3 py-2 font-medium">Queued</th>
                      <th className="px-3 py-2 font-medium">Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(jobsQuery.data ?? []).map((job) => {
                      const conn = connections.find((c) => c.id === job.connectionId);
                      return (
                        <tr key={job.id} className="border-b border-border last:border-0">
                          <td className="px-3 py-2">
                            {providerLabel(conn?.provider ?? "unknown")}
                          </td>
                          <td className="px-3 py-2">
                            {job.trigger === "webhook"
                              ? "Change in Asana"
                              : job.trigger === "scheduled"
                                ? "Hourly check"
                                : job.trigger === "push_create"
                                  ? "New project sent to Asana"
                                  : "Someone pressed Sync"}
                          </td>
                          <td className="px-3 py-2">
                            {job.status === "queued"
                              ? "Waiting"
                              : job.status === "running"
                                ? "In progress"
                                : job.status}
                            {job.attempts > 1 ? ` · attempt ${job.attempts}` : ""}
                          </td>
                          <td className="px-3 py-2">
                            {job.itemsProcessed} done
                            {job.itemsFailed ? ` · ${job.itemsFailed} failed` : ""}
                          </td>
                          <td className="px-3 py-2">{new Date(job.createdAt).toLocaleString()}</td>
                          <td className="px-3 py-2 text-muted-foreground">
                            {job.errorMessage ?? "—"}
                            {canManage &&
                            job.trigger === "push_create" &&
                            job.status !== "succeeded" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="ml-2 h-6 text-[11px]"
                                disabled={busy === job.id}
                                onClick={() => void retryPush(job.id)}
                              >
                                Retry
                              </Button>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </Panel>
          </TabsContent>

          {canManage ? (
            <TabsContent value="conflicts" className="mt-3">
              <Panel title="Conflicts needing review" bodyClassName="p-0">
                {(conflictsQuery.data?.length ?? 0) === 0 ? (
                  <EmptyState
                    title="No conflicts"
                    description="When both sides change the same item, it lands here instead of being overwritten."
                  />
                ) : (
                  <ul>
                    {(conflictsQuery.data ?? []).map((c) => (
                      <li
                        key={c.id}
                        className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2 text-[12px] last:border-0"
                      >
                        <div>
                          <span className="font-medium">
                            {c.entityType} · {c.externalId}
                          </span>
                          <span className="ml-2 text-muted-foreground">
                            {new Date(c.createdAt).toLocaleString()} · {c.resolution}
                          </span>
                        </div>
                        {c.resolution === "pending" ? (
                          <div className="flex gap-1.5">
                            {(["local", "remote", "ignored"] as const).map((r) => (
                              <Button
                                key={r}
                                size="sm"
                                variant="outline"
                                className="h-7"
                                onClick={() =>
                                  void resolveConflict(c.id, r).then(() => {
                                    toast.success("Conflict resolved");
                                    refresh();
                                  })
                                }
                              >
                                Keep {r === "ignored" ? "neither" : r}
                              </Button>
                            ))}
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            </TabsContent>
          ) : null}
        </Tabs>
      </div>

      {configureId && configureId !== "pending" ? (
        <AsanaConfigureDialog
          connectionId={configureId}
          onClose={() => setConfigureId(null)}
          onSaved={() => {
            setConfigureId(null);
            refresh();
          }}
        />
      ) : null}
    </div>
  );
}

function AsanaConfigureDialog({
  connectionId,
  onClose,
  onSaved,
}: {
  connectionId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [workspaceGid, setWorkspaceGid] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [pushCompletion, setPushCompletion] = useState(false);
  const [pushNewProjects, setPushNewProjects] = useState(false);
  const [teamGid, setTeamGid] = useState<string>("none");
  const [saving, setSaving] = useState(false);
  const [prefilled, setPrefilled] = useState(false);

  const resources = useQuery({
    queryKey: ["asana-resources", connectionId, workspaceGid],
    queryFn: () =>
      listAsanaResources({
        data: { connectionId, ...(workspaceGid ? { workspaceGid } : {}) },
      }),
  });

  useEffect(() => {
    if (!workspaceGid && resources.data?.selectedWorkspaceGid) {
      setWorkspaceGid(resources.data.selectedWorkspaceGid);
    }
  }, [resources.data, workspaceGid]);

  // Show what is saved today, so opening the dialog never silently clears it.
  useEffect(() => {
    const current = resources.data?.current;
    if (!current || prefilled) return;
    setSelected(current.projectGids ?? []);
    setPushCompletion(current.pushCompletion);
    setPushNewProjects(current.pushNewProjects);
    setTeamGid(current.pushTargetTeamGid ?? "none");
    setPrefilled(true);
  }, [resources.data, prefilled]);

  const workspaceName =
    resources.data?.workspaces.find((w) => w.gid === workspaceGid)?.name ?? undefined;

  async function save() {
    if (!workspaceGid) return;
    setSaving(true);
    try {
      await saveAsanaSelection({
        data: {
          connectionId,
          asanaWorkspaceGid: workspaceGid,
          ...(workspaceName ? { asanaWorkspaceName: workspaceName } : {}),
          projectGids: selected,
          pushCompletion,
          pushNewProjects,
          pushTargetTeamGid: teamGid === "none" ? null : teamGid,
          pushTargetTeamName:
            resources.data?.teams.find((t) => t.gid === teamGid)?.name ?? null,
        },
      });
      toast.success("Saved — run a sync to bring the work across");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save your choices");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Choose what to sync from Asana</DialogTitle>
          <DialogDescription>
            Pick an Asana workspace, then the projects you want mirrored here.
          </DialogDescription>
        </DialogHeader>

        {resources.isLoading ? (
          <div className="py-8 text-center text-[12px] text-muted-foreground">
            <Loader2 className="mx-auto mb-2 h-4 w-4 animate-spin" />
            Loading your Asana workspaces…
          </div>
        ) : resources.isError ? (
          <p className="py-6 text-center text-[12px] text-destructive">
            {(resources.error as Error).message}
          </p>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-[12px]">Asana workspace</Label>
              <Select
                {...(workspaceGid ? { value: workspaceGid } : {})}
                onValueChange={(value) => setWorkspaceGid(value)}
              >
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Select a workspace" />
                </SelectTrigger>
                <SelectContent>
                  {(resources.data?.workspaces ?? []).map((w) => (
                    <SelectItem key={w.gid} value={w.gid}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[12px]">Projects</Label>
              <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-md border border-border p-2">
                {(resources.data?.projects ?? []).length === 0 ? (
                  <p className="p-2 text-[12px] text-muted-foreground">
                    No projects in this workspace.
                  </p>
                ) : (
                  (resources.data?.projects ?? []).map((p) => (
                    <label key={p.gid} className="flex items-center gap-2 text-[12px]">
                      <Checkbox
                        checked={selected.includes(p.gid)}
                        onCheckedChange={(checked) =>
                          setSelected((prev) =>
                            checked ? [...prev, p.gid] : prev.filter((g) => g !== p.gid),
                          )
                        }
                      />
                      <span>{p.name}</span>
                      {p.archived ? (
                        <Badge variant="secondary" className="h-4 text-[10px]">
                          archived
                        </Badge>
                      ) : null}
                    </label>
                  ))
                )}
              </div>
            </div>

            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <div>
                <p className="text-[12px] font-medium">Send completions back to Asana</p>
                <p className="text-[11px] text-muted-foreground">
                  When you tick a task off here, it is ticked off in Asana too.
                </p>
              </div>
              <Switch checked={pushCompletion} onCheckedChange={setPushCompletion} />
            </div>

            <div className="space-y-3 rounded-md border border-border p-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[12px] font-medium">Create new projects in Asana</p>
                  <p className="text-[11px] text-muted-foreground">
                    New projects made here are copied into Asana once, with their sections.
                    Later changes and deletions are never sent.
                  </p>
                </div>
                <Switch checked={pushNewProjects} onCheckedChange={setPushNewProjects} />
              </div>
              {pushNewProjects ? (
                <div className="space-y-1.5">
                  <Label className="text-[12px]">Asana team for new projects</Label>
                  <Select value={teamGid} onValueChange={setTeamGid}>
                    <SelectTrigger className="h-9">
                      <SelectValue placeholder="No team" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No team</SelectItem>
                      {(resources.data?.teams ?? []).map((t) => (
                        <SelectItem key={t.gid} value={t.gid}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" size="sm" className="h-8" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            className="h-8"
            disabled={!workspaceGid || saving}
            onClick={() => void save()}
          >
            {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
            Save selection
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
