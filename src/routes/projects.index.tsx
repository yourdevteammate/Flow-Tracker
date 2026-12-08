import { toISODate } from "@/lib/time/api";
import { FiltersMenu } from "@/components/app/filters-menu";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, getRouteApi, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Columns3, Github, LayoutList, Loader2, Plus, Search, Star } from "lucide-react";
import {
  PROJECT_GROUP_SORTS,
  groupByType,
  isProjectGroupSort,
  projectTypeClientError,
  PROJECT_CATEGORIES,
  sortProjects,
  type ProjectGroupSort,
} from "@/lib/projects/grouping";
import {
  countActiveProjectFilters,
  defaultProjectFilters,
  type ProjectFilterState,
} from "@/lib/projects/filters";
import { isStringArray, useUiPreference } from "@/lib/preferences/ui-preferences";
import { useProjectHealth } from "@/lib/projects/use-project-health";
import { useProjectHours, useProjectCosts, currentMonthKey, formatHours, formatMoney } from "@/lib/projects/project-totals";
import { HEALTH_LABEL, HEALTH_ORDER, isProjectHealth, type ProjectHealth } from "@/lib/projects/health";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState, PageHeader, Panel, StatusBadge } from "@/components/app/common";
import { RequirePermission } from "@/components/app/permission";
import { providerLabel } from "@/lib/integrations/registry";
import { useOrganization } from "@/lib/auth/organization-context";
import { useIdentity } from "@/components/app/workspace";
import { usePermissions } from "@/lib/permissions";
import { ProjectCategoryPicker } from "@/components/app/project-category-picker";
import { fetchClients } from "@/lib/clients/api";
import { fetchTeams } from "@/lib/teams/api";
import {
  fetchEligibleProjectMembers,
  fetchProjects,
  toggleProjectFavorite,
  PROJECT_STATUS_LABEL,
  type ProjectRow,
  type ProjectStatus,
  type ProjectType,
  type ProjectVisibility,
} from "@/lib/projects/api";
import {
  BLANK_TEMPLATE_NAME,
  PM_TEMPLATE_NAME,
  createProjectFromTemplate,
  fetchProjectTemplates,
  type ProjectTemplateRow,
} from "@/lib/projects/templates";
import { pushProjectToAsana } from "@/lib/integrations/asana.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/projects/")({
  head: () => ({
    meta: [
      { title: "Projects — plan, staff and track every project" },
      {
        name: "description",
        content:
          "Every project in your organization with status, team, client, owner, members, dates and progress — in a list or on a board.",
      },
      { property: "og:title", content: "Projects — plan, staff and track every project" },
      {
        property: "og:description",
        content: "Project list and board with status, owner, team, client and progress.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): { health?: ProjectHealth; category?: ProjectType } => ({
    ...(isProjectHealth(search["health"]) ? { health: search["health"] } : {}),
    ...(search["category"] === "client" || search["category"] === "internal" || search["category"] === "radar"
      ? { category: search["category"] }
      : {}),
  }),
  component: GuardedProjectsPage,
});

function GuardedProjectsPage() {
  return (
    <RequirePermission
      capability="projects.view"
      message="Projects are available to organization members."
    >
      <ProjectsPage />
    </RequirePermission>
  );
}

const BOARD_COLUMNS: ProjectStatus[] = ["planned", "active", "on_hold", "completed"];

const statusTone = (s: ProjectStatus) =>
  s === "active"
    ? "success"
    : s === "on_hold"
      ? "warning"
      : s === "completed"
        ? "primary"
        : "neutral";

const projectsRouteApi = getRouteApi("/projects/");

function ProjectsPage() {
  const perms = usePermissions();
  const identity = useIdentity();
  const queryClient = useQueryClient();
  const { activeOrganization, activeWorkspace, workspaces } = useOrganization();
  const orgId = activeOrganization?.id ?? null;
  const membershipId = identity.membershipId;

  const [view, setView] = useState<"list" | "board">("list");
  const [search, setSearch] = useState("");
  // Projects belong to one workspace, so the list opens on the workspace the
  // person is currently in. "All workspaces" stays available as a filter.
  const [workspaceId, setWorkspaceId] = useState<string>(activeWorkspace?.id ?? "all");
  useEffect(() => {
    if (activeWorkspace?.id) setWorkspaceId(activeWorkspace.id);
  }, [activeWorkspace?.id]);
  const [status, setStatus] = useState<ProjectStatus | "all" | "open">("open");
  const [teamId, setTeamId] = useState<string>("all");
  const [clientId, setClientId] = useState<string>("all");
  const [visibility, setVisibility] = useState<ProjectVisibility | "all">("all");
  const [source, setSource] = useState<"all" | "internal" | "integration">("all");
  const [groupBy, setGroupBy] = useState<"none" | "status" | "team" | "client" | "owner">("none");
  const [sort, setSort] = useUiPreference<ProjectGroupSort>(
    orgId,
    identity.userId,
    "projects.sort",
    "name",
    isProjectGroupSort,
  );
  // Filters never carry over between visits: the list opens unfiltered, and a
  // health filter applies only when it arrives in the address from a dashboard link.
  const [healthFilter, setHealthFilter] = useState<ProjectHealth | "all">("all");
  const [collapsed, setCollapsed] = useUiPreference<string[]>(
    orgId,
    identity.userId,
    "projects.list.collapsed",
    [],
    isStringArray,
  );
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [onlyMine, setOnlyMine] = useState(false);
  const [creating, setCreating] = useState(false);
  const filters: ProjectFilterState = {
    workspaceId,
    status,
    teamId,
    clientId,
    visibility,
    source,
    health: healthFilter,
    favorites: onlyFavorites,
    mine: onlyMine,
  };
  const activeFilterCount = countActiveProjectFilters(filters, activeWorkspace?.id ?? null);
  const resetFilters = () => {
    const d = defaultProjectFilters(activeWorkspace?.id ?? null);
    setSearch("");
    setWorkspaceId(d.workspaceId);
    setStatus(d.status);
    setTeamId(d.teamId);
    setClientId(d.clientId);
    setVisibility(d.visibility);
    setSource(d.source);
    setHealthFilter(d.health);
    setOnlyFavorites(d.favorites);
    setOnlyMine(d.mine);
  };

  const query = useQuery({
    // Tenant-scoped key: switching organization never shows the previous one's projects.
    queryKey: [
      "projects",
      orgId,
      membershipId,
      workspaceId,
      status,
      teamId,
      clientId,
      visibility,
      source,
      search,
      onlyFavorites,
      onlyMine,
    ],
    queryFn: () =>
      fetchProjects({
        organizationId: orgId!,
        membershipId,
        workspaceId,
        status,
        teamId,
        clientId,
        visibility,
        source,
        search,
        sort: "name",
        onlyFavorites,
        onlyMine,
      }),
    enabled: Boolean(orgId),
  });

  const teamsQuery = useQuery({
    queryKey: ["teams-lite", orgId],
    queryFn: () => fetchTeams({ organizationId: orgId!, status: "active" }),
    enabled: Boolean(orgId),
  });
  const clientsQuery = useQuery({
    queryKey: ["clients-lite", orgId],
    queryFn: () => fetchClients({ organizationId: orgId!, status: "active" }),
    enabled: Boolean(orgId),
  });

  const favorite = useMutation({
    mutationFn: ({ id, next }: { id: string; next: boolean }) => toggleProjectFavorite(id, next),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["projects", orgId] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const linkedHealth = projectsRouteApi.useSearch().health;
  useEffect(() => {
    // A dashboard link brings its own health filter; it never outlives the visit.
    if (linkedHealth) setHealthFilter(linkedHealth);
  }, [linkedHealth]);
  const healthQuery = useProjectHealth(workspaceId !== "all" ? workspaceId : activeWorkspace?.id);
  const health = healthQuery.data;
  const totalsWorkspace = workspaceId !== "all" ? workspaceId : activeWorkspace?.id;
  const isOwner = perms.role === "owner";
  const hoursQuery = useProjectHours(totalsWorkspace);
  const costsQuery = useProjectCosts(totalsWorkspace, isOwner);
  const secondsByProject = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of hoursQuery.data ?? []) if (c.projectId) m.set(c.projectId, (m.get(c.projectId) ?? 0) + c.totalSeconds);
    return m;
  }, [hoursQuery.data]);
  const monthCostByProject = useMemo(() => {
    const m = new Map<string, { amount: number; currency: string }>();
    const month = currentMonthKey();
    for (const c of costsQuery.data ?? [])
      if (c.projectId && c.month.slice(0, 10) === month) m.set(c.projectId, { amount: c.totalCost, currency: c.currency });
    return m;
  }, [costsQuery.data]);
  const rows = useMemo(() => {
    const sorted = sortProjects(query.data ?? [], sort);
    if (healthFilter === "all") return sorted;
    return sorted.filter((p) => health?.get(p.id)?.health === healthFilter);
  }, [query.data, sort, healthFilter, health]);
  const linkedCategory = projectsRouteApi.useSearch().category;
  const sections = useMemo(() => {
    const { client, internal, radar } = groupByType(rows);
    return [
      { key: "client", label: "Client", rows: client },
      { key: "internal", label: "Internal", rows: internal },
      { key: "radar", label: "Radar", rows: radar },
    ].filter((sec) => !linkedCategory || sec.key === linkedCategory);
  }, [rows, linkedCategory]);
  const toggleSection = (key: string) =>
    setCollapsed(collapsed.includes(key) ? collapsed.filter((k) => k !== key) : [...collapsed, key]);

  const groupRows = (rows: ProjectRow[]) => {
    if (groupBy === "none") return [{ key: "all", label: "", rows }];
    const map = new Map<string, { label: string; rows: ProjectRow[] }>();
    for (const p of rows) {
      const key =
        groupBy === "status"
          ? PROJECT_STATUS_LABEL[p.status]
          : groupBy === "team"
            ? (p.teamName ?? "No team")
            : groupBy === "client"
              ? (p.clientName ?? "No client")
              : (p.ownerName ?? "No owner");
      const entry = map.get(key) ?? { label: key, rows: [] };
      entry.rows.push(p);
      map.set(key, entry);
    }
    return [...map.entries()].map(([key, v]) => ({ key, label: v.label, rows: v.rows }));
  };

  return (
    <div>
      <PageHeader
        title="Projects"
        actions={
          <div className="flex items-center gap-1.5">
            <div className="flex overflow-hidden rounded-md border border-border bg-muted/60 p-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setView("list")}
                className={cn("h-7 w-7 rounded", view === "list" && "bg-surface shadow-sm")}
                aria-label="List view"
              >
                <LayoutList className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setView("board")}
                className={cn("h-7 w-7 rounded", view === "board" && "bg-surface shadow-sm")}
                aria-label="Board view"
              >
                <Columns3 className="h-3.5 w-3.5" />
              </Button>
            </div>
            {perms.canCreateProject ? (
              <Button size="sm" className="h-7" onClick={() => setCreating(true)}>
                <Plus className="mr-1 h-3.5 w-3.5" /> New project
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="p-4">
        <Panel bodyClassName="p-0">
          <div className="flex flex-wrap items-center gap-2 border-b border-border p-2">
            <div className="relative min-w-[180px] flex-1">
              <Search className="absolute top-2 left-2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search projects"
                className="h-8 pl-7 text-[13px]"
              />
            </div>
            <FiltersMenu activeCount={activeFilterCount} onReset={resetFilters}>
            <Select value={workspaceId} onValueChange={setWorkspaceId}>
              <SelectTrigger className="h-8 w-[150px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All workspaces</SelectItem>
                {workspaces.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
              <SelectTrigger className="h-8 w-[140px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="open">Open</SelectItem>
                <SelectItem value="planned">Planned</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="on_hold">On hold</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="archived">Archived</SelectItem>
                <SelectItem value="all">All statuses</SelectItem>
              </SelectContent>
            </Select>
            <Select value={teamId} onValueChange={setTeamId}>
              <SelectTrigger className="h-8 w-[140px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All teams</SelectItem>
                <SelectItem value="none">No team</SelectItem>
                {(teamsQuery.data ?? []).map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={clientId} onValueChange={setClientId}>
              <SelectTrigger className="h-8 w-[150px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All clients</SelectItem>
                <SelectItem value="none">No client</SelectItem>
                {(clientsQuery.data ?? []).map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={visibility} onValueChange={(v) => setVisibility(v as typeof visibility)}>
              <SelectTrigger className="h-8 w-[140px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any visibility</SelectItem>
                <SelectItem value="workspace">Workspace</SelectItem>
                <SelectItem value="private">Private</SelectItem>
              </SelectContent>
            </Select>
            <Select value={source} onValueChange={(v) => setSource(v as typeof source)}>
              <SelectTrigger className="h-8 w-[130px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any source</SelectItem>
                <SelectItem value="internal">Internal</SelectItem>
                <SelectItem value="integration">Integration</SelectItem>
              </SelectContent>
            </Select>
            <Select value={groupBy} onValueChange={(v) => setGroupBy(v as typeof groupBy)}>
              <SelectTrigger className="h-8 w-[150px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No grouping</SelectItem>
                <SelectItem value="status">Group: Status</SelectItem>
                <SelectItem value="team">Group: Team</SelectItem>
                <SelectItem value="client">Group: Client</SelectItem>
                <SelectItem value="owner">Group: Owner</SelectItem>
              </SelectContent>
            </Select>
            <Select value={sort} onValueChange={(v) => isProjectGroupSort(v) && setSort(v)}>
              <SelectTrigger className="h-8 w-[140px] text-[12px]" aria-label="Sort projects">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PROJECT_GROUP_SORTS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    Sort: {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={healthFilter}
              onValueChange={(v) => (v === "all" || isProjectHealth(v)) && setHealthFilter(v)}
            >
              <SelectTrigger className="h-8 w-[170px] text-[12px]" aria-label="Filter by health">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Health: All</SelectItem>
                {HEALTH_ORDER.map((h) => (
                  <SelectItem key={h} value={h}>
                    Health: {HEALTH_LABEL[h]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="sm"
              variant={onlyFavorites ? "default" : "outline"}
              className="h-8"
              onClick={() => setOnlyFavorites((v) => !v)}
            >
              <Star className="mr-1 h-3.5 w-3.5" /> Favorites
            </Button>
            <Button
              size="sm"
              variant={onlyMine ? "default" : "outline"}
              className="h-8"
              onClick={() => setOnlyMine((v) => !v)}
            >
              My projects
            </Button>
            </FiltersMenu>
          </div>

          {query.isLoading ? (
            <div className="flex items-center justify-center py-10 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              title="No projects match these filters"
              description={
                activeFilterCount > 0 || search.trim()
                  ? "Clear the filters to see your existing projects."
                  : perms.canCreateProject
                    ? "Create a project to start planning work and tracking time against it."
                    : "Ask a manager to add you to a project."
              }
              action={
                activeFilterCount > 0 || search.trim() ? (
                  <Button size="sm" variant="outline" onClick={resetFilters}>
                    Clear filters
                  </Button>
                ) : null
              }
            />
          ) : view === "board" ? (
            <ProjectBoard rows={rows} />
          ) : (
            <div>
              {sections.map((section) => {
                const open = !collapsed.includes(section.key);
                return (
                  <div key={section.key} className="border-b border-border last:border-0">
                    <button
                      type="button"
                      onClick={() => toggleSection(section.key)}
                      aria-expanded={open}
                      className="flex w-full items-center gap-1.5 bg-muted/60 px-3 py-2 text-left text-[12px] font-semibold"
                    >
                      {open ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      {section.label}
                      <span className="font-normal text-muted-foreground">{section.rows.length}</span>
                    </button>
                    {open && section.rows.length === 0 ? (
                      <div className="px-3 py-3 text-[12px] text-muted-foreground">
                        No {section.label.toLowerCase()} projects match these filters.
                      </div>
                    ) : null}
                    {open && section.rows.length > 0 ? (
                      <div className="overflow-x-auto">
                      <table className="w-full min-w-[1250px] whitespace-nowrap text-[13px]">
                        <thead>
                          <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                            <th className="data-cell w-8" />
                            <th className="data-cell text-left font-medium">Project</th>
                            <th className="data-cell text-left font-medium">Category</th>
                            <th className="data-cell text-left font-medium">Status</th>
                            <th className="data-cell text-left font-medium">Team</th>
                            <th className="data-cell text-left font-medium">Client</th>
                            <th className="data-cell text-left font-medium">Owner</th>
                            <th className="data-cell text-right font-medium">Members</th>
                            <th className="data-cell text-left font-medium">Start</th>
                            <th className="data-cell text-left font-medium">Due</th>
                            <th className="data-cell text-left font-medium">Progress</th>
                            <th className="data-cell text-right font-medium">Time</th>
                            {isOwner ? <th className="data-cell text-right font-medium">Cost (this month)</th> : null}
                          </tr>
                        </thead>
                        {groupRows(section.rows).map((g) => (
                          <tbody key={g.key}>
                            {groupBy !== "none" ? (
                              <tr className="border-b border-border bg-muted/30">
                                <td
                                  colSpan={14}
                                  className="px-3 py-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase"
                                >
                                  {g.label} · {g.rows.length}
                                </td>
                              </tr>
                            ) : null}
                            {g.rows.map((p) => (
                              <ProjectRowView
                                key={p.id}
                                project={p}
                                seconds={secondsByProject.get(p.id) ?? 0}
                                monthCost={isOwner ? (monthCostByProject.get(p.id) ?? null) : undefined}
                                canEditCategory={perms.has("projects.manage")}
                                onToggleFavorite={() =>
                                  favorite.mutate({ id: p.id, next: !p.favorite })
                                }
                              />
                            ))}
                          </tbody>
                        ))}
                      </table>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      <NewProjectDialog
        open={creating}
        onClose={() => setCreating(false)}
        organizationId={orgId}
        defaultWorkspaceId={activeWorkspace?.id ?? null}
        defaultOwnerMembershipId={membershipId}
        onCreated={() => void queryClient.invalidateQueries({ queryKey: ["projects", orgId] })}
      />
    </div>
  );
}

function progressOf(p: ProjectRow) {
  if (!p.taskCount) return 0;
  return Math.round((p.completedTaskCount / p.taskCount) * 100);
}

function isOverdue(p: ProjectRow) {
  if (!p.dueDate) return false;
  if (p.status === "completed" || p.status === "archived") return false;
  return p.dueDate < toISODate(new Date());
}

function ProjectRowView({
  project: p,
  seconds,
  monthCost,
  canEditCategory,
  onToggleFavorite,
}: {
  project: ProjectRow;
  seconds: number;
  monthCost: { amount: number; currency: string } | null | undefined;
  canEditCategory: boolean;
  onToggleFavorite: () => void;
}) {
  return (
    <tr className="border-b border-border last:border-0">
      <td className="data-cell">
        <button type="button" onClick={onToggleFavorite} aria-label="Toggle favorite">
          <Star
            className={cn(
              "h-3.5 w-3.5",
              p.favorite ? "fill-warning text-warning" : "text-muted-foreground",
            )}
          />
        </button>
      </td>
      <td className="data-cell">
        <div className="flex items-center gap-2">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ background: p.color ?? "hsl(var(--muted-foreground))" }}
          />
          <Link
            to="/projects/$id"
            params={{ id: p.id }}
            className="font-medium hover:underline"
          >
            {p.name}
          </Link>
          {p.githubUrl ? (
            <a
              href={p.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`GitHub repository ${p.githubOwner}/${p.githubRepo}`}
              title={`${p.githubOwner}/${p.githubRepo}`}
              className="shrink-0 text-muted-foreground hover:text-foreground"
            >
              <Github className="h-3.5 w-3.5" />
            </a>
          ) : null}
        </div>
      </td>
      <td className="data-cell">
        <ProjectCategoryPicker project={p} disabled={!canEditCategory} />
      </td>
      <td className="data-cell">
        <StatusBadge tone={statusTone(p.status)}>{PROJECT_STATUS_LABEL[p.status]}</StatusBadge>
      </td>
      <td className="data-cell text-muted-foreground">{p.teamName ?? "—"}</td>
      <td className="data-cell text-muted-foreground">{p.clientName ?? "—"}</td>
      <td className="data-cell text-muted-foreground">{p.ownerName ?? "—"}</td>
      <td className="data-cell text-right text-muted-foreground">{p.memberCount}</td>
      <td className="data-cell text-muted-foreground">{p.startDate ?? "—"}</td>
      <td className={cn("data-cell", isOverdue(p) ? "text-destructive" : "text-muted-foreground")}>
        {p.dueDate ?? "—"}
      </td>
      <td className="data-cell">
        <div className="flex items-center gap-2">
          <div className="h-1.5 w-20 overflow-hidden rounded bg-muted">
            <div className="h-full bg-primary" style={{ width: `${progressOf(p)}%` }} />
          </div>
          <span className="text-[11px] text-muted-foreground">
            {p.completedTaskCount}/{p.taskCount}
          </span>
        </div>
      </td>
      <td className="data-cell text-right tabular-nums text-muted-foreground">{formatHours(seconds)}</td>
      {monthCost !== undefined ? (
        <td className="data-cell text-right tabular-nums text-muted-foreground">
          {monthCost ? formatMoney(monthCost.amount, monthCost.currency) : "—"}
        </td>
      ) : null}
    </tr>
  );
}

function ProjectBoard({ rows }: { rows: ProjectRow[] }) {
  return (
    <div className="flex gap-3 overflow-x-auto p-3">
      {BOARD_COLUMNS.map((col) => {
        const items = rows.filter((r) => r.status === col);
        return (
          <div key={col} className="min-w-[240px] flex-1">
            <div className="mb-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              {PROJECT_STATUS_LABEL[col]} · {items.length}
            </div>
            <div className="space-y-2">
              {items.map((p) => (
                <Link
                  key={p.id}
                  to="/projects/$id"
                  params={{ id: p.id }}
                  className="block rounded border border-border bg-surface p-2.5 hover:border-primary/40"
                >
                  <div className="text-[13px] font-medium">{p.name}</div>
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    {p.clientName ?? "No client"} · {p.teamName ?? "No team"}
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>
                      {p.completedTaskCount}/{p.taskCount} tasks
                    </span>
                    <span className={cn(isOverdue(p) && "text-destructive")}>
                      {p.dueDate ?? ""}
                    </span>
                  </div>
                </Link>
              ))}
              {items.length === 0 ? (
                <div className="rounded border border-dashed border-border p-3 text-center text-[11px] text-muted-foreground">
                  Nothing here
                </div>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function NewProjectDialog({
  open,
  onClose,
  organizationId,
  defaultWorkspaceId,
  defaultOwnerMembershipId,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  organizationId: string | null;
  defaultWorkspaceId: string | null;
  defaultOwnerMembershipId: string | null;
  onCreated: () => void;
}) {
  const { workspaces } = useOrganization();
  const [step, setStep] = useState<"choose" | "browse" | "details">("choose");
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [templateSearch, setTemplateSearch] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [workspaceId, setWorkspaceId] = useState(defaultWorkspaceId ?? "");
  const [teamId, setTeamId] = useState<string>("none");
  const [clientId, setClientId] = useState<string>("none");
  const [projectType, setProjectType] = useState<ProjectType>("internal");
  const typeError = projectTypeClientError(projectType, clientId === "none" ? null : clientId);
  const [ownerId, setOwnerId] = useState<string>(defaultOwnerMembershipId ?? "");
  const [visibility, setVisibility] = useState<ProjectVisibility>("workspace");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [members, setMembers] = useState<string[]>([]);

  const effectiveWorkspace = workspaceId || defaultWorkspaceId || "";

  const teamsQuery = useQuery({
    queryKey: ["teams-lite", organizationId, effectiveWorkspace],
    queryFn: () =>
      fetchTeams({
        organizationId: organizationId!,
        workspaceId: effectiveWorkspace,
        status: "active",
      }),
    enabled: open && Boolean(organizationId && effectiveWorkspace),
  });
  const clientsQuery = useQuery({
    queryKey: ["clients-lite", organizationId, effectiveWorkspace],
    queryFn: () =>
      fetchClients({
        organizationId: organizationId!,
        workspaceId: effectiveWorkspace,
        status: "active",
      }),
    enabled: open && Boolean(organizationId && effectiveWorkspace),
  });
  const peopleQuery = useQuery({
    queryKey: ["eligible-project-members", organizationId, effectiveWorkspace],
    queryFn: () => fetchEligibleProjectMembers(organizationId!, effectiveWorkspace),
    enabled: open && Boolean(organizationId && effectiveWorkspace),
  });

  const templatesQuery = useQuery({
    queryKey: ["project-templates", organizationId],
    queryFn: () => fetchProjectTemplates(organizationId!),
    enabled: open && Boolean(organizationId),
  });
  const templates = templatesQuery.data ?? [];
  const byName = (n: string) => templates.find((t) => t.isSystem && t.name === n) ?? null;
  const chosenTemplate = templates.find((t) => t.id === templateId) ?? null;

  const create = useMutation({
    mutationFn: async () => {
      const projectId = await createProjectFromTemplate({
        workspaceId: effectiveWorkspace,
        name,
        templateId,
        description,
        teamId: teamId === "none" ? null : teamId,
        clientId: clientId === "none" ? null : clientId,
        ownerMembershipId: ownerId || null,
        memberIds: members,
        visibility,
        startDate: startDate || null,
        dueDate: dueDate || null,
      });
      // Optional mirror into Asana. Silent when nobody switched it on, and it
      // can never undo the project that was just created.
      try {
        const push = await pushProjectToAsana({ data: { projectId } });
        if (push.pushed && push.externalId) return { projectId, mirrored: true };
      } catch {
        /* logged server-side as a retryable push job */
      }
      return { projectId, mirrored: false };
    },
    onSuccess: (result) => {
      toast.success(result.mirrored ? "Project created and added to Asana" : "Project created");
      onCreated();
      onClose();
      setName("");
      setDescription("");
      setMembers([]);
      setStep("choose");
      setTemplateId(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function pickTemplate(template: ProjectTemplateRow | null) {
    setTemplateId(template?.id ?? null);
    setStep("details");
  }

  const invalidDates = Boolean(startDate && dueDate && dueDate < startDate);

  return (
    <Dialog open={open} onOpenChange={(v) => (!v ? onClose() : null)}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>
            {step === "details" ? "New project" : "Start a new project"}
          </DialogTitle>
        </DialogHeader>

        {step !== "details" ? (
          <div className="grid max-h-[65vh] gap-3 overflow-y-auto pr-1">
            {step === "choose" ? (
              <div className="grid gap-2">
                <TemplateCard
                  title="Blank project"
                  description="An empty project with a single section to fill in yourself."
                  onSelect={() => pickTemplate(byName(BLANK_TEMPLATE_NAME))}
                />
                <TemplateCard
                  title="Project management"
                  description="Backlog, To Do, In Progress, Review and Done, plus a few starter tasks."
                  onSelect={() => pickTemplate(byName(PM_TEMPLATE_NAME))}
                />
                <TemplateCard
                  title="Browse templates"
                  description="Pick from the built-in templates and the ones your organization saved."
                  onSelect={() => setStep("browse")}
                />
              </div>
            ) : (
              <div className="grid gap-2">
                <Input
                  value={templateSearch}
                  onChange={(e) => setTemplateSearch(e.target.value)}
                  placeholder="Search templates"
                  className="h-8"
                />
                {templatesQuery.isLoading ? (
                  <p className="py-6 text-center text-[12px] text-muted-foreground">Loading…</p>
                ) : null}
                {templates
                  .filter((t) =>
                    t.name.toLowerCase().includes(templateSearch.trim().toLowerCase()),
                  )
                  .map((t) => (
                    <TemplateCard
                      key={t.id}
                      title={t.name}
                      badge={t.isSystem ? "Built-in" : "Your organization"}
                      description={
                        t.description ??
                        `${t.structure.sections.length} sections${
                          t.structure.sections.some((s) => (s.tasks ?? []).length)
                            ? " with sample tasks"
                            : ""
                        }`
                      }
                      detail={t.structure.sections.map((s) => s.name).join(" · ")}
                      onSelect={() => pickTemplate(t)}
                    />
                  ))}
                {!templatesQuery.isLoading && templates.length === 0 ? (
                  <p className="py-6 text-center text-[12px] text-muted-foreground">
                    No templates available.
                  </p>
                ) : null}
              </div>
            )}
          </div>
        ) : (
        <div className="grid max-h-[65vh] gap-3 overflow-y-auto pr-1">
          {chosenTemplate ? (
            <p className="rounded border border-border bg-muted/40 px-2.5 py-1.5 text-[11px] text-muted-foreground">
              Starting from <span className="font-medium text-foreground">{chosenTemplate.name}</span>
              {chosenTemplate.structure.sections.length
                ? ` — ${chosenTemplate.structure.sections.map((s) => s.name).join(", ")}`
                : ""}
            </p>
          ) : null}
          <div className="grid gap-1.5">
            <Label className="text-[12px]">Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} className="h-8" />
          </div>
          <div className="grid gap-1.5">
            <Label className="text-[12px]">Description</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Workspace</Label>
              <Select value={effectiveWorkspace} onValueChange={setWorkspaceId}>
                <SelectTrigger className="h-8 text-[12px]">
                  <SelectValue placeholder="Pick a workspace" />
                </SelectTrigger>
                <SelectContent>
                  {workspaces.map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Visibility</Label>
              <Select
                value={visibility}
                onValueChange={(v) => setVisibility(v as ProjectVisibility)}
              >
                <SelectTrigger className="h-8 text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="workspace">Workspace — everyone with access</SelectItem>
                  <SelectItem value="private">Private — members only</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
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
              <Label className="text-[12px]">Category</Label>
              <Select
                value={projectType}
                onValueChange={(v) => {
                  const next = v as ProjectType;
                  setProjectType(next);
                  if (next === "internal") setClientId("none");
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
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Client</Label>
              <Select
                value={clientId}
                onValueChange={setClientId}
                disabled={projectType === "internal"}
              >
                <SelectTrigger className="h-8 text-[12px]">
                  <SelectValue placeholder="Choose a client" />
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
              <Label className="text-[12px]">Start date</Label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-8"
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Due date</Label>
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-8"
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label className="text-[12px]">Project owner</Label>
            <Select value={ownerId} onValueChange={setOwnerId}>
              <SelectTrigger className="h-8 text-[12px]">
                <SelectValue placeholder="Pick an owner" />
              </SelectTrigger>
              <SelectContent>
                {(peopleQuery.data ?? []).map((m) => (
                  <SelectItem key={m.membershipId} value={m.membershipId}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label className="text-[12px]">Members</Label>
            <div className="max-h-40 space-y-1 overflow-y-auto rounded border border-border p-2">
              {(peopleQuery.data ?? []).map((m) => (
                <label key={m.membershipId} className="flex items-center gap-2 text-[12px]">
                  <input
                    type="checkbox"
                    checked={members.includes(m.membershipId)}
                    onChange={(e) =>
                      setMembers((prev) =>
                        e.target.checked
                          ? [...prev, m.membershipId]
                          : prev.filter((id) => id !== m.membershipId),
                      )
                    }
                  />
                  {m.name}
                </label>
              ))}
              {peopleQuery.data?.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">
                  Nobody has access to this workspace yet.
                </p>
              ) : null}
            </div>
          </div>
          {invalidDates ? (
            <p className="text-[11px] text-destructive">
              The due date cannot be before the start date.
            </p>
          ) : null}
          {typeError && projectType === "client" ? (
            <p className="text-[11px] text-muted-foreground">{typeError}</p>
          ) : null}
        </div>
        )}
        <DialogFooter>
          {step === "details" ? (
            <>
              <Button variant="outline" size="sm" onClick={() => setStep("choose")}>
                Back
              </Button>
              <Button
                size="sm"
                disabled={
                  !name.trim() || !effectiveWorkspace || invalidDates || !!typeError || create.isPending
                }
                onClick={() => create.mutate()}
              >
                {create.isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
                Create project
              </Button>
            </>
          ) : (
            <>
              {step === "browse" ? (
                <Button variant="outline" size="sm" onClick={() => setStep("choose")}>
                  Back
                </Button>
              ) : null}
              <Button variant="outline" size="sm" onClick={onClose}>
                Cancel
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TemplateCard({
  title,
  description,
  badge,
  detail,
  onSelect,
}: {
  title: string;
  description: string;
  badge?: string;
  detail?: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="rounded-md border border-border p-3 text-left transition-colors hover:border-primary hover:bg-accent/40"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium">{title}</span>
        {badge ? (
          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
            {badge}
          </span>
        ) : null}
      </div>
      <p className="mt-0.5 text-[12px] text-muted-foreground">{description}</p>
      {detail ? <p className="mt-1 text-[11px] text-muted-foreground">{detail}</p> : null}
    </button>
  );
}
