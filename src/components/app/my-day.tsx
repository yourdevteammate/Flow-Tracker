import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CircleDot } from "lucide-react";
import { EmptyState, Panel, StatusBadge } from "@/components/app/common";
import { useIdentity, useTick } from "@/components/app/workspace";
import { fetchTasks, TASK_STATUS_LABEL } from "@/lib/tasks/api";
import { fetchProjects } from "@/lib/projects/api";
import { fetchActiveTimer } from "@/lib/time/api";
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
  const upcoming = myTasks.filter((t) => t.dueDate).slice(0, 5);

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

        <Panel title="Upcoming deadlines" bodyClassName="p-0">
          {upcoming.length === 0 ? (
            <EmptyState title="No upcoming due dates" />
          ) : (
            <div className="divide-y divide-border">
              {upcoming.map((t) => (
                <div key={t.id} className="flex items-center gap-2 px-3 py-2 text-[13px]">
                  <span className="min-w-0 flex-1 truncate">{t.title}</span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">{t.dueDate}</span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
