import { useState } from "react";
import { Link, getRouteApi } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownWideNarrow, RefreshCw } from "lucide-react";
import { useIdentity } from "@/components/app/workspace";
import { EmptyState, Panel, UserAvatar } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { ProjectHealthBadge } from "@/components/app/project-health-badge";
import { useProjectHealth } from "@/lib/projects/use-project-health";
import { fetchCompanyOverview } from "@/lib/dashboard/api";
import { fetchTeamTimeEntries, fetchWorkspaceMembers } from "@/lib/team-time/api";
import { isDashboardPeriod, periodRange, PERIOD_LABEL, type DashboardPeriod } from "@/lib/dashboard/period";
import { formatDuration } from "@/lib/format";
import { toISODate } from "@/lib/time/api";
import { timeAgo } from "@/components/app/project-updates";

const route = getRouteApi("/dashboard");

function useOverview(weekStart: string) {
  const identity = useIdentity();
  const today = toISODate(new Date());
  return useQuery({
    queryKey: [
      "company-overview",
      identity.organizationId,
      identity.workspaceId,
      identity.membershipId,
      today,
      weekStart,
    ],
    queryFn: () => {
      if (!identity.workspaceId) throw new Error("Choose a workspace");
      return fetchCompanyOverview(identity.workspaceId, today, weekStart);
    },
    enabled: Boolean(identity.workspaceId && identity.membershipId),
    refetchInterval: 15_000,
  });
}

export function useDashboardPeriod(): DashboardPeriod {
  const { period } = route.useSearch();
  return isDashboardPeriod(period) ? period : "this_week";
}

/** Time entries for the selected dashboard period, grouped for the company panels. */
function usePeriodHours() {
  const identity = useIdentity();
  const period = useDashboardPeriod();
  const { from, to } = periodRange(period);
  const query = useQuery({
    queryKey: ["dashboard-period-entries", identity.workspaceId, from, to],
    queryFn: () => {
      if (!identity.workspaceId) throw new Error("Choose a workspace");
      return fetchTeamTimeEntries({ workspaceId: identity.workspaceId, fromDate: from, toDate: to });
    },
    enabled: Boolean(identity.workspaceId),
    refetchInterval: 60_000,
  });
  const byProject = new Map<string, number>();
  const byMember = new Map<string, number>();
  let total = 0;
  let billable = 0;
  for (const e of query.data ?? []) {
    total += e.durationSeconds;
    if (e.billable) billable += e.durationSeconds;
    if (e.projectId) byProject.set(e.projectId, (byProject.get(e.projectId) ?? 0) + e.durationSeconds);
    byMember.set(e.membershipId, (byMember.get(e.membershipId) ?? 0) + e.durationSeconds);
  }
  return { query, label: PERIOD_LABEL[period], total, billable, byProject, byMember };
}

function useMembers() {
  const identity = useIdentity();
  return useQuery({
    queryKey: ["workspace-members", identity.workspaceId, identity.organizationId],
    queryFn: () => {
      if (!identity.workspaceId || !identity.organizationId) throw new Error("Choose a workspace");
      return fetchWorkspaceMembers(identity.workspaceId, identity.organizationId);
    },
    enabled: Boolean(identity.workspaceId && identity.organizationId),
  });
}

export function CompanyKpis({ weekStart }: { weekStart: string }) {
  const query = useOverview(weekStart);
  const identity = useIdentity();
  const health = useProjectHealth(identity.workspaceId);
  const hours = usePeriodHours();
  if (query.isError)
    return (
      <div
        role="alert"
        className="flex items-center justify-between gap-3 border-b border-border py-3"
      >
        <span>Couldn't load company overview</span>
        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
          <RefreshCw className="mr-2 h-4 w-4" />
          Retry
        </Button>
      </div>
    );
  const data = query.data;
  const risk = health.data
    ? [...health.data.values()].filter(
        (r) => r.health === "overdue" || r.health === "approaching_late",
      ).length
    : null;
  const items = [
    ["Tracking now", data?.tracking_now],
    [`Hours · ${hours.label}`, hours.query.data ? formatDuration(hours.total) : undefined],
    [`Billable · ${hours.label}`, hours.query.data ? formatDuration(hours.billable) : undefined],
    ["Open tasks", data?.open_tasks],
    ["Overdue tasks", data?.overdue_tasks],
    ["Client projects at risk", risk],
  ] as const;
  return (
    <div className="grid grid-cols-2 gap-x-5 gap-y-4 border-b border-border py-4 sm:grid-cols-3 xl:grid-cols-6">
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <div className="text-xs text-muted-foreground">{label}</div>
          <div
            className={`mt-1 text-2xl font-semibold tabular-nums ${label === "Overdue tasks" && Number(value) > 0 ? "text-destructive" : "text-foreground"}`}
          >
            {value ?? "—"}
          </div>
        </div>
      ))}
    </div>
  );
}

