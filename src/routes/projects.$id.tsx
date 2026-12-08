import { ProjectTechCosts } from "@/components/app/project-tech-costs";
import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowUpDown,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleUser,
  Filter,
  Github,
  LayoutList,
  Loader2,
  Pencil,
  Plus,
  Rows3,
  Search,
  Star,
  Timer as TimerIcon,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MimasIdField, ProjectUpdatesTimeline } from "@/components/app/project-updates";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ConfirmDialog,
  EmptyState,
  KeyValue,
  Panel,
  StatusBadge,
  UserAvatar,
} from "@/components/app/common";
import { AccessDenied } from "@/components/app/permission";
import { useOrganization } from "@/lib/auth/organization-context";
import { useIdentity } from "@/components/app/workspace";
import { TaskTimerButton } from "@/components/app/task-timer-button";
import {
  TaskDueDateControl,
  TaskPriorityControl,
  TaskStatusControl,
  TaskTagsControl,
} from "@/components/app/task-row-controls";
import { NewTaskAssigneePicker, TaskAssigneeControl } from "@/components/app/task-assignee-picker";
import { fetchMyTaskTotals } from "@/lib/time/api";
import { formatDuration } from "@/lib/format";
import { usePermissions } from "@/lib/permissions";
import { githubUrlError } from "@/lib/projects/github";
import { ProjectHealthBadge } from "@/components/app/project-health-badge";
import { ProjectHealthOverrideDialog } from "@/components/app/project-health-override-dialog";
import { useProjectHealth } from "@/lib/projects/use-project-health";
import { useProjectHours, useProjectCosts, currentMonthKey, formatHours, formatMoney } from "@/lib/projects/project-totals";
import { PROJECT_CATEGORIES, PROJECT_CATEGORY_LABEL, projectTypeClientError } from "@/lib/projects/grouping";
import type { ProjectRole } from "@/lib/permissions";
import { saveProjectAsTemplate } from "@/lib/projects/templates";
import { fetchClients } from "@/lib/clients/api";
import { fetchTeams } from "@/lib/teams/api";
import {
  addProjectMembers,
  changeProjectMemberRole,
  changeProjectOwner,
  createProjectSection,
  deleteProject,
  fetchEligibleProjectMembers,
  fetchProject,
  fetchProjectMembers,
  fetchProjectSections,
  renameProjectSection,
  removeProjectMember,
  setProjectArchived,
  updateProject,
  PROJECT_STATUS_LABEL,
  type BillingMethod,
  type BudgetType,
  type ProjectRow,
  type ProjectStatus,
  type ProjectVisibility,
} from "@/lib/projects/api";
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABEL,
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  createTask,
  deleteProjectSection,
  deleteTask,
  fetchTasks,
  moveTask,
  setTaskStatus,
  updateTask,
  type TaskPriority,
  type TaskRow,
  type TaskSort,
  type TaskStatus,
} from "@/lib/tasks/api";
import { TaskRowLine } from "@/components/app/task-row-line";
import { TaskDetailDrawer } from "@/components/app/task-detail";

export const Route = createFileRoute("/projects/$id")({
  head: () => ({
    meta: [
      { title: "Project — tasks, members and progress" },
      {
        name: "description",
        content:
          "Project workspace with tasks, members, owner, client, team, dates, budget settings and full activity history.",
      },
      { property: "og:title", content: "Project — tasks, members and progress" },
      {
        property: "og:description",
        content: "Tasks, members, dates and activity for a single project.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProjectDetailPage,
});

function ProjectDetailPage() {
  const { id } = Route.useParams();
  const identity = useIdentity();
  const perms = usePermissions();
  const queryClient = useQueryClient();
  const membershipId = identity.membershipId;

  const projectQuery = useQuery({
    queryKey: ["project", id, membershipId],
    queryFn: () => fetchProject(id, membershipId),
  });

  const project = projectQuery.data ?? null;
  const healthQuery = useProjectHealth(project?.workspaceId);
  const projectHealth = project ? healthQuery.data?.get(project.id) : undefined;
  const [healthOpen, setHealthOpen] = useState(false);
  const canOverrideHealth = Boolean(
    project &&
      projectHealth &&
      (perms.role === "owner" || perms.role === "manager"),
  );

  // Opening a project that lives in another workspace switches you into it, so
  // the rest of the app stays consistent with what you are looking at.
  const { activeWorkspace, workspaces, switchWorkspace } = useOrganization();
  useEffect(() => {
    if (!project) return;
    if (activeWorkspace?.id === project.workspaceId) return;
    if (workspaces.some((w) => w.id === project.workspaceId)) switchWorkspace(project.workspaceId);
  }, [project, activeWorkspace?.id, workspaces, switchWorkspace]);

  const ctx = project
    ? {
        visibility: project.visibility,
        projectRole: project.myProjectRole,
        isProjectMember: Boolean(project.myProjectRole),
      }
    : null;

  const canManage = ctx ? perms.canManageProject(ctx) : false;
  const canSeeCosts = perms.role === "owner" || perms.role === "manager";
  const canAdminister = ctx ? perms.canAdministerProject(ctx) : false;
  const canCollaborate = ctx ? perms.canCollaborateOnProject(ctx) : false;

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["project", id] });
    void queryClient.invalidateQueries({ queryKey: ["project-tasks", id] });
    void queryClient.invalidateQueries({ queryKey: ["project-members", id] });
    void queryClient.invalidateQueries({ queryKey: ["project-activity", id] });
    void queryClient.invalidateQueries({ queryKey: ["projects"] });
    void queryClient.invalidateQueries({ queryKey: ["project-health"] });
  };

  if (projectQuery.isLoading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
      </div>
    );
  }

  if (!project) {
    return <AccessDenied message="This project does not exist, or you do not have access to it." />;
  }

  return (
    <Tabs defaultValue="list" className="min-w-0 max-w-full overflow-x-hidden">
      <div className="border-b border-border bg-surface px-5 pt-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-primary-soft text-primary">
              <LayoutList className="h-4 w-4" />
            </span>
            <h1 className="truncate text-[17px] font-semibold">{project.name}</h1>
            {project.favorite ? (
              <Star className="h-4 w-4 shrink-0 fill-current text-warning" aria-label="Favorite" />
            ) : null}
            <StatusBadge
              className="shrink-0"
              tone={
                project.status === "active"
                  ? "success"
                  : project.status === "on_hold"
                    ? "warning"
                    : project.status === "completed"
                      ? "primary"
                      : "neutral"
              }
            >
              {PROJECT_STATUS_LABEL[project.status]}
            </StatusBadge>
            <StatusBadge className="hidden shrink-0 sm:inline-flex">
              {project.visibility === "private" ? "Private" : "Workspace"}
            </StatusBadge>
            <StatusBadge className="shrink-0">
              {PROJECT_CATEGORY_LABEL[project.projectType]}
            </StatusBadge>
            <ProjectHealthBadge row={projectHealth} />
            {canOverrideHealth ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-6 shrink-0 px-1.5 text-[11px]"
                onClick={() => setHealthOpen(true)}
              >
                Set health
              </Button>
            ) : null}
            {project.githubUrl ? (
              <a
                href={project.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`GitHub repository ${project.githubOwner}/${project.githubRepo}`}
                title={`${project.githubOwner}/${project.githubRepo}`}
                className="shrink-0 text-muted-foreground hover:text-foreground"
              >
                <Github className="h-4 w-4" />
              </a>
            ) : null}
          </div>
          <Link
            to="/projects"
            className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:underline"
          >
            <ArrowLeft className="h-3 w-3" /> All projects
          </Link>
        </div>
        <div className="mt-0.5 truncate text-xs text-muted-foreground">
          {project.workspaceName}
          {project.clientName ? ` · ${project.clientName}` : ""}
          {project.teamName ? ` · ${project.teamName}` : ""}
        </div>
        <div className="mt-3">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="updates">Updates</TabsTrigger>
            <TabsTrigger value="list">List</TabsTrigger>
            <TabsTrigger value="board">Board</TabsTrigger>
            <TabsTrigger value="members">Members</TabsTrigger>
            {canManage ? <TabsTrigger value="settings">Settings</TabsTrigger> : null}
            {canSeeCosts ? <TabsTrigger value="costs">Costs</TabsTrigger> : null}
          </TabsList>
        </div>
      </div>

      <div className="p-4">
        {canSeeCosts ? (
          <TabsContent value="costs" className="mt-0">
            <ProjectTechCosts
              projectId={project.id}
              organizationId={project.organizationId}
              workspaceId={project.workspaceId}
            />
          </TabsContent>
        ) : null}
        <TabsContent value="overview" className="mt-0">
          <OverviewTab project={project} isOwner={perms.role === "owner"} />
        </TabsContent>
        <TabsContent value="updates" className="mt-0">
          <ProjectUpdatesTimeline projectId={project.id} canPost={canCollaborate || canManage} />
        </TabsContent>
        <TabsContent value="list" className="mt-0">
          <TasksTab
            project={project}
            view="list"
            canEdit={canCollaborate}
            canManage={canManage}
            onChanged={invalidate}
          />
        </TabsContent>
        <TabsContent value="board" className="mt-0">
          <TasksTab
            project={project}
            view="board"
            canEdit={canCollaborate}
            canManage={canManage}
            onChanged={invalidate}
          />
        </TabsContent>
        <TabsContent value="members" className="mt-0">
          <MembersTab
            project={project}
            canManage={canManage}
            canAdminister={canAdminister}
            onChanged={invalidate}
          />
        </TabsContent>
        {canManage ? (
          <TabsContent value="settings" className="mt-0">
            <SettingsTab project={project} canAdminister={canAdminister} onChanged={invalidate} />
          </TabsContent>
        ) : null}
      </div>
      <ProjectHealthOverrideDialog
        open={healthOpen}
        onOpenChange={setHealthOpen}
        projectId={project.id}
        current={projectHealth}
        onSaved={invalidate}
      />
    </Tabs>
  );
}

