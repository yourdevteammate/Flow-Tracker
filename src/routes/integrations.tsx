import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Blocks, Loader2, PlugZap, RefreshCw, Unplug } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Panel, EmptyState } from "@/components/app/common";
import { RequirePermission } from "@/components/app/permission";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useOrganization } from "@/lib/auth/organization-context";
import { usePermissions } from "@/lib/permissions";
import {
  disconnectConnection,
  createConnection,
  fetchConflicts,
  fetchConnections,
  fetchSyncJobs,
  resolveConflict,
} from "@/lib/integrations/api";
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
  const { activeOrganization, activeWorkspace } = useOrganization();
  const perms = usePermissions();
  const canManage = perms.has("integrations.manage");
  const qc = useQueryClient();
  const orgId = activeOrganization?.id ?? null;
  const workspaceId = activeWorkspace?.id ?? null;
  const [busy, setBusy] = useState<string | null>(null);

  const connectionsQuery = useQuery({
    queryKey: ["integration-connections", orgId],
    queryFn: () => fetchConnections(orgId!),
    enabled: !!orgId,
  });

  const connections = useMemo(() => connectionsQuery.data ?? [], [connectionsQuery.data]);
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

  async function sync(connection: ConnectionRow) {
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

  const connectionByProvider = new Map(
    connections.filter((c) => c.status !== "disconnected").map((c) => [c.provider, c]),
  );

  return (
    <div>
      <PageHeader
        title="Integrations"
        subtitle="Bring work from your other tools in, and watch every sync run."
      />

      <div className="p-4">
        <Tabs defaultValue="providers">
          <TabsList className="h-8">
            <TabsTrigger value="providers" className="text-xs">
              Providers
            </TabsTrigger>
            <TabsTrigger value="activity" className="text-xs">
              Sync activity
            </TabsTrigger>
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
                      {!provider.available ? (
                        <Button size="sm" variant="outline" className="h-8" disabled>
                          Coming soon
                        </Button>
                      ) : connection ? (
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
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8"
                            disabled={!canManage || disconnect.isPending}
                            onClick={() => disconnect.mutate(connection.id)}
                          >
                            <Unplug className="mr-1.5 h-3.5 w-3.5" />
                            Disconnect
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="sm"
                          className="h-8"
                          disabled={!canManage || !workspaceId || connect.isPending}
                          onClick={() => connect.mutate(provider.key)}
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
            {!canManage ? (
              <p className="mt-3 text-[12px] text-muted-foreground">
                You can see connection status here. Only owners and admins can change it.
              </p>
            ) : null}
          </TabsContent>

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
                      <th className="px-3 py-2 font-medium">Direction</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium">Items</th>
                      <th className="px-3 py-2 font-medium">Started</th>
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
                          <td className="px-3 py-2">{job.direction}</td>
                          <td className="px-3 py-2">{job.status}</td>
                          <td className="px-3 py-2">
                            {job.itemsProcessed} done
                            {job.itemsFailed ? ` · ${job.itemsFailed} failed` : ""}
                          </td>
                          <td className="px-3 py-2">{new Date(job.startedAt).toLocaleString()}</td>
                          <td className="px-3 py-2 text-muted-foreground">
                            {job.errorMessage ?? "—"}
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
    </div>
  );
}
