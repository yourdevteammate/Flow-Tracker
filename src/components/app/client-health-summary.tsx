import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Panel } from "@/components/app/common";
import { HealthIcon, ProjectHealthBadge } from "@/components/app/project-health-badge";
import { useIdentity } from "@/components/app/workspace";
import { fetchProjects } from "@/lib/projects/api";
import { HEALTH_LABEL, HEALTH_ORDER, type ProjectHealth } from "@/lib/projects/health";
import { useProjectHealth } from "@/lib/projects/use-project-health";
import { fetchLatestUpdates } from "@/lib/project-updates/api";
import { timeAgo, UpdateTagBadge } from "@/components/app/project-updates";

export function ClientHealthSummary() {
  const identity = useIdentity();
  const workspaceId = identity.workspaceId;
  const healthQuery = useProjectHealth(workspaceId);
  const projectsQuery = useQuery({
    queryKey: ["nav-projects", identity.organizationId, workspaceId, identity.membershipId],
    queryFn: () =>
      fetchProjects({
        organizationId: identity.organizationId ?? "",
        membershipId: identity.membershipId,
        workspaceId: workspaceId ?? "all",
        status: "open",
        sort: "name",
        search: "",
      }),
    enabled: Boolean(identity.organizationId && workspaceId),
  });
  const health = healthQuery.data;
  const healthIds = health ? [...health.keys()].sort() : [];
  const latestQuery = useQuery({
    queryKey: ["latest-updates", healthIds],
    queryFn: () => fetchLatestUpdates(healthIds),
    enabled: healthIds.length > 0,
  });
  if (!health || health.size === 0) return null;

  const counts = new Map<ProjectHealth, number>();
  for (const row of health.values()) counts.set(row.health, (counts.get(row.health) ?? 0) + 1);
  const names = new Map((projectsQuery.data ?? []).map((p) => [p.id, p.name]));
  const atRisk = [...health.values()]
    .filter((r) => r.health === "overdue" || r.health === "approaching_late")
    .sort((a, b) => HEALTH_ORDER.indexOf(a.health) - HEALTH_ORDER.indexOf(b.health));

  return (
    <Panel title="Client project health" bodyClassName="p-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {HEALTH_ORDER.map((h) => (
          <Link
            key={h}
            to="/projects"
            search={{ health: h }}
            className="flex items-center gap-2 rounded-md border border-border px-3 py-2 hover:bg-accent"
          >
            <HealthIcon health={h} className="h-4 w-4" />
            <span className="min-w-0 flex-1 truncate text-[12px] text-muted-foreground">
              {HEALTH_LABEL[h]}
            </span>
            <span className="text-lg font-semibold tabular-nums">{counts.get(h) ?? 0}</span>
          </Link>
        ))}
      </div>
      {atRisk.length ? (
        <ul className="mt-3 divide-y divide-border">
          {atRisk.map((r) => (
            <li key={r.projectId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2 sm:flex">
              <div className="min-w-0 flex-1">
                <Link
                  to="/projects/$id"
                  params={{ id: r.projectId }}
                  className="block truncate text-sm font-medium hover:underline"
                >
                  {names.get(r.projectId) ?? "Project"}
                </Link>
                <div className="truncate text-[12px] text-muted-foreground">{r.reason}</div>
                {latestQuery.data?.get(r.projectId) ? (() => {
                  const u = latestQuery.data.get(r.projectId)!;
                  return (
                    <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px]">
                      <UpdateTagBadge tag={u.tag} />
                      <span className="min-w-0 truncate">{u.body.split("\n")[0]}</span>
                      <span className="shrink-0 text-muted-foreground">· {timeAgo(u.occurredAt)}</span>
                    </div>
                  );
                })() : null}
              </div>
              <ProjectHealthBadge row={r} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-[12px] text-muted-foreground">No client projects are at risk.</p>
      )}
    </Panel>
  );
}
