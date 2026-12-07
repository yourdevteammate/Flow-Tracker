import { useMemo, useState } from "react";
import { FiltersMenu } from "@/components/app/filters-menu";
import { useOrganization } from "@/lib/auth/organization-context";
import { addDays, weekOf } from "@/lib/time/export";
import { toISODate } from "@/lib/time/api";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Timer as TimerIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState, PageHeader, Panel } from "@/components/app/common";
import { AccessDenied } from "@/components/app/permission";
import { TaskDetailDrawer } from "@/components/app/task-detail";
import { TaskRowLine } from "@/components/app/task-row-line";
import { useIdentity } from "@/components/app/workspace";
import { usePermissions } from "@/lib/permissions";
import { fetchMyTaskTotalsForTasks } from "@/lib/time/api";
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABEL,
  fetchTasks,
  setTaskStatus,
  type TaskPriority,
  type TaskRow,
  type TaskStatus,
} from "@/lib/tasks/api";

export const Route = createFileRoute("/my-tasks")({
  head: () => ({
    meta: [
      { title: "My Tasks — everything assigned to you" },
      {
        name: "description",
        content:
          "Every task assigned to you across projects, grouped by due date with filters for today, upcoming, overdue and completed work.",
      },
      { property: "og:title", content: "My Tasks — everything assigned to you" },
      {
        property: "og:description",
        content: "Your assigned tasks across every project, with due date and priority filters.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MyTasksPage,
});

type Bucket = "today" | "upcoming" | "overdue" | "completed" | "all";

const TASK_GRID =
  "grid grid-cols-[minmax(220px,1fr)_92px_150px_118px] md:grid-cols-[minmax(220px,1fr)_92px_150px_118px_104px] lg:grid-cols-[minmax(220px,1fr)_92px_150px_118px_104px_118px] xl:grid-cols-[minmax(220px,1fr)_92px_150px_118px_104px_118px_180px]";

function MyTasksPage() {
  const identity = useIdentity();
  const perms = usePermissions();
  const queryClient = useQueryClient();
  const [bucket, setBucket] = useState<Bucket>("all");
  const [priority, setPriority] = useState<TaskPriority | "all">("all");
  const [week, setWeek] = useState<"any" | "last" | "this" | "next">("any");
  const [search, setSearch] = useState("");
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);

  const membershipId = identity.membershipId;
  const workspaceId = identity.workspaceId;
  const filters = {
    ...(identity.organizationId ? { organizationId: identity.organizationId } : {}),
    ...(workspaceId ? { workspaceId } : {}),
    assigneeMembershipId: membershipId ?? "all",
    status: (bucket === "completed" ? "completed" : bucket === "all" ? "all" : "open") as
      | TaskStatus
      | "open"
      | "all",
    due: (bucket === "all" || bucket === "completed" ? "all" : bucket) as
      "all" | "today" | "upcoming" | "overdue",
    priority,
    search,
    sort: "due" as const,
    topLevelOnly: false,
  };

  const query = useQuery({
    queryKey: ["my-tasks", membershipId, filters],
    queryFn: () => fetchTasks(filters),
    enabled: Boolean(membershipId && workspaceId),
  });

  const { activeWorkspace } = useOrganization();
  const wkStart = (activeWorkspace?.week_start ?? 1) as number;
  const tasks = useMemo(() => {
    const all = query.data ?? [];
    if (week === "any") return all;
    const cur = weekOf(toISODate(new Date()), wkStart);
    const target = addDays(cur, week === "last" ? -7 : week === "next" ? 7 : 0);
    return all.filter((t) => {
      const d = t.startDate ?? t.dueDate;
      return d ? weekOf(d, wkStart) === target : false;
    });
  }, [query.data, week, wkStart]);
  const taskIds = tasks.map((t) => t.id);

  // Own tracked time only — never anybody else's.
  const { data: taskTotals = {} } = useQuery({
    queryKey: ["task-time-totals", membershipId, "my-tasks", taskIds],
    queryFn: () => fetchMyTaskTotalsForTasks(membershipId!, taskIds),
    enabled: Boolean(membershipId) && taskIds.length > 0,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["my-tasks"] });
    void queryClient.invalidateQueries({ queryKey: ["task-time-totals"] });
  };

  if (!perms.canViewOwnTime) {
    return <AccessDenied message="You do not have access to tasks in this organization." />;
  }

  const byProject = new Map<string, TaskRow[]>();
  const ordered = [...tasks].sort(
    (a, b) => Number(a.status === "completed" || a.status === "cancelled") - Number(b.status === "completed" || b.status === "cancelled"),
  );
  for (const t of ordered) byProject.set(t.projectId, [...(byProject.get(t.projectId) ?? []), t]);

  return (
    <div>
      <PageHeader
        title="My Tasks"
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search"
              className="h-7 w-[150px] text-[12px]"
            />
            <FiltersMenu
              activeCount={Number(bucket !== "all") + Number(week !== "any") + Number(priority !== "all")}
              onReset={() => {
                setBucket("all");
                setWeek("any");
                setPriority("all");
              }}
            >
            <Select value={bucket} onValueChange={(v) => setBucket(v as Bucket)}>
              <SelectTrigger className="h-7 w-[130px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All tasks</SelectItem>
                <SelectItem value="today">Due today</SelectItem>
                <SelectItem value="upcoming">Upcoming</SelectItem>
                <SelectItem value="overdue">Overdue</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
              </SelectContent>
            </Select>
            <Select value={week} onValueChange={(v) => setWeek(v as typeof week)}>
              <SelectTrigger className="h-7 w-[120px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="any">Any week</SelectItem>
                <SelectItem value="last">Last week</SelectItem>
                <SelectItem value="this">This week</SelectItem>
                <SelectItem value="next">Next week</SelectItem>
              </SelectContent>
            </Select>
            <Select value={priority} onValueChange={(v) => setPriority(v as typeof priority)}>
              <SelectTrigger className="h-7 w-[120px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any priority</SelectItem>
                {TASK_PRIORITIES.map((p) => (
                  <SelectItem key={p} value={p}>
                    {TASK_PRIORITY_LABEL[p]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            </FiltersMenu>
          </div>
        }
      />

      <div className="space-y-3 p-4">
        {query.isLoading ? (
          <div className="flex items-center justify-center py-12 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
          </div>
        ) : !tasks.length ? (
          <EmptyState
            title="Nothing assigned"
            description="Tasks assigned to you will show up here."
          />
        ) : (
          [...byProject.entries()].map(([projectId, list]) => (
            <Panel
              key={projectId}
              bodyClassName="p-0"
              title={
                <Link to="/projects/$id" params={{ id: projectId }} className="hover:underline">
                  {list[0]?.projectName ?? "Project"} · {list.length}
                </Link>
              }
            >
              <div className="overflow-x-auto">
                <div className="min-w-[760px]">
                  <TaskListHeader />
                  <div className="divide-y divide-border">
                    {list.map((t) => (
                      <TaskRowLine
                        key={t.id}
                        task={t}
                        canEdit
                        canManageMembers={false}
                        allowTimerOnCompleted={false}
                        organizationId={identity.organizationId}
                        workspaceId={identity.workspaceId}
                        trackedSeconds={taskTotals[t.id] ?? 0}
                        onChanged={refresh}
                        onOpen={() => setOpenTaskId(t.id)}
                        onToggle={async (next) => {
                          await setTaskStatus(t.id, next);
                          refresh();
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </Panel>
          ))
        )}
      </div>

      <TaskDetailDrawer
        taskId={openTaskId}
        onOpenChange={(open) => (!open ? setOpenTaskId(null) : null)}
        canEdit
        canDelete={false}
        sections={[]}
        onChanged={() => refresh()}
        onOpenTask={(id) => setOpenTaskId(id)}
      />
    </div>
  );
}

function TaskListHeader() {
  return (
    <div
      className={`${TASK_GRID} h-9 items-center border-b border-border bg-surface px-3 text-[11px] font-medium tracking-wide text-muted-foreground uppercase`}
    >
      <span className="pl-7">Name</span>
      <span className="flex items-center gap-1">
        <TimerIcon className="h-3.5 w-3.5" aria-hidden />
        <span className="sr-only">Timer</span>
      </span>
      <span>Assignee</span>
      <span>Due date</span>
      <span className="hidden md:block">Priority</span>
      <span className="hidden lg:block">Status</span>
      <span className="hidden xl:block">Tags</span>
    </div>
  );
}
