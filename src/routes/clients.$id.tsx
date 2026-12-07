import { useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { EmptyState, KeyValue, PageHeader, Panel, StatusBadge } from "@/components/app/common";
import { RequirePermission } from "@/components/app/permission";
import { ProjectCategoryPicker } from "@/components/app/project-category-picker";
import { useOrganization } from "@/lib/auth/organization-context";
import { usePermissions } from "@/lib/permissions";
import { fetchClients } from "@/lib/clients/api";
import { fetchProjects, PROJECT_STATUS_LABEL } from "@/lib/projects/api";
import { sortProjects } from "@/lib/projects/grouping";
import {
  currentMonthKey,
  formatHours,
  formatMoney,
  useProjectCosts,
  useProjectHours,
} from "@/lib/projects/project-totals";

export const Route = createFileRoute("/clients/$id")({
  head: () => ({ meta: [{ title: "Client — projects and details" }] }),
  component: GuardedClientPage,
});

function GuardedClientPage() {
  return (
    <RequirePermission capability="clients.manage" message="Clients are available to managers and administrators.">
      <ClientPage />
    </RequirePermission>
  );
}

function ClientPage() {
  const { id } = Route.useParams();
  const perms = usePermissions();
  const { activeOrganization, activeOrganizationMembership } = useOrganization();
  const orgId = activeOrganization?.id ?? null;
  const isOwner = perms.role === "owner";

  const clientQuery = useQuery({
    queryKey: ["client", orgId, id],
    queryFn: async () => (await fetchClients({ organizationId: orgId!, status: "all" })).find((c) => c.id === id) ?? null,
    enabled: Boolean(orgId),
  });
  const client = clientQuery.data;

  const projectsQuery = useQuery({
    queryKey: ["client-projects", orgId, id],
    queryFn: () =>
      fetchProjects({
        organizationId: orgId!,
        membershipId: activeOrganizationMembership?.id ?? null,
        workspaceId: "all",
        clientId: id,
        status: "all",
        sort: "name",
        search: "",
      }),
    enabled: Boolean(orgId),
  });
  const projects = useMemo(() => sortProjects(projectsQuery.data ?? [], "name"), [projectsQuery.data]);

  const hoursQuery = useProjectHours(client?.workspaceId);
  const costsQuery = useProjectCosts(client?.workspaceId, isOwner);
  const seconds = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of hoursQuery.data ?? []) if (c.projectId) m.set(c.projectId, (m.get(c.projectId) ?? 0) + c.totalSeconds);
    return m;
  }, [hoursQuery.data]);
  const monthCost = useMemo(() => {
    const m = new Map<string, { amount: number; currency: string }>();
    const month = currentMonthKey();
    for (const c of costsQuery.data ?? [])
      if (c.projectId && c.month.slice(0, 10) === month) m.set(c.projectId, { amount: c.totalCost, currency: c.currency });
    return m;
  }, [costsQuery.data]);

  const totalSeconds = projects.reduce((s, p) => s + (seconds.get(p.id) ?? 0), 0);
  const totalCost = projects.reduce((s, p) => s + (monthCost.get(p.id)?.amount ?? 0), 0);
  const currency = projects.map((p) => monthCost.get(p.id)?.currency).find(Boolean) ?? "USD";

  if (clientQuery.isLoading) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  if (!client)
    return (
      <div className="p-6">
        <EmptyState title="Client not found" description="It may have been removed or belong to another workspace." />
        <Link to="/clients" className="mt-3 inline-block text-sm text-primary hover:underline">
          Back to clients
        </Link>
      </div>
    );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={client.name} />
      <div className="grid gap-4 px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Panel title="Details">
          <div className="grid gap-2 p-4 text-sm">
            <KeyValue label="Company" value={client.companyName ?? "—"} />
            <KeyValue label="Email" value={client.email ?? "—"} />
            <KeyValue label="Phone" value={client.phone ?? "—"} />
            <KeyValue label="Address" value={client.address ?? "—"} />
            <KeyValue label="Status" value={client.status === "active" ? "Active" : "Archived"} />
            <KeyValue label="Projects" value={projects.length} />
            <KeyValue label="Total time" value={formatHours(totalSeconds)} />
            {isOwner ? <KeyValue label="Cost this month" value={formatMoney(totalCost, currency)} /> : null}
            {client.notes ? <KeyValue label="Notes" value={client.notes} /> : null}
          </div>
        </Panel>
        <Panel title={`Projects · ${projects.length}`}>
          {projects.length === 0 ? (
            <div className="p-4 text-sm text-muted-foreground">
              No projects yet. Set a project's category to Client and choose {client.name}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-[13px]">
                <thead>
                  <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                    <th className="data-cell text-left font-medium">Project</th>
                    <th className="data-cell text-left font-medium">Category</th>
                    <th className="data-cell text-left font-medium">Status</th>
                    <th className="data-cell text-right font-medium">Time</th>
                    {isOwner ? <th className="data-cell text-right font-medium">Cost (this month)</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {projects.map((p) => (
                    <tr key={p.id} className="border-b border-border last:border-0">
                      <td className="data-cell">
                        <Link to="/projects/$id" params={{ id: p.id }} className="font-medium hover:underline">
                          {p.name}
                        </Link>
                      </td>
                      <td className="data-cell">
                        <ProjectCategoryPicker project={p} disabled={!perms.has("projects.manage")} />
                      </td>
                      <td className="data-cell">
                        <StatusBadge>{PROJECT_STATUS_LABEL[p.status]}</StatusBadge>
                      </td>
                      <td className="data-cell text-right tabular-nums text-muted-foreground">
                        {formatHours(seconds.get(p.id) ?? 0)}
                      </td>
                      {isOwner ? (
                        <td className="data-cell text-right tabular-nums text-muted-foreground">
                          {monthCost.get(p.id) ? formatMoney(monthCost.get(p.id)!.amount, monthCost.get(p.id)!.currency) : "—"}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
