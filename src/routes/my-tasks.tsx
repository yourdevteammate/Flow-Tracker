import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState, PageHeader, Panel, StatusBadge } from "@/components/app/common";
import { AccessDenied } from "@/components/app/permission";
import { TaskDetailDrawer } from "@/components/app/task-detail";
import { useIdentity } from "@/components/app/workspace";
import { usePermissions } from "@/lib/permissions";
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABEL,
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  fetchTasks,
  setTaskStatus,
  type TaskPriority,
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

function MyTasksPage() {
  const identity = useIdentity();
  const perms = usePermissions();
  const queryClient = useQueryClient();
  const [bucket, setBucket] = useState<Bucket>("all");
  const [priority, setPriority] = useState<TaskPriority | "all">("all");
  const [search, setSearch] = useState("");
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);

  const membershipId = identity.membershipId;
  const filters = {
    ...(identity.organizationId ? { organizationId: identity.organizationId } : {}),
    assigneeMembershipId: membershipId ?? "all",
    status: (bucket === "completed" ? "completed" : "open") as TaskStatus | "open",
    due: (bucket === "all" || bucket === "completed" ? "all" : bucket) as
      | "all"
      | "today"
      | "upcoming"
      | "overdue",
    priority,
    search,
    sort: "due" as const,
    topLevelOnly: false,
  };

  const query = useQuery({
    queryKey: ["my-tasks", membershipId, filters],
    queryFn: () => fetchTasks(filters),
    enabled: Boolean(membershipId),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["my-tasks"] });

  if (!perms.canViewOwnTime) {
    return <AccessDenied message="You do not have access to tasks in this organization." />;
  }

  const tasks = query.data ?? [];
  const byProject = new Map<string, typeof tasks>();
  for (const t of tasks) byProject.set(t.projectId, [...(byProject.get(t.projectId) ?? []), t]);

  return (
    <div>
      <PageHeader
        title="My Tasks"
        subtitle="Everything assigned to you across projects."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search"
              className="h-7 w-[150px] text-[12px]"
            />
            <Select value={bucket} onValueChange={(v) => setBucket(v as Bucket)}>
              <SelectTrigger className="h-7 w-[130px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All open</SelectItem>
                <SelectItem value="today">Due today</SelectItem>
                <SelectItem value="upcoming">Upcoming</SelectItem>
                <SelectItem value="overdue">Overdue</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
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
              <div className="divide-y divide-border">
                {list.map((t) => (
                  <div key={t.id} className="flex items-center gap-2 px-3 py-2 hover:bg-surface">
                    <input
                      type="checkbox"
                      checked={t.status === "completed"}
                      onChange={async (e) => {
                        await setTaskStatus(t.id, e.target.checked ? "completed" : "todo");
                        void refresh();
                      }}
                    />
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left text-[13px] hover:underline"
                      onClick={() => setOpenTaskId(t.id)}
                    >
                      {t.title}
                    </button>
                    {t.blocked ? <StatusBadge tone="warning">Blocked</StatusBadge> : null}
                    <StatusBadge>{TASK_STATUS_LABEL[t.status]}</StatusBadge>
                    <span className="w-[100px] text-[11px] text-muted-foreground">
                      {TASK_PRIORITY_LABEL[t.priority]}
                    </span>
                    <span className="w-[90px] text-[11px] text-muted-foreground">
                      {t.dueDate ?? ""}
                    </span>
                  </div>
                ))}
              </div>
            </Panel>
          ))
        )}
        {TASK_STATUSES.length === 0 ? null : null}
      </div>

      <TaskDetailDrawer
        taskId={openTaskId}
        onOpenChange={(open) => (!open ? setOpenTaskId(null) : null)}
        canEdit
        canDelete={false}
        people={[]}
        sections={[]}
        onChanged={() => void refresh()}
        onOpenTask={(id) => setOpenTaskId(id)}
      />
    </div>
  );
}