/* ---------------- overview ---------------- */

function OverviewTab({ project, isOwner }: { project: ProjectRow; isOwner: boolean }) {
  const hoursQuery = useProjectHours(project.workspaceId, project.id);
  const costsQuery = useProjectCosts(project.workspaceId, isOwner);
  const cells = (hoursQuery.data ?? []).filter((c) => c.projectId === project.id);
  const totalSeconds = cells.reduce((a, c) => a + c.totalSeconds, 0);
  const people = [...cells.reduce((m, c) => {
    const cur = m.get(c.membershipId) ?? { name: c.memberName, seconds: 0 };
    cur.seconds += c.totalSeconds;
    return m.set(c.membershipId, cur);
  }, new Map<string, { name: string; seconds: number }>()).values()].sort((a, b) => b.seconds - a.seconds);
  const costRows = (costsQuery.data ?? []).filter((c) => c.projectId === project.id);
  const currency = costRows[0]?.currency ?? "USD";
  const yearCost = costRows.reduce((a, c) => a + c.totalCost, 0);
  const monthCost = costRows.filter((c) => c.month.slice(0, 10) === currentMonthKey()).reduce((a, c) => a + c.totalCost, 0);

  const progress = project.taskCount
    ? Math.round((project.completedTaskCount / project.taskCount) * 100)
    : 0;

  const tasksQuery = useQuery({
    queryKey: ["project-tasks", project.id, "overview"],
    queryFn: () => fetchTasks({ projectId: project.id, status: "open", sort: "due", limit: 50 }),
  });

  const upcoming = (tasksQuery.data ?? [])
    .filter((t) => t.dueDate && t.status !== "completed" && t.status !== "cancelled")
    .sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1))
    .slice(0, 5);

  return (
    <div className="space-y-3">
    <div className="grid gap-3 sm:grid-cols-3">
      <Panel title="Total time">
        <div className="text-[22px] font-semibold tabular-nums">{hoursQuery.isLoading ? "…" : formatHours(totalSeconds)}</div>
        <p className="mt-1 text-[12px] text-muted-foreground">All time tracked on this project</p>
      </Panel>
      {isOwner ? (
        <>
          <Panel title="Cost this month">
            <div className="text-[22px] font-semibold tabular-nums">{costsQuery.isLoading ? "…" : formatMoney(monthCost, currency)}</div>
            <p className="mt-1 text-[12px] text-muted-foreground">Team time plus tech costs</p>
          </Panel>
          <Panel title={`Cost in ${new Date().getFullYear()}`}>
            <div className="text-[22px] font-semibold tabular-nums">{costsQuery.isLoading ? "…" : formatMoney(yearCost, currency)}</div>
            <p className="mt-1 text-[12px] text-muted-foreground">Total so far this year</p>
          </Panel>
        </>
      ) : null}
    </div>
    <Panel title="Time by person">
      {people.length === 0 ? (
        <p className="text-[12px] text-muted-foreground">{hoursQuery.isLoading ? "Loading…" : "No time tracked yet."}</p>
      ) : (
        <ul className="space-y-1.5 text-[13px]">
          {people.map((p) => (
            <li key={p.name} className="flex items-center gap-3">
              <span className="w-40 truncate">{p.name}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded bg-muted">
                <div className="h-full bg-primary" style={{ width: `${totalSeconds ? (p.seconds / totalSeconds) * 100 : 0}%` }} />
              </div>
              <span className="w-20 text-right tabular-nums text-muted-foreground">{formatHours(p.seconds)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
    <div className="grid gap-3 lg:grid-cols-3">
      <Panel title="About" className="lg:col-span-2">
        <p className="text-[13px] text-muted-foreground">
          {project.description || "No description yet."}
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <KeyValue label="Status" value={PROJECT_STATUS_LABEL[project.status]} />
          <KeyValue
            label="Visibility"
            value={project.visibility === "private" ? "Private" : "Workspace"}
          />
          <KeyValue label="Owner" value={project.ownerName ?? "—"} />
          <KeyValue label="Team" value={project.teamName ?? "—"} />
          <KeyValue label="Client" value={project.clientName ?? "—"} />
          <KeyValue label="Members" value={project.memberCount} />
          <KeyValue label="Start date" value={project.startDate ?? "—"} />
          <KeyValue label="Due date" value={project.dueDate ?? "—"} />
          <KeyValue
            label="Estimate"
            value={
              project.estimatedMinutes ? `${Math.round(project.estimatedMinutes / 60)} h` : "—"
            }
          />
          <KeyValue
            label="Source"
            value={project.sourceType === "internal" ? "Internal" : project.sourceType}
          />
        </div>
      </Panel>

      <div className="space-y-3">
        <Panel title="Progress">
          <div className="text-[22px] font-semibold">{progress}%</div>
          <div className="mt-1 h-1.5 overflow-hidden rounded bg-muted">
            <div className="h-full bg-primary" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-2 text-[12px] text-muted-foreground">
            {project.completedTaskCount} of {project.taskCount} tasks completed
          </p>
        </Panel>
        <Panel title="Upcoming deadlines">
          {upcoming.length === 0 ? (
            <p className="text-[12px] text-muted-foreground">Nothing due right now.</p>
          ) : (
            <ul className="space-y-1.5 text-[12px]">
              {upcoming.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">{t.title}</span>
                  <span className="text-muted-foreground">{t.dueDate}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
    </div>
  );
}

/* ---------------- tasks ---------------- */

function TasksTab({
  project,
  view,
  canEdit,
  canManage,
  onChanged,
}: {
  project: ProjectRow;
  view: "list" | "board";
  canEdit: boolean;
  canManage: boolean;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const identity = useIdentity();
  const [searchOpen, setSearchOpen] = useState(false);
  const [focusNonce, setFocusNonce] = useState(0);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(new Set());
  const [newSectionName, setNewSectionName] = useState("");
  const [addingSection, setAddingSection] = useState(false);
  const [taskToDelete, setTaskToDelete] = useState<TaskRow | null>(null);
  const [sectionToDelete, setSectionToDelete] = useState<{ id: string; name: string } | null>(null);
  const [sectionDestination, setSectionDestination] = useState("none");

  // Own tracked time per task — personal only, never other members' time.
  const { data: taskTotals = {} } = useQuery({
    queryKey: ["task-time-totals", identity.membershipId, project.id],
    queryFn: () => fetchMyTaskTotals(identity.membershipId!, project.id),
    enabled: Boolean(identity.membershipId) && view === "list",
  });

  const [status, setStatus] = useState<TaskStatus | "all" | "open">("all");
  const [priority, setPriority] = useState<TaskPriority | "all">("all");
  const [assignee, setAssignee] = useState<string>("all");
  const [due, setDue] = useState<"all" | "today" | "upcoming" | "overdue" | "none">("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<TaskSort>("position");

  const filters = {
    projectId: project.id,
    status,
    priority,
    assigneeMembershipId: assignee,
    due,
    search,
    sort,
    topLevelOnly: true,
  };

  const tasksQuery = useQuery({
    queryKey: ["project-tasks", project.id, filters],
    queryFn: () => fetchTasks(filters),
  });
  const sectionsQuery = useQuery({
    queryKey: ["project-sections", project.id],
    queryFn: () => fetchProjectSections(project.id),
  });
  const peopleQuery = useQuery({
    queryKey: ["project-members", project.id],
    queryFn: () => fetchProjectMembers(project.id),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["project-tasks", project.id] });
    onChanged();
  };

  const add = useMutation({
    mutationFn: async ({
      title,
      sectionId,
      assigneeIds,
    }: {
      title: string;
      sectionId: string | null;
      assigneeIds?: string[];
    }) => {
      // People picked in the inline row may not belong to the project yet;
      // the create RPC only accepts eligible project members.
      const ids = assigneeIds ?? [];
      if (ids.length) {
        const current = new Set((peopleQuery.data ?? []).map((m) => m.membershipId));
        const missing = ids.filter((id) => !current.has(id));
        if (missing.length) await addProjectMembers(project.id, missing);
      }
      await createTask(project.id, {
        title: title.trim(),
        sectionId,
        ...(ids.length ? { assigneeIds: ids } : {}),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["project-members", project.id] });
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const move = useMutation({
    mutationFn: ({ id, sectionId }: { id: string; sectionId: string | null }) =>
      moveTask(id, sectionId),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const changeStatus = useMutation({
    mutationFn: ({ id, next }: { id: string; next: TaskStatus }) => setTaskStatus(id, next),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const addSection = useMutation({
    mutationFn: (name: string) => createProjectSection(project.id, name.trim()),
    onSuccess: () => {
      setNewSectionName("");
      setAddingSection(false);
      void queryClient.invalidateQueries({ queryKey: ["project-sections", project.id] });
      onChanged();
      toast.success("Section added");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const renameSection = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      renameProjectSection(id, name.trim()),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["project-sections", project.id] });
      onChanged();
      toast.success("Section renamed");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removeTask = useMutation({
    mutationFn: (taskId: string) => deleteTask(taskId),
    onSuccess: (_data, taskId) => {
      if (openTaskId === taskId) setOpenTaskId(null);
      setTaskToDelete(null);
      refresh();
      toast.success("Task deleted; tracked time preserved");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removeSection = useMutation({
    mutationFn: ({ sectionId, destination }: { sectionId: string; destination: string }) =>
      deleteProjectSection(sectionId, destination === "none" ? null : destination),
    onSuccess: () => {
      setSectionToDelete(null);
      void queryClient.invalidateQueries({ queryKey: ["project-sections", project.id] });
      refresh();
      toast.success("Section deleted; its tasks were moved");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const tasks = tasksQuery.data ?? [];
  const sections = sectionsQuery.data ?? [];
  const people = peopleQuery.data ?? [];
  const groups = useMemo<{ id: string | null; name: string; tasks: TaskRow[] }[]>(
    () => [
      ...sections.map((s) => ({
        id: s.id as string | null,
        name: s.name,
        tasks: tasks.filter((t) => t.sectionId === s.id),
      })),
      { id: null, name: "No section", tasks: tasks.filter((t) => !t.sectionId) },
    ],
    [sections, tasks],
  );

  // Own tracked time summed per section — same personal data as the row timers.
  const sectionTotals = useMemo(() => {
    const map: Record<string, number> = {};
    for (const group of groups) {
      map[group.id ?? "none"] = group.tasks.reduce((sum, t) => sum + (taskTotals[t.id] ?? 0), 0);
    }
    return map;
  }, [groups, taskTotals]);

  const collapseStorageKey = `chronoly.tasks.collapsed.${identity.membershipId ?? "anonymous"}.${project.id}`;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(collapseStorageKey);
      setCollapsedSections(new Set(saved ? (JSON.parse(saved) as string[]) : []));
    } catch {
      setCollapsedSections(new Set());
    }
  }, [collapseStorageKey]);

  const toggleSection = (sectionId: string | null) => {
    const key = sectionId ?? "none";
    setCollapsedSections((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      try {
        window.localStorage.setItem(collapseStorageKey, JSON.stringify([...next]));
      } catch {
        // Collapse persistence is an optional browser preference.
      }
      return next;
    });
  };

  const dropOn = (sectionId: string | null) => {
    if (!canEdit || !dragId) return;
    const task = tasks.find((t) => t.id === dragId);
    setDragId(null);
    if (task && task.sectionId !== sectionId) move.mutate({ id: task.id, sectionId });
  };

  const activeFilters = [
    status !== "all",
    priority !== "all",
    assignee !== "all",
    due !== "all",
    search.trim().length > 0,
  ].filter(Boolean).length;

  return (
    <div className="surface-panel overflow-hidden">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            size="sm"
            className="h-8 gap-1.5 px-2.5 text-[13px]"
            disabled={!canEdit}
            onClick={() => setFocusNonce((n) => n + 1)}
          >
            <Plus className="h-4 w-4" /> Add task
          </Button>
          {canManage ? (
            addingSection ? (
              <Input
                autoFocus
                value={newSectionName}
                onChange={(event) => setNewSectionName(event.target.value)}
                onBlur={() => {
                  if (!newSectionName.trim()) setAddingSection(false);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && newSectionName.trim()) addSection.mutate(newSectionName);
                  if (event.key === "Escape") {
                    setNewSectionName("");
                    setAddingSection(false);
                  }
                }}
                placeholder="Section name"
                aria-label="New section name"
                className="h-8 w-36 text-[13px]"
                disabled={addSection.isPending}
              />
            ) : (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 gap-1.5 px-2 text-[13px]"
                onClick={() => setAddingSection(true)}
              >
                <Plus className="h-4 w-4" /> Section
              </Button>
            )
          ) : null}
          <span className="hidden text-[12px] text-muted-foreground sm:inline">
            {tasks.length} task{tasks.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-[13px]">
                <Filter className="h-4 w-4" />
                <span className="hidden sm:inline">Filter</span>
                {activeFilters ? (
                  <span className="rounded bg-primary-soft px-1 text-[11px] text-primary">
                    {activeFilters}
                  </span>
                ) : null}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[230px] space-y-2 p-3">
              <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
                <SelectTrigger className="h-8 w-full text-[12px]" aria-label="Filter by status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Any status</SelectItem>
                  <SelectItem value="open">Open only</SelectItem>
                  {TASK_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {TASK_STATUS_LABEL[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={priority} onValueChange={(v) => setPriority(v as typeof priority)}>
                <SelectTrigger className="h-8 w-full text-[12px]" aria-label="Filter by priority">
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
              <Select value={assignee} onValueChange={setAssignee}>
                <SelectTrigger className="h-8 w-full text-[12px]" aria-label="Filter by assignee">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Anyone</SelectItem>
                  {identity.membershipId ? (
                    <SelectItem value={identity.membershipId}>Assigned to me</SelectItem>
                  ) : null}
                  <SelectItem value="none">Unassigned</SelectItem>
                  {people.map((m) => (
                    <SelectItem key={m.membershipId} value={m.membershipId}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={due} onValueChange={(v) => setDue(v as typeof due)}>
                <SelectTrigger className="h-8 w-full text-[12px]" aria-label="Filter by due date">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Any date</SelectItem>
                  <SelectItem value="today">Due today</SelectItem>
                  <SelectItem value="upcoming">Upcoming</SelectItem>
                  <SelectItem value="overdue">Overdue</SelectItem>
                  <SelectItem value="none">No due date</SelectItem>
                </SelectContent>
              </Select>
            </PopoverContent>
          </Popover>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-[13px]">
                <ArrowUpDown className="h-4 w-4" />
                <span className="hidden sm:inline">Sort</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[200px] p-3">
              <Select value={sort} onValueChange={(v) => setSort(v as TaskSort)}>
                <SelectTrigger className="h-8 w-full text-[12px]" aria-label="Sort tasks">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="position">Manual order</SelectItem>
                  <SelectItem value="due">Due date</SelectItem>
                  <SelectItem value="priority">Priority</SelectItem>
                  <SelectItem value="created">Newest</SelectItem>
                  <SelectItem value="updated">Recently updated</SelectItem>
                  <SelectItem value="title">Name</SelectItem>
                </SelectContent>
              </Select>
            </PopoverContent>
          </Popover>

          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-[13px]">
                <Rows3 className="h-4 w-4" />
                <span className="hidden sm:inline">Group</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[200px] p-3">
              <Select value="section">
                <SelectTrigger className="h-8 w-full text-[12px]" aria-label="Group tasks">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="section">Group: Section</SelectItem>
                </SelectContent>
              </Select>
            </PopoverContent>
          </Popover>

          {searchOpen ? (
            <div className="relative w-[150px] sm:w-[190px]">
              <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onBlur={() => {
                  if (!search) setSearchOpen(false);
                }}
                placeholder="Search tasks"
                className="h-8 w-full pl-7 text-[13px]"
              />
            </div>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              aria-label="Search tasks"
              onClick={() => setSearchOpen(true)}
            >
              <Search className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      {tasksQuery.isLoading ? (
        <div className="flex items-center justify-center py-8 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
        </div>
      ) : view === "board" ? (
        <div className="flex gap-3 overflow-x-auto p-3">
          {TASK_STATUSES.map((columnStatus) => (
            <div
              key={columnStatus}
              className="min-w-[230px] flex-1 rounded border border-transparent p-1"
              onDragOver={(e) => canEdit && e.preventDefault()}
              onDrop={() => {
                if (!canEdit || !dragId) return;
                const task = tasks.find((t) => t.id === dragId);
                setDragId(null);
                if (task && task.status !== columnStatus)
                  changeStatus.mutate({ id: task.id, next: columnStatus });
              }}
            >
              <div className="mb-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                {TASK_STATUS_LABEL[columnStatus]} ·{" "}
                {tasks.filter((t) => t.status === columnStatus).length}
              </div>
              <div className="space-y-2">
                {tasks
                  .filter((t) => t.status === columnStatus)
                  .map((t) => (
                    <TaskCard
                      key={t.id}
                      task={t}
                      projectId={project.id}
                      organizationId={project.organizationId}
                      workspaceId={project.workspaceId}
                      canEdit={canEdit}
                      canManageMembers={canManage}
                      draggable={canEdit}
                      onDragStart={() => setDragId(t.id)}
                      onOpen={() => setOpenTaskId(t.id)}
                      {...(canManage ? { onDelete: () => setTaskToDelete(t) } : {})}
                    />
                  ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="max-w-full min-w-0 overflow-x-auto overscroll-x-contain">
          <div className="w-max min-w-full">
            <TaskListHeader />
            {groups.map((group, groupIndex) => (
              <div
                key={group.id ?? "none"}
                onDragOver={(e) => canEdit && e.preventDefault()}
                onDrop={() => dropOn(group.id)}
                className="border-b border-border last:border-b-0"
              >
                <SectionHeader
                  id={group.id}
                  name={group.name}
                  taskCount={group.tasks.length}
                  trackedSeconds={sectionTotals[group.id ?? "none"] ?? 0}
                  collapsed={collapsedSections.has(group.id ?? "none")}
                  canRename={canManage && group.id !== null}
                  pending={renameSection.isPending}
                  onToggle={() => toggleSection(group.id)}
                  onRename={(name) => {
                    if (group.id) return renameSection.mutateAsync({ id: group.id, name });
                    return Promise.resolve();
                  }}
                  {...(canManage && group.id ? { onDelete: () => {
                    setSectionToDelete({ id: group.id!, name: group.name });
                    setSectionDestination("none");
                  } } : {})}
                />
                {!collapsedSections.has(group.id ?? "none") ? (
                  <div className="divide-y divide-border/60 border-t border-border/60">
                    {group.tasks.map((t) => (
                      <TaskRowLine
                        key={t.id}
                        task={t}
                        projectId={project.id}
                        organizationId={project.organizationId}
                        workspaceId={project.workspaceId}
                        trackedSeconds={taskTotals[t.id] ?? 0}
                        canEdit={canEdit}
                        canManageMembers={canManage}
                        allowTimerOnCompleted
                        stickyTitle
                        draggable={canEdit && sort === "position"}
                        onDragStart={() => setDragId(t.id)}
                        onOpen={() => setOpenTaskId(t.id)}
                        onToggle={(next) => changeStatus.mutate({ id: t.id, next })}
                        onChanged={refresh}
                        {...(canManage ? { onDelete: () => setTaskToDelete(t) } : {})}
                      />
                    ))}
                    {canEdit ? (
                      <InlineTaskInput
                        sectionName={group.name}
                        pending={add.isPending}
                        focusNonce={groupIndex === 0 ? focusNonce : 0}
                        projectId={project.id}
                        organizationId={project.organizationId}
                        workspaceId={project.workspaceId}
                        canManageMembers={canManage}
                        onAdd={(newTitle, assigneeIds) =>
                          add.mutateAsync({
                            title: newTitle,
                            sectionId: group.id,
                            assigneeIds,
                          })
                        }
                      />
                    ) : !group.tasks.length ? (
                      <div className="flex h-11 items-center px-10 text-[13px] text-muted-foreground">
                        No tasks in this section
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(taskToDelete)}
        onOpenChange={(open) => { if (!open) setTaskToDelete(null); }}
        title={`Delete ${taskToDelete?.title ?? "this task"}?`}
        description="Its subtasks will be deleted too. Tracked time and history are preserved. This won't affect the item in a connected app."
        confirmLabel="Delete task"
        destructive
        pending={removeTask.isPending}
        onConfirm={() => { if (taskToDelete) removeTask.mutate(taskToDelete.id); }}
      />

      <Dialog
        open={Boolean(sectionToDelete)}
        onOpenChange={(open) => { if (!open) setSectionToDelete(null); }}
      >
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Delete {sectionToDelete?.name}?</DialogTitle>
          </DialogHeader>
          <p className="text-[13px] text-muted-foreground">
            Choose where to move its tasks. Their tracked time stays unchanged.
          </p>
          <div className="grid gap-1.5">
            <Label htmlFor="section-delete-destination">Move tasks to</Label>
            <Select value={sectionDestination} onValueChange={setSectionDestination}>
              <SelectTrigger id="section-delete-destination" aria-label="Move tasks to">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No section</SelectItem>
                {sections.filter((s) => s.id !== sectionToDelete?.id).map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSectionToDelete(null)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={removeSection.isPending}
              onClick={() => {
                if (sectionToDelete) removeSection.mutate({ sectionId: sectionToDelete.id, destination: sectionDestination });
              }}
            >
              {removeSection.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
              Delete section
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <TaskDetailDrawer
        taskId={openTaskId}
        onOpenChange={(open) => (!open ? setOpenTaskId(null) : null)}
        canEdit={canEdit}
        canDelete={canManage}
        people={people}
        canManageMembers={canManage}
        sections={sections}
        onChanged={refresh}
        onOpenTask={(id) => setOpenTaskId(id)}
      />
    </div>
  );
}

const PRIORITY_TONE: Record<TaskPriority, "neutral" | "primary" | "warning" | "danger"> = {
  low: "neutral",
  normal: "primary",
  high: "warning",
  urgent: "danger",
};

const STATUS_TONE: Record<TaskStatus, "neutral" | "primary" | "success" | "warning" | "danger"> = {
  todo: "neutral",
  in_progress: "primary",
  blocked: "warning",
  completed: "success",
  cancelled: "danger",
};

const TASK_GRID =
  "grid grid-cols-[minmax(220px,1fr)_92px_150px_118px] md:grid-cols-[minmax(220px,1fr)_92px_150px_118px_104px] lg:grid-cols-[minmax(220px,1fr)_92px_150px_118px_104px_118px] xl:grid-cols-[minmax(220px,1fr)_92px_150px_118px_104px_118px_180px]";

function TaskListHeader() {
  return (
    <div
      className={`${TASK_GRID} sticky top-0 z-20 h-9 items-center border-b border-border bg-surface px-3 text-[11px] font-medium tracking-wide text-muted-foreground uppercase`}
    >
      <span className="sticky left-0 bg-surface pl-7">Name</span>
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

function OverflowTooltip({ children }: { children: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const checkOverflow = () => {
    const node = ref.current;
    setOverflowing(Boolean(node && node.scrollWidth > node.clientWidth));
  };
  const text = (
    <span ref={ref} className="block truncate">
      {children}
    </span>
  );
  if (!overflowing) {
    return (
      <span onMouseEnter={checkOverflow} className="block min-w-0 truncate">
        {text}
      </span>
    );
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span onMouseEnter={checkOverflow} className="block min-w-0 truncate">
          {text}
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-sm">
        {children}
      </TooltipContent>
    </Tooltip>
  );
}

function SectionHeader({
  name,
  taskCount,
  trackedSeconds,
  collapsed,
  canRename,
  pending,
  onToggle,
  onRename,
  onDelete,
}: {
  id: string | null;
  name: string;
  taskCount: number;
  trackedSeconds: number;
  collapsed: boolean;
  canRename: boolean;
  pending: boolean;
  onToggle: () => void;
  onRename: (name: string) => Promise<unknown>;
  onDelete?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  useEffect(() => setValue(name), [name]);

  const save = async () => {
    const next = value.trim();
    if (!next || next === name) {
      setValue(name);
      setEditing(false);
      return;
    }
    await onRename(next);
    setEditing(false);
  };

  return (
    <div className="group sticky left-0 flex h-11 w-full items-center gap-2 px-3 text-[14px] font-semibold hover:bg-muted/40">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onToggle}
        className="h-7 w-7 shrink-0"
        aria-label={`${collapsed ? "Expand" : "Collapse"} ${name}`}
        aria-expanded={!collapsed}
      >
        {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </Button>
      {editing ? (
        <Input
          autoFocus
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onBlur={() => void save()}
          onKeyDown={(event) => {
            if (event.key === "Enter") void save();
            if (event.key === "Escape") {
              setValue(name);
              setEditing(false);
            }
          }}
          disabled={pending}
          aria-label={`Rename ${name} section`}
          className="h-8 max-w-64 text-[14px] font-semibold"
        />
      ) : (
        <span className="truncate">{name}</span>
      )}
      {!editing && canRename ? (
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
          onClick={() => setEditing(true)}
          aria-label={`Rename ${name} section`}
        >
          <Pencil className="h-3.5 w-3.5" />
        </Button>
      ) : null}
      {!editing && onDelete ? (
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-destructive opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
          onClick={onDelete}
          aria-label={`Delete ${name} section`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      ) : null}
      <span className="text-[12px] font-normal text-muted-foreground">{taskCount}</span>
      <span className="ml-2 font-mono text-[12px] font-normal tabular-nums text-muted-foreground" title="Your tracked time in this section">
        {formatDuration(trackedSeconds)}
      </span>
    </div>
  );
}

function InlineTaskInput({
  sectionName,
  pending,
  focusNonce = 0,
  projectId,
  organizationId,
  workspaceId,
  canManageMembers,
  onAdd,
}: {
  sectionName: string;
  pending: boolean;
  focusNonce?: number;
  projectId: string;
  organizationId: string | null;
  workspaceId: string | null;
  canManageMembers: boolean;
  onAdd: (title: string, assigneeIds: string[]) => Promise<unknown>;
}) {
  const [value, setValue] = useState("");
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusNonce > 0) inputRef.current?.focus();
  }, [focusNonce]);
  const submit = async () => {
    const next = value.trim();
    if (!next || pending) return;
    await onAdd(next, assigneeIds);
    setValue("");
    setAssigneeIds([]);
  };
  return (
    <div className={`${TASK_GRID} h-11 items-center px-3`}>
      <div className="sticky left-0 flex min-w-0 items-center gap-2 pl-1">
        <Plus className="h-4 w-4 shrink-0 text-muted-foreground" />
        <Input
          ref={inputRef}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void submit();
          }}
          disabled={pending}
          aria-label={`Add task to ${sectionName}`}
          placeholder="Add task"
          className="h-8 border-transparent bg-transparent px-1 text-[14px] shadow-none hover:border-border focus-visible:border-input"
        />
      </div>
      <span />
      <div className="flex min-w-0 items-center pr-3">
        <NewTaskAssigneePicker
          projectId={projectId}
          organizationId={organizationId}
          workspaceId={workspaceId}
          selected={assigneeIds}
          canManageMembers={canManageMembers}
          onChange={setAssigneeIds}
        />
      </div>
    </div>
  );
}

function TaskCard({
  task,
  projectId,
  organizationId,
  workspaceId,
  canEdit,
  canManageMembers,
  draggable,
  onDragStart,
  onOpen,
  onDelete,
}: {
  task: TaskRow;
  projectId: string;
  organizationId: string | null;
  workspaceId: string | null;
  canEdit: boolean;
  canManageMembers: boolean;
  draggable: boolean;
  onDragStart: () => void;
  onOpen: () => void;
  onDelete?: () => void;
}) {
  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      className="w-full rounded border border-border bg-surface p-2.5 text-left hover:border-primary"
    >
      <div className="flex items-start gap-1">
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left text-[13px]">
          {task.title}
        </button>
        {onDelete ? (
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 shrink-0 text-destructive"
            onClick={onDelete}
            aria-label={`Delete ${task.title}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        ) : null}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
        <StatusBadge tone={PRIORITY_TONE[task.priority]}>
          {TASK_PRIORITY_LABEL[task.priority]}
        </StatusBadge>
        {task.blocked ? <StatusBadge tone="warning">Blocked</StatusBadge> : null}
        <TaskAssigneeControl
          taskId={task.id}
          projectId={projectId}
          organizationId={organizationId}
          workspaceId={workspaceId}
          assignees={task.assignees}
          canEdit={canEdit}
          canManageMembers={canManageMembers}
        />
        {task.dueDate ? <span>· {task.dueDate}</span> : null}
      </div>
    </div>
  );
}

/* ---------------- members ---------------- */

function MembersTab({
  project,
  canManage,
  canAdminister,
  onChanged,
}: {
  project: ProjectRow;
  canManage: boolean;
  canAdminister: boolean;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<string | null>(null);

  const membersQuery = useQuery({
    queryKey: ["project-members", project.id],
    queryFn: () => fetchProjectMembers(project.id),
  });
  const eligibleQuery = useQuery({
    queryKey: ["eligible-project-members", project.organizationId, project.workspaceId],
    queryFn: () => fetchEligibleProjectMembers(project.organizationId, project.workspaceId),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["project-members", project.id] });
    onChanged();
  };

  const add = useMutation({
    mutationFn: () => addProjectMembers(project.id, selected),
    onSuccess: () => {
      toast.success("Members added");
      setSelected([]);
      setAdding(false);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const changeRole = useMutation({
    mutationFn: ({ id, role }: { id: string; role: ProjectRole }) =>
      changeProjectMemberRole(project.id, id, role),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const makeOwner = useMutation({
    mutationFn: (id: string) => changeProjectOwner(project.id, id),
    onSuccess: () => {
      toast.success("Project owner changed");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => removeProjectMember(project.id, id),
    onSuccess: () => {
      toast.success("Member removed");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const members = membersQuery.data ?? [];
  const existing = new Set(members.map((m) => m.membershipId));
  const candidates = (eligibleQuery.data ?? []).filter((m) => !existing.has(m.membershipId));

  return (
    <Panel
      title={`Members · ${members.length}`}
      bodyClassName="p-0"
      actions={
        canManage ? (
          <Button size="sm" className="h-7" onClick={() => setAdding(true)}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Add member
          </Button>
        ) : null
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-[13px]">
          <thead>
            <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
              <th className="data-cell text-left font-medium">Person</th>
              <th className="data-cell text-left font-medium">Email</th>
              <th className="data-cell text-left font-medium">Organization role</th>
              <th className="data-cell text-left font-medium">Project role</th>
              <th className="data-cell text-left font-medium">Status</th>
              <th className="data-cell" />
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.membershipId} className="border-b border-border last:border-0">
                <td className="data-cell">
                  <div className="flex items-center gap-2">
                    <UserAvatar name={m.name} size={20} />
                    {m.name}
                  </div>
                </td>
                <td className="data-cell text-muted-foreground">{m.email ?? "—"}</td>
                <td className="data-cell text-muted-foreground">{m.orgRole}</td>
                <td className="data-cell">
                  {canAdminister && m.projectRole !== "owner" ? (
                    <Select
                      value={m.projectRole}
                      onValueChange={(v) =>
                        changeRole.mutate({ id: m.membershipId, role: v as ProjectRole })
                      }
                    >
                      <SelectTrigger className="h-7 w-[130px] text-[12px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="manager">Project manager</SelectItem>
                        <SelectItem value="member">Project member</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    <StatusBadge tone={m.projectRole === "owner" ? "primary" : "neutral"}>
                      {m.projectRole === "owner"
                        ? "Project owner"
                        : m.projectRole === "manager"
                          ? "Project manager"
                          : "Project member"}
                    </StatusBadge>
                  )}
                </td>
                <td className="data-cell text-muted-foreground">{m.status}</td>
                <td className="data-cell text-right whitespace-nowrap">
                  {canAdminister && m.projectRole !== "owner" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7"
                      onClick={() => makeOwner.mutate(m.membershipId)}
                    >
                      Make owner
                    </Button>
                  ) : null}
                  {canManage && m.projectRole !== "owner" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7"
                      onClick={() => setConfirm(m.membershipId)}
                    >
                      Remove
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
        Only people who already belong to this workspace can be added. To invite someone new, go to
        Team &gt; Members.
      </p>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Add project members</DialogTitle>
          </DialogHeader>
          <div className="max-h-64 space-y-1 overflow-y-auto rounded border border-border p-2">
            {candidates.map((m) => (
              <label key={m.membershipId} className="flex items-center gap-2 text-[12px]">
                <input
                  type="checkbox"
                  checked={selected.includes(m.membershipId)}
                  onChange={(e) =>
                    setSelected((prev) =>
                      e.target.checked
                        ? [...prev, m.membershipId]
                        : prev.filter((id) => id !== m.membershipId),
                    )
                  }
                />
                {m.name}
              </label>
            ))}
            {candidates.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">
                Everyone with workspace access is already on this project.
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={!selected.length} onClick={() => add.mutate()}>
              Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={(v) => (!v ? setConfirm(null) : null)}
        title="Remove this person from the project?"
        description="Their tracked time and history stay on the project."
        confirmLabel="Remove"
        onConfirm={() => {
          if (confirm) remove.mutate(confirm);
          setConfirm(null);
        }}
      />
    </Panel>
  );
}

/* ---------------- activity ---------------- */

const ACTION_LABEL: Record<string, string> = {
  project_created: "created the project",
  project_updated: "updated the project",
  project_status_changed: "changed the status",
  project_visibility_changed: "changed the visibility",
  project_team_changed: "changed the team",
  project_client_changed: "changed the client",
  project_owner_changed: "changed the project owner",
  project_member_added: "added a member",
  project_member_removed: "removed a member",
  project_member_role_changed: "changed a project role",
  project_archived: "archived the project",
  project_deleted: "deleted the project",
  project_restored: "restored the project",
  section_created: "created a section",
  section_updated: "renamed a section",
  section_reordered: "reordered sections",
};

/* ---------------- settings ---------------- */

function SettingsTab({
  project,
  canAdminister,
  onChanged,
}: {
  project: ProjectRow;
  canAdminister: boolean;
  onChanged: () => void;
}) {
  const { activeOrganization } = useOrganization();
  const navigate = useNavigate();
  const perms = usePermissions();
  const canEditRepo = perms.role === "owner" || perms.role === "manager";
  const orgId = activeOrganization?.id ?? project.organizationId;
  const [name, setName] = useState(project.name);
  const [projectType, setProjectType] = useState(project.projectType);
  const [githubUrl, setGithubUrl] = useState(project.githubUrl ?? "");
  const [confirmInternal, setConfirmInternal] = useState(false);
  const [description, setDescription] = useState(project.description ?? "");
  const [status, setStatus] = useState<ProjectStatus>(project.status);
  const [visibility, setVisibility] = useState<ProjectVisibility>(project.visibility);
  const [teamId, setTeamId] = useState(project.teamId ?? "none");
  const [clientId, setClientId] = useState(project.clientId ?? "none");
  useEffect(() => {
    setProjectType(project.projectType);
    setClientId(project.clientId ?? "none");
    setGithubUrl(project.githubUrl ?? "");
  }, [project.projectType, project.clientId, project.githubUrl]);
  const typeError = projectTypeClientError(projectType, clientId === "none" ? null : clientId);
  const repoError = githubUrlError(githubUrl);
  const [startDate, setStartDate] = useState(project.startDate ?? "");
  const [dueDate, setDueDate] = useState(project.dueDate ?? "");
  const [estimateHours, setEstimateHours] = useState(
    project.estimatedMinutes ? String(project.estimatedMinutes / 60) : "",
  );
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templateName, setTemplateName] = useState(`${project.name} template`);
  const [templateTasks, setTemplateTasks] = useState(true);
  const saveTemplate = useMutation({
    mutationFn: () =>
      saveProjectAsTemplate({
        projectId: project.id,
        name: templateName,
        includeTasks: templateTasks,
      }),
    onSuccess: () => {
      toast.success("Saved as a template for your organization");
      setTemplateOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const [billingMethod, setBillingMethod] = useState<BillingMethod>(project.billingMethod);
  const [projectRate, setProjectRate] = useState(
    project.projectRate !== null ? String(project.projectRate) : "",
  );
  const [fixedFee, setFixedFee] = useState(
    project.fixedFee !== null ? String(project.fixedFee) : "",
  );
  const [budgetType, setBudgetType] = useState<BudgetType>(project.budgetType);
  const [budgetLimit, setBudgetLimit] = useState(
    project.budgetLimit !== null ? String(project.budgetLimit) : "",
  );
  const [sectionName, setSectionName] = useState("");
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [confirmDeleteProject, setConfirmDeleteProject] = useState(false);

  useEffect(() => {
    setName(project.name);
    setStatus(project.status);
    setVisibility(project.visibility);
  }, [project.name, project.status, project.visibility]);

  const queryClient = useQueryClient();
  const teamsQuery = useQuery({
    queryKey: ["teams-lite", orgId, project.workspaceId],
    queryFn: () =>
      fetchTeams({ organizationId: orgId, workspaceId: project.workspaceId, status: "active" }),
  });
  const clientsQuery = useQuery({
    queryKey: ["clients-lite", orgId, project.workspaceId],
    queryFn: () =>
      fetchClients({ organizationId: orgId, workspaceId: project.workspaceId, status: "active" }),
  });
  const sectionsQuery = useQuery({
    queryKey: ["project-sections", project.id],
    queryFn: () => fetchProjectSections(project.id),
  });

  const invalidDates = Boolean(startDate && dueDate && dueDate < startDate);

  const save = useMutation({
    mutationFn: () =>
      updateProject(project.id, {
        name,
        description,
        status,
        visibility,
        teamId: teamId === "none" ? null : teamId,
        clientId: clientId === "none" ? null : clientId,
        projectType,
        ...(canEditRepo
          ? { githubUrl: githubUrl.trim() || null }
          : {}),
        startDate: startDate || null,
        dueDate: dueDate || null,
        estimatedMinutes: estimateHours ? Math.round(Number(estimateHours) * 60) : null,
        billingMethod,
        projectRate: projectRate ? Number(projectRate) : null,
        fixedFee: fixedFee ? Number(fixedFee) : null,
        budgetType,
        budgetLimit: budgetLimit ? Number(budgetLimit) : null,
      }),
    onSuccess: () => {
      toast.success("Project saved");
      onChanged();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const archive = useMutation({
    mutationFn: (archived: boolean) => setProjectArchived(project.id, archived),
    onSuccess: (_d, archived) => {
      toast.success(archived ? "Project archived" : "Project restored");
      onChanged();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removeProject = useMutation({
    mutationFn: () => deleteProject(project.id),
    onSuccess: () => {
      toast.success("Project deleted; tracked time preserved");
      onChanged();
      void navigate({ to: "/projects" });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const addSection = useMutation({
    mutationFn: () => createProjectSection(project.id, sectionName),
    onSuccess: () => {
      setSectionName("");
      void queryClient.invalidateQueries({ queryKey: ["project-sections", project.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Panel title="Project details">
        <div className="grid gap-3">
          <MimasIdField entity="project" id={project.id} value={project.mimasId} />
          <div className="grid gap-1.5">
            <Label className="text-[12px]">Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} className="h-8" />
          </div>
          <div className="grid gap-1.5">
            <Label className="text-[12px]">Description</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as ProjectStatus)}>
                <SelectTrigger className="h-8 text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="planned">Planned</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="on_hold">On hold</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Visibility</Label>
              <Select
                value={visibility}
                disabled={!canAdminister}
                onValueChange={(v) => setVisibility(v as ProjectVisibility)}
              >
                <SelectTrigger className="h-8 text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="workspace">Workspace</SelectItem>
                  <SelectItem value="private">Private</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Team</Label>
              <Select value={teamId} onValueChange={setTeamId}>
                <SelectTrigger className="h-8 text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No team</SelectItem>
                  {(teamsQuery.data ?? []).map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Client</Label>
              <Select
                value={clientId}
                onValueChange={setClientId}
                disabled={projectType === "internal"}
              >
                <SelectTrigger className="h-8 text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">
                    {projectType === "client" ? "Choose a client" : "No client"}
                  </SelectItem>
                  {(clientsQuery.data ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Category</Label>
              <Select
                value={projectType}
                onValueChange={(v) => {
                  if (v === "internal") {
                    if (clientId !== "none") setConfirmInternal(true);
                    else setProjectType("internal");
                  } else setProjectType(v as typeof projectType);
                }}
              >
                <SelectTrigger className="h-8 text-[12px]" aria-label="Project category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROJECT_CATEGORIES.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {typeError ? <p className="text-[11px] text-muted-foreground">{typeError}</p> : null}
            </div>
          </div>
          {canEditRepo ? (
            <div className="grid gap-1.5">
              <Label htmlFor="project-github-url" className="text-[12px]">
                GitHub repository
              </Label>
              <Input
                id="project-github-url"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                placeholder="https://github.com/owner/repo"
                className="h-8"
                aria-invalid={Boolean(repoError)}
              />
              {repoError ? <p className="text-[11px] text-destructive">{repoError}</p> : null}
            </div>
          ) : null}
          <ConfirmDialog
            open={confirmInternal}
            onOpenChange={setConfirmInternal}
            title="Make this an internal project?"
            description="Internal projects have no client, so the client will be removed when you save."
            confirmLabel="Make internal"
            onConfirm={() => {
              setProjectType("internal");
              setClientId("none");
              setConfirmInternal(false);
            }}
          />
          <div className="grid grid-cols-3 gap-3">
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Start</Label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-8"
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Due</Label>
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-8"
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Estimate (h)</Label>
              <Input
                type="number"
                min={0}
                value={estimateHours}
                onChange={(e) => setEstimateHours(e.target.value)}
                className="h-8"
              />
            </div>
          </div>
          {invalidDates ? (
            <p className="text-[11px] text-destructive">
              The due date cannot be before the start date.
            </p>
          ) : null}
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              disabled={
                !name.trim() || invalidDates || !!typeError || !!repoError || save.isPending
              }
              onClick={() => save.mutate()}
            >
              {save.isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
              Save changes
            </Button>
            {project.status === "archived" ? (
              <Button size="sm" variant="outline" onClick={() => archive.mutate(false)}>
                Restore project
              </Button>
            ) : canAdminister ? (
              <Button size="sm" variant="outline" onClick={() => setConfirmArchive(true)}>
                Archive project
              </Button>
            ) : null}
            <Button size="sm" variant="outline" onClick={() => setTemplateOpen(true)}>
              Save as template
            </Button>
            {canAdminister ? (
              <Button
                size="sm"
                variant="outline"
                className="text-destructive"
                onClick={() => setConfirmDeleteProject(true)}
              >
                <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete project
              </Button>
            ) : null}
          </div>
        </div>
      </Panel>

      <div className="space-y-3">
        <Panel title="Budget & billing">
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Billing method</Label>
              <Select
                value={billingMethod}
                onValueChange={(v) => setBillingMethod(v as BillingMethod)}
              >
                <SelectTrigger className="h-8 text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="non_billable">Non-billable</SelectItem>
                  <SelectItem value="project_rate">Project rate</SelectItem>
                  <SelectItem value="member_rate">Member rate</SelectItem>
                  <SelectItem value="fixed_fee">Fixed fee</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label className="text-[12px]">Project rate</Label>
                <Input
                  type="number"
                  min={0}
                  value={projectRate}
                  onChange={(e) => setProjectRate(e.target.value)}
                  className="h-8"
                />
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px]">Fixed fee</Label>
                <Input
                  type="number"
                  min={0}
                  value={fixedFee}
                  onChange={(e) => setFixedFee(e.target.value)}
                  className="h-8"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label className="text-[12px]">Budget type</Label>
                <Select value={budgetType} onValueChange={(v) => setBudgetType(v as BudgetType)}>
                  <SelectTrigger className="h-8 text-[12px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No budget</SelectItem>
                    <SelectItem value="hours">Hours</SelectItem>
                    <SelectItem value="money">Money</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-[12px]">Budget limit</Label>
                <Input
                  type="number"
                  min={0}
                  value={budgetLimit}
                  onChange={(e) => setBudgetLimit(e.target.value)}
                  className="h-8"
                />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Budget and rates are saved together with the project details.
            </p>
          </div>
        </Panel>

        <Panel title="Sections">
          <ul className="space-y-1 text-[12px]">
            {(sectionsQuery.data ?? []).map((s) => (
              <li key={s.id} className="flex items-center justify-between">
                <span>{s.name}</span>
                <span className="text-muted-foreground">#{s.position + 1}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-center gap-2">
            <Input
              value={sectionName}
              onChange={(e) => setSectionName(e.target.value)}
              placeholder="New section"
              className="h-8 text-[13px]"
            />
            <Button
              size="sm"
              className="h-8"
              disabled={!sectionName.trim()}
              onClick={() => addSection.mutate()}
            >
              Add
            </Button>
          </div>
        </Panel>
      </div>

      <Dialog open={templateOpen} onOpenChange={setTemplateOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Save as template</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Template name</Label>
              <Input
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                className="h-8"
              />
            </div>
            <label className="flex items-center gap-2 text-[12px]">
              <input
                type="checkbox"
                checked={templateTasks}
                onChange={(e) => setTemplateTasks(e.target.checked)}
              />
              Include this project's tasks as sample tasks
            </label>
            <p className="text-[11px] text-muted-foreground">
              Only people in your organization will see this template.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setTemplateOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!templateName.trim() || saveTemplate.isPending}
              onClick={() => saveTemplate.mutate()}
            >
              {saveTemplate.isPending ? (
                <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
              ) : null}
              Save template
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDeleteProject}
        onOpenChange={setConfirmDeleteProject}
        title={`Delete ${project.name}?`}
        description="Its tasks and sections will be removed from active views. Tracked time remains available in historical reports. This cannot be undone and won't affect the connected app."
        confirmLabel="Delete project"
        destructive
        pending={removeProject.isPending}
        onConfirm={() => removeProject.mutate()}
      />

      <ConfirmDialog
        open={confirmArchive}
        onOpenChange={setConfirmArchive}
        title="Archive this project?"
        description={
          project.sourceType && project.sourceType !== "internal"
            ? "Tasks, members, tracked time and history are kept. You can restore it any time. This won't affect the item in the connected app."
            : "Tasks, members, tracked time and history are kept. You can restore it any time."
        }
        confirmLabel="Archive"
        onConfirm={() => archive.mutate(true)}
      />
    </div>
  );
}
