import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePermissions } from "@/lib/permissions/use-permissions";
import { toISODate } from "@/lib/time/api";
import { CircleDot } from "lucide-react";
import { EmptyState, Panel, StatusBadge } from "@/components/app/common";
import { useIdentity, useTick } from "@/components/app/workspace";
import { fetchTasks, TASK_STATUS_LABEL } from "@/lib/tasks/api";
import { fetchProjects } from "@/lib/projects/api";
import { fetchActiveTimer } from "@/lib/time/api";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatStopwatch } from "@/lib/format";

/**
 * The personal home for people who only see their own work.
 * Everything here is RLS-scoped to the signed-in membership.
 */
export function MyDay() {
  const identity = useIdentity();
  const membershipId = identity.membershipId;
  const orgId = identity.organizationId;
  const workspaceId = identity.workspaceId;
  useTick();

  const { data: timer } = useQuery({
    queryKey: ["active-timer", membershipId],
    queryFn: () => fetchActiveTimer(membershipId!),
    enabled: Boolean(membershipId),
  });

  const { data: tasks } = useQuery({
    queryKey: ["my-day-tasks", orgId, workspaceId, membershipId],
    queryFn: () =>
      fetchTasks({
        organizationId: orgId!,
        ...(workspaceId ? { workspaceId } : {}),
        assigneeMembershipId: membershipId!,
        status: "open",
        sort: "due",
        topLevelOnly: true,
        limit: 8,
      }),
    enabled: Boolean(orgId && membershipId && workspaceId),
  });

  const { data: projects } = useQuery({
    queryKey: ["my-day-projects", orgId, workspaceId, membershipId],
    queryFn: () =>
      fetchProjects({
        organizationId: orgId!,
        membershipId,
        workspaceId: workspaceId ?? "all",
        status: "open",
        sort: "updated",
      }),
    enabled: Boolean(orgId && workspaceId),
  });

  const myTasks = tasks ?? [];

  return (
    <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
      <div className="space-y-4">
        <Panel title="My timer">
          {timer ? (
            <div className="flex items-center gap-3">
              <CircleDot className="h-4 w-4 text-primary" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">
                  {timer.description || "Timer running"}
                </div>
              </div>
              <div className="num text-[15px] font-semibold">
                {formatStopwatch(
                  Math.max(0, Math.floor((Date.now() - new Date(timer.startedAt).getTime()) / 1000)),
                )}
              </div>
            </div>
          ) : (
            <EmptyState
              title="No timer running"
              description="Start a timer from a task or from My Time."
            />
          )}
        </Panel>

        <Panel
          title="My tasks"
          actions={
            <Link to="/my-tasks" className="text-[11px] font-medium text-primary hover:underline">
              Open My Tasks
            </Link>
          }
          bodyClassName="p-0"
        >
          {myTasks.length === 0 ? (
            <EmptyState title="Nothing assigned to you right now" />
          ) : (
            <table className="w-full text-[13px]">
              <tbody>
                {myTasks.map((t) => (
                  <tr key={t.id} className="border-b border-border last:border-0">
                    <td className="data-cell">
                      <div className="truncate font-medium">{t.title}</div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {t.projectName}
                      </div>
                    </td>
                    <td className="data-cell w-[120px]">
                      <StatusBadge tone="neutral">{TASK_STATUS_LABEL[t.status]}</StatusBadge>
                    </td>
                    <td className="data-cell w-[110px] text-right text-muted-foreground">
                      {t.dueDate ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>

      <div className="space-y-4">
        <Panel title="My projects" bodyClassName="p-0">
          {(projects ?? []).length === 0 ? (
            <EmptyState title="No projects yet" />
          ) : (
            <div className="divide-y divide-border">
              {(projects ?? []).slice(0, 8).map((p) => (
                <Link
                  key={p.id}
                  to="/projects/$id"
                  params={{ id: p.id }}
                  className="flex items-center gap-2 px-3 py-2 text-[13px] hover:bg-accent/50"
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full bg-primary"
                    style={p.color ? { backgroundColor: p.color } : undefined}
                  />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                </Link>
              ))}
            </div>
          )}
        </Panel>

        <DeadlinesPanel />
      </div>
    </div>
  );
}

/**
 * Due dates for the viewer ("Me") or, for owners/managers, the whole workspace
 * ("Team"). Overdue and upcoming are split so past-due work is never mislabeled.
 */
function DeadlinesPanel() {
  const identity = useIdentity();
  const perms = usePermissions();
  const orgId = identity.organizationId;
  const workspaceId = identity.workspaceId;
  const membershipId = identity.membershipId;
  const [scope, setScope] = useState<"me" | "team">("me");
  const team = scope === "team" && perms.canSeeOthersTime;

  const query = useQuery({
    queryKey: ["dashboard-deadlines", orgId, workspaceId, team ? "team" : membershipId],
    queryFn: () =>
      fetchTasks({
        organizationId: orgId!,
        ...(workspaceId ? { workspaceId } : {}),
        ...(team ? {} : { assigneeMembershipId: membershipId! }),
        status: "open",
        sort: "due",
        topLevelOnly: true,
        limit: team ? 40 : 60,
      }),
    enabled: Boolean(orgId && workspaceId && (team || membershipId)),
  });

  const today = toISODate(new Date());
  const rows = query.data ?? [];
  const dated = rows.filter((t) => t.dueDate);
  const overdue = dated.filter((t) => (t.dueDate as string) < today).slice(0, 5);
  const upcoming = dated.filter((t) => (t.dueDate as string) >= today).slice(0, 6);
  const undated = rows.length - dated.length;

  const toggle = perms.canSeeOthersTime ? (
    <div className="flex rounded-md border border-border p-0.5 text-[11px]">
      {(["me", "team"] as const).map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => setScope(s)}
          className={cn(
            "rounded px-2 py-0.5 font-medium",
            scope === s ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {s === "me" ? "Me" : "Team"}
        </button>
      ))}
    </div>
  ) : null;

  const renderRow = (t: (typeof rows)[number], late: boolean) => (
    <Link
      key={t.id}
      to="/projects/$id"
      params={{ id: t.projectId }}
      className="flex items-center gap-2 px-3 py-2 text-[13px] hover:bg-accent/50"
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate">{t.title}</span>
        <span className="block truncate text-[11px] text-muted-foreground">
          {t.projectName}
          {team ? ` · ${t.assignees.map((a) => a.name).join(", ") || "Unassigned"}` : ""}
        </span>
      </span>
      <span className={cn("shrink-0 text-[11px]", late ? "font-medium text-destructive" : "text-muted-foreground")}>
        {t.dueDate}
      </span>
    </Link>
  );

  return (
    <Panel title="Upcoming deadlines" actions={toggle} bodyClassName="p-0">
      {query.isLoading ? (
        <div className="space-y-2 p-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      ) : query.isError ? (
        <EmptyState title="Couldn't load due dates" description="Refresh the page to try again." />
      ) : overdue.length === 0 && upcoming.length === 0 ? (
        <EmptyState
          title="No open tasks with due dates"
          description={
            rows.length === 0
              ? team
                ? "No open tasks in this workspace."
                : "You have no open tasks assigned."
              : `${undated} open task${undated === 1 ? "" : "s"} ${team ? "in this workspace" : "assigned to you"} ${undated === 1 ? "has" : "have"} no due date.`
          }
        />
      ) : (
        <div className="divide-y divide-border">
          {overdue.length > 0 ? (
            <div className="bg-destructive/5 px-3 py-1 text-[11px] font-medium uppercase tracking-wide text-destructive">
              Overdue
            </div>
          ) : null}
          {overdue.map((t) => renderRow(t, true))}
          {upcoming.length > 0 ? (
            <div className="px-3 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Upcoming
            </div>
          ) : null}
          {upcoming.map((t) => renderRow(t, false))}
        </div>
      )}
    </Panel>
  );
}