export function ProjectsAtAGlance({ weekStart }: { weekStart: string }) {
  const query = useOverview(weekStart);
  const members = useMembers();
  const identity = useIdentity();
  const health = useProjectHealth(identity.workspaceId);
  const hours = usePeriodHours();
  const secs = (id: string) => hours.byProject.get(id) ?? 0;
  const { projectSort: rawSort } = route.useSearch();
  const projectSort =
    rawSort && ["due", "name", "progress", "hours"].includes(rawSort) ? rawSort : "due";
  const navigate = route.useNavigate();
  const name = (id: string | null) => members.data?.find((m) => m.membershipId === id)?.name ?? "—";
  // Local state on purpose: dashboard filters never persist between visits.
  const [category, setCategory] = useState<"all" | ProjectType>("all");
  const [clientName, setClientName] = useState("all");
  const allProjects = query.data?.projects ?? [];
  const clientNames = [
    ...new Set(
      allProjects
        .filter((p) => p.project_type === "client" && p.client_name)
        .map((p) => p.client_name as string),
    ),
  ].sort((a, b) => a.localeCompare(b));
  const filtered = category !== "all" || clientName !== "all";
  const clearFilters = () => {
    setCategory("all");
    setClientName("all");
  };
  const projects = allProjects
    .filter((p) => category === "all" || p.project_type === category)
    .filter((p) => category !== "client" || clientName === "all" || p.client_name === clientName)
    .sort((a, b) => {
    if (projectSort === "hours") return secs(b.id) - secs(a.id);
    if (projectSort === "progress")
      return (
        (b.total_tasks ? b.done_tasks / b.total_tasks : -1) -
        (a.total_tasks ? a.done_tasks / a.total_tasks : -1)
      );
    if (projectSort === "name") return a.name.localeCompare(b.name);
    return (
      (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || a.name.localeCompare(b.name)
    );
  });
  return (
    <Panel
      title="Projects at a glance"
      bodyClassName="p-0 overflow-x-auto"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={category}
            onValueChange={(value) => {
              setCategory(value as "all" | ProjectType);
              if (value !== "client") setClientName("all");
            }}
          >
            <SelectTrigger aria-label="Filter by category" className="h-8 w-36 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All projects</SelectItem>
              <SelectItem value="client">Client</SelectItem>
              <SelectItem value="internal">Internal</SelectItem>
              <SelectItem value="radar">Radar</SelectItem>
            </SelectContent>
          </Select>
          {category === "client" ? (
            <Select value={clientName} onValueChange={setClientName}>
              <SelectTrigger aria-label="Filter by client" className="h-8 w-44 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All clients</SelectItem>
                {clientNames.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          <ArrowDownWideNarrow className="h-4 w-4 text-muted-foreground" />
          <Select
            value={projectSort}
            onValueChange={(value) =>
              void navigate({ search: (prev) => ({ ...prev, projectSort: value }) })
            }
          >
            <SelectTrigger aria-label="Sort projects" className="h-8 w-32 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="due">Due date</SelectItem>
              <SelectItem value="name">Name</SelectItem>
              <SelectItem value="progress">Progress</SelectItem>
              <SelectItem value="hours">Hours</SelectItem>
            </SelectContent>
          </Select>
        </div>
      }
    >
      {query.isPending ? (
        <div className="p-5 text-sm text-muted-foreground">Loading projects…</div>
      ) : query.isError ? (
        <EmptyState title="Couldn't load projects" />
      ) : allProjects.length === 0 ? (
        <EmptyState title="No projects yet" />
      ) : projects.length === 0 && filtered ? (
        <div className="p-5 text-sm text-muted-foreground">
          No projects match these filters.{" "}
          <button type="button" className="text-primary hover:underline" onClick={clearFilters}>
            Clear filters
          </button>
        </div>
      ) : (
        <table className="w-full min-w-[940px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              {[
                "Project / client",
                "Status / health",
                "Tasks completed",
                `Hours · ${hours.label}`,
                "Due date",
                "Last update",
              ].map((label) => (
                <th key={label} className="data-cell font-medium">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(["client", "internal", "radar"] as const).map((type) => (
              <ProjectGroup
                key={type}
                type={type}
                projects={projects.filter((p) => p.project_type === type)}
                name={name}
                health={health.data}
                secs={hours.query.data ? secs : null}
              />
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

type ProjectType = "client" | "internal" | "radar";
const GROUP_LABEL: Record<ProjectType, string> = {
  client: "Client projects",
  internal: "Internal projects",
  radar: "Radar projects",
};

function ProjectGroup({
  type,
  projects,
  name,
  health,
  secs,
}: {
  type: ProjectType;
  projects: import("@/lib/dashboard/api").OverviewProject[];
  name: (id: string | null) => string;
  health: ReturnType<typeof useProjectHealth>["data"];
  secs: ((id: string) => number) | null;
}) {
  if (!projects.length) return null;
  return (
    <>
      <tr className="border-b border-border bg-muted/40">
        <th colSpan={7} className="data-cell text-left text-xs font-medium">
          {GROUP_LABEL[type]} · {projects.length}
        </th>
      </tr>
      {projects.map((p) => (
        <tr key={p.id} className="border-b border-border last:border-0 hover:bg-accent/40">
          <td className="data-cell max-w-64">
            <Link
              to="/projects/$id"
              params={{ id: p.id }}
              className="block truncate font-medium hover:text-primary"
            >
              {p.name}
            </Link>
            <div className="truncate text-xs text-muted-foreground">
              {p.client_name ?? (p.project_type === "radar" ? "Radar" : "Internal")}
            </div>
          </td>
          <td className="data-cell">
            <div className="text-xs capitalize">{p.status.replaceAll("_", " ")}</div>
            <ProjectHealthBadge row={health?.get(p.id)} compact />
          </td>
          <td className="data-cell">
            <div className="mb-1 text-xs tabular-nums">
              {p.total_tasks
                ? `${p.done_tasks}/${p.total_tasks} · ${Math.round((p.done_tasks / p.total_tasks) * 100)}%`
                : "No tasks"}
            </div>
            <Progress
              className="h-1.5 w-28"
              value={p.total_tasks ? (p.done_tasks / p.total_tasks) * 100 : 0}
            />
          </td>
          <td className="data-cell tabular-nums">{secs ? formatDuration(secs(p.id)) : "—"}</td>
          <td className="data-cell whitespace-nowrap">{p.due_date ?? "—"}</td>
          <td className="data-cell whitespace-nowrap text-xs text-muted-foreground">
            {p.last_update ? timeAgo(p.last_update) : "No updates"}
          </td>
        </tr>
      ))}
    </>
  );
}

export function CompanyDeadlines({ weekStart }: { weekStart: string }) {
  const query = useOverview(weekStart);
  const members = useMembers();
  const today = toISODate(new Date());
  const rows = query.data?.deadlines ?? [];
  return (
    <Panel
      title="Company deadlines"
      bodyClassName="p-0"
      actions={<span className="text-xs text-muted-foreground">Overdue & next 14 days</span>}
    >
      {query.isPending ? (
        <div className="p-5 text-sm text-muted-foreground">Loading deadlines…</div>
      ) : query.isError ? (
        <EmptyState title="Couldn't load deadlines" />
      ) : rows.length === 0 ? (
        <EmptyState title="No deadlines in the next 14 days" />
      ) : (
        <div className="max-h-96 overflow-y-auto divide-y divide-border">
          {rows.map((t) => (
            <Link
              key={t.id}
              to="/projects/$id"
              params={{ id: t.project_id }}
              className="flex items-center gap-3 px-4 py-3 hover:bg-accent/40"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{t.title}</span>
                <span className="block text-xs text-muted-foreground">
                  {t.project_name} ·{" "}
                  {t.assignee_ids
                    .map((id) => members.data?.find((m) => m.membershipId === id)?.name ?? "—")
                    .join(", ") || "Unassigned"}
                </span>
              </span>
              <span
                className={`shrink-0 text-xs ${t.due_date < today ? "text-destructive" : "text-muted-foreground"}`}
              >
                {t.due_date < today ? "Overdue · " : ""}
                {t.due_date}
              </span>
            </Link>
          ))}
        </div>
      )}
    </Panel>
  );
}

export function CompanyPeople({ weekStart }: { weekStart: string }) {
  const overview = useOverview(weekStart);
  const members = useMembers();
  const progress = usePeriodHours();
  return (
    <Panel
      title={`People · ${progress.label}`}
      bodyClassName="p-0 overflow-x-auto"
      actions={
        <Link to="/team/progress" className="text-xs text-primary hover:underline">
          People progress
        </Link>
      }
    >
      {members.isPending || overview.isPending || progress.query.isPending ? (
        <div className="p-5 text-sm text-muted-foreground">Loading people…</div>
      ) : members.isError || overview.isError || progress.query.isError ? (
        <EmptyState title="Couldn't load people" />
      ) : !members.data?.length ? (
        <EmptyState title="No team members yet" />
      ) : (
        <table className="w-full min-w-[430px] text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              {["Person", "Hours", "Open tasks", "Overdue"].map((label) => (
                <th key={label} className="data-cell text-left font-medium">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {members.data.map((m) => {
              const tasks = overview.data?.members.find((r) => r.membership_id === m.membershipId);
              const hours = progress.byMember.get(m.membershipId) ?? 0;
              return (
                <tr key={m.membershipId} className="border-b border-border last:border-0">
                  <td className="data-cell">
                    <Link
                      to="/team/progress"
                      className="flex items-center gap-2 hover:text-primary"
                    >
                      <UserAvatar name={m.name} size={20} />
                      <span>{m.name}</span>
                    </Link>
                  </td>
                  <td className="data-cell tabular-nums">
                    {formatDuration(hours)}
                  </td>
                  <td className="data-cell tabular-nums">{tasks?.open_tasks ?? "—"}</td>
                  <td
                    className={`data-cell tabular-nums ${(tasks?.overdue_tasks ?? 0) > 0 ? "text-destructive" : "text-muted-foreground"}`}
                  >
                    {tasks?.overdue_tasks ?? "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Panel>
  );
}
