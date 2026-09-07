import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { OrganizationRole, ProjectRole } from "@/lib/permissions";

type Tables = Database["public"]["Tables"];
export type ProjectStatus = Database["public"]["Enums"]["project_status"];
export type ProjectVisibility = Database["public"]["Enums"]["project_visibility"];
export type BillingMethod = Database["public"]["Enums"]["billing_method"];
export type BudgetType = Database["public"]["Enums"]["budget_type"];
export type BudgetReset = Database["public"]["Enums"]["budget_reset"];
export type SourceType = Database["public"]["Enums"]["source_type"];
export type TaskStatus = Database["public"]["Enums"]["task_status"];
export type TaskPriority = Database["public"]["Enums"]["task_priority"];

export interface ProjectRow {
  id: string;
  organizationId: string;
  workspaceId: string;
  workspaceName: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  visibility: ProjectVisibility;
  color: string | null;
  icon: string | null;
  startDate: string | null;
  dueDate: string | null;
  estimatedMinutes: number | null;
  sourceType: SourceType;
  externalUrl: string | null;
  clientId: string | null;
  clientName: string | null;
  teamId: string | null;
  teamName: string | null;
  ownerMembershipId: string | null;
  ownerName: string | null;
  createdAt: string;
  updatedAt: string;
  memberCount: number;
  taskCount: number;
  completedTaskCount: number;
  favorite: boolean;
  billingMethod: BillingMethod;
  projectRate: number | null;
  fixedFee: number | null;
  budgetType: BudgetType;
  budgetLimit: number | null;
  budgetReset: BudgetReset;
  budgetIncludesExpenses: boolean;
  budgetVisibleToMembers: boolean;
  budgetPreventTracking: boolean;
  budgetThresholds: number[];
  /** The signed-in person's role inside this project, when they are a member. */
  myProjectRole: ProjectRole | null;
}

export type ProjectSort = "name" | "created" | "updated" | "start" | "due" | "status";

export interface ProjectFilters {
  organizationId: string;
  membershipId: string | null;
  workspaceId?: string | "all";
  status?: ProjectStatus | "all" | "open";
  teamId?: string | "all" | "none";
  clientId?: string | "all" | "none";
  ownerMembershipId?: string | "all";
  visibility?: ProjectVisibility | "all";
  source?: "all" | "internal" | "integration";
  onlyFavorites?: boolean;
  onlyMine?: boolean;
  search?: string;
  sort?: ProjectSort;
}

const PROJECT_COLUMNS = `
  id, organization_id, workspace_id, client_id, team_id, name, description, status, visibility,
  start_date, due_date, project_owner_membership_id, color, icon, estimated_minutes,
  source_type, external_url, created_at, updated_at,
  billing_method, project_rate, fixed_fee, budget_type, budget_limit, budget_reset,
  budget_includes_expenses, budget_visible_to_members, budget_prevent_tracking, budget_thresholds,
  workspaces!inner(name), clients(name), teams(name)
`;

type RawProject = Tables["projects"]["Row"] & {
  workspaces: { name: string } | null;
  clients: { name: string } | null;
  teams: { name: string } | null;
};

interface Enrichment {
  memberCount: Map<string, number>;
  taskCount: Map<string, number>;
  completedTaskCount: Map<string, number>;
  favorites: Set<string>;
  ownerNames: Map<string, string>;
  myRoles: Map<string, ProjectRole>;
}

function mapProject(row: RawProject, extra: Enrichment): ProjectRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    workspaceId: row.workspace_id,
    workspaceName: row.workspaces?.name ?? "",
    name: row.name,
    description: row.description,
    status: row.status,
    visibility: row.visibility,
    color: row.color,
    icon: row.icon,
    startDate: row.start_date,
    dueDate: row.due_date,
    estimatedMinutes: row.estimated_minutes,
    sourceType: row.source_type,
    externalUrl: row.external_url,
    clientId: row.client_id,
    clientName: row.clients?.name ?? null,
    teamId: row.team_id,
    teamName: row.teams?.name ?? null,
    ownerMembershipId: row.project_owner_membership_id,
    ownerName: row.project_owner_membership_id
      ? (extra.ownerNames.get(row.project_owner_membership_id) ?? null)
      : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    memberCount: extra.memberCount.get(row.id) ?? 0,
    taskCount: extra.taskCount.get(row.id) ?? 0,
    completedTaskCount: extra.completedTaskCount.get(row.id) ?? 0,
    favorite: extra.favorites.has(row.id),
    billingMethod: row.billing_method,
    projectRate: row.project_rate,
    fixedFee: row.fixed_fee,
    budgetType: row.budget_type,
    budgetLimit: row.budget_limit,
    budgetReset: row.budget_reset,
    budgetIncludesExpenses: row.budget_includes_expenses,
    budgetVisibleToMembers: row.budget_visible_to_members,
    budgetPreventTracking: row.budget_prevent_tracking,
    budgetThresholds: row.budget_thresholds ?? [],
    myProjectRole: extra.myRoles.get(row.id) ?? null,
  };
}

async function enrich(
  projectIds: string[],
  ownerIds: string[],
  membershipId: string | null,
): Promise<Enrichment> {
  const empty: Enrichment = {
    memberCount: new Map(),
    taskCount: new Map(),
    completedTaskCount: new Map(),
    favorites: new Set(),
    ownerNames: new Map(),
    myRoles: new Map(),
  };
  if (!projectIds.length) return empty;

  const [membersRes, tasksRes, favoritesRes, ownersRes] = await Promise.all([
    supabase
      .from("project_members")
      .select("project_id, organization_membership_id, project_role")
      .in("project_id", projectIds),
    supabase.from("tasks").select("project_id, status").in("project_id", projectIds).is(
      "deleted_at",
      null,
    ),
    membershipId
      ? supabase
          .from("project_favorites")
          .select("project_id")
          .eq("organization_membership_id", membershipId)
          .in("project_id", projectIds)
      : Promise.resolve({ data: [] as { project_id: string }[] }),
    ownerIds.length
      ? supabase
          .from("organization_memberships")
          .select("id, profiles!inner(full_name, display_name)")
          .in("id", ownerIds)
      : Promise.resolve({ data: [] as never[] }),
  ]);

  for (const row of membersRes.data ?? []) {
    empty.memberCount.set(row.project_id, (empty.memberCount.get(row.project_id) ?? 0) + 1);
    if (membershipId && row.organization_membership_id === membershipId) {
      empty.myRoles.set(row.project_id, row.project_role as ProjectRole);
    }
  }
  for (const row of tasksRes.data ?? []) {
    empty.taskCount.set(row.project_id, (empty.taskCount.get(row.project_id) ?? 0) + 1);
    if (row.status === "completed") {
      empty.completedTaskCount.set(
        row.project_id,
        (empty.completedTaskCount.get(row.project_id) ?? 0) + 1,
      );
    }
  }
  for (const row of favoritesRes.data ?? []) empty.favorites.add(row.project_id);
  for (const row of (ownersRes.data ?? []) as unknown as {
    id: string;
    profiles: { full_name: string; display_name: string | null };
  }[]) {
    empty.ownerNames.set(row.id, row.profiles?.display_name || row.profiles?.full_name || "Member");
  }
  return empty;
}

/** Project list for the active organization. RLS hides private projects. */
export async function fetchProjects(filters: ProjectFilters): Promise<ProjectRow[]> {
  let query = supabase
    .from("projects")
    .select(PROJECT_COLUMNS)
    .eq("organization_id", filters.organizationId)
    .is("deleted_at", null);

  if (filters.workspaceId && filters.workspaceId !== "all")
    query = query.eq("workspace_id", filters.workspaceId);

  if (filters.status === "open" || !filters.status) query = query.neq("status", "archived");
  else if (filters.status !== "all") query = query.eq("status", filters.status);

  if (filters.teamId === "none") query = query.is("team_id", null);
  else if (filters.teamId && filters.teamId !== "all") query = query.eq("team_id", filters.teamId);

  if (filters.clientId === "none") query = query.is("client_id", null);
  else if (filters.clientId && filters.clientId !== "all")
    query = query.eq("client_id", filters.clientId);

  if (filters.ownerMembershipId && filters.ownerMembershipId !== "all")
    query = query.eq("project_owner_membership_id", filters.ownerMembershipId);

  if (filters.visibility && filters.visibility !== "all")
    query = query.eq("visibility", filters.visibility);

  if (filters.source === "internal") query = query.eq("source_type", "internal");
  else if (filters.source === "integration") query = query.neq("source_type", "internal");

  const search = filters.search?.trim();
  if (search) {
    const safe = search.replace(/[%,()]/g, "");
    query = query.or(`name.ilike.%${safe}%,description.ilike.%${safe}%`);
  }

  const sort = filters.sort ?? "name";
  const orderColumn =
    sort === "created"
      ? "created_at"
      : sort === "updated"
        ? "updated_at"
        : sort === "start"
          ? "start_date"
          : sort === "due"
            ? "due_date"
            : sort === "status"
              ? "status"
              : "name";
  query = query.order(orderColumn, {
    ascending: sort === "name" || sort === "status" || sort === "start" || sort === "due",
    nullsFirst: false,
  });

  const { data, error } = await query.limit(500);
  if (error) throw new Error(error.message);

  const raw = (data ?? []) as unknown as RawProject[];
  const ownerIds = [
    ...new Set(raw.map((r) => r.project_owner_membership_id).filter(Boolean) as string[]),
  ];
  const extra = await enrich(
    raw.map((r) => r.id),
    ownerIds,
    filters.membershipId,
  );

  let rows = raw.map((r) => mapProject(r, extra));
  if (filters.onlyFavorites) rows = rows.filter((r) => r.favorite);
  if (filters.onlyMine && filters.membershipId) {
    rows = rows.filter(
      (r) => r.myProjectRole !== null || r.ownerMembershipId === filters.membershipId,
    );
  }
  return rows;
}

export async function fetchProject(
  projectId: string,
  membershipId: string | null,
): Promise<ProjectRow | null> {
  const { data, error } = await supabase
    .from("projects")
    .select(PROJECT_COLUMNS)
    .eq("id", projectId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error || !data) return null;
  const raw = data as unknown as RawProject;
  const extra = await enrich(
    [raw.id],
    raw.project_owner_membership_id ? [raw.project_owner_membership_id] : [],
    membershipId,
  );
  return mapProject(raw, extra);
}

/* ---------------- members ---------------- */

export interface ProjectMemberRow {
  membershipId: string;
  projectRole: ProjectRole;
  name: string;
  email: string | null;
  orgRole: OrganizationRole;
  status: Database["public"]["Enums"]["membership_status"];
  addedAt: string;
}

export async function fetchProjectMembers(projectId: string): Promise<ProjectMemberRow[]> {
  const { data, error } = await supabase
    .from("project_members")
    .select(
      "organization_membership_id, project_role, created_at, organization_memberships!inner(role, status, profiles!inner(full_name, display_name, email))",
    )
    .eq("project_id", projectId);
  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => {
    const m = row.organization_memberships as unknown as {
      role: OrganizationRole;
      status: Database["public"]["Enums"]["membership_status"];
      profiles: { full_name: string; display_name: string | null; email: string | null };
    };
    return {
      membershipId: row.organization_membership_id,
      projectRole: row.project_role as ProjectRole,
      name: m.profiles?.display_name || m.profiles?.full_name || "Member",
      email: m.profiles?.email ?? null,
      orgRole: m.role,
      status: m.status,
      addedAt: row.created_at,
    } satisfies ProjectMemberRow;
  });
}

export interface EligibleMember {
  membershipId: string;
  name: string;
  email: string | null;
  role: OrganizationRole;
}

/** Active people who can reach the workspace — the only valid project members. */
export async function fetchEligibleProjectMembers(
  organizationId: string,
  workspaceId: string,
): Promise<EligibleMember[]> {
  const { data, error } = await supabase
    .from("organization_memberships")
    .select("id, role, profiles!inner(full_name, display_name, email)")
    .eq("organization_id", organizationId)
    .eq("status", "active");
  if (error) throw new Error(error.message);

  const { data: access } = await supabase
    .from("workspace_memberships")
    .select("organization_membership_id")
    .eq("workspace_id", workspaceId)
    .eq("status", "active");
  const allowed = new Set((access ?? []).map((a) => a.organization_membership_id));

  return (data ?? [])
    .filter((m) => allowed.has(m.id) || m.role === "owner" || m.role === "admin")
    .map((m) => {
      const p = m.profiles as unknown as {
        full_name: string;
        display_name: string | null;
        email: string | null;
      };
      return {
        membershipId: m.id,
        name: p?.display_name || p?.full_name || "Member",
        email: p?.email ?? null,
        role: m.role as OrganizationRole,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/* ---------------- sections & tasks ---------------- */

export interface SectionRow {
  id: string;
  name: string;
  position: number;
}

export async function fetchProjectSections(projectId: string): Promise<SectionRow[]> {
  const { data, error } = await supabase
    .from("project_sections")
    .select("id, name, position")
    .eq("project_id", projectId)
    .is("deleted_at", null)
    .order("position");
  if (error) throw new Error(error.message);
  return data ?? [];
}

export interface TaskRow {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  estimatedMinutes: number | null;
  sectionId: string | null;
  position: number;
  assignees: { membershipId: string; name: string }[];
}

export async function fetchProjectTasks(projectId: string): Promise<TaskRow[]> {
  const { data, error } = await supabase
    .from("tasks")
    .select("id, title, status, priority, due_date, estimated_minutes, section_id, position")
    .eq("project_id", projectId)
    .is("deleted_at", null)
    .order("position");
  if (error) throw new Error(error.message);

  const tasks = data ?? [];
  if (!tasks.length) return [];

  const { data: assignees } = await supabase
    .from("task_assignees")
    .select(
      "task_id, organization_membership_id, organization_memberships!inner(profiles!inner(full_name, display_name))",
    )
    .in(
      "task_id",
      tasks.map((t) => t.id),
    );

  const byTask = new Map<string, { membershipId: string; name: string }[]>();
  for (const a of assignees ?? []) {
    const m = a.organization_memberships as unknown as {
      profiles: { full_name: string; display_name: string | null };
    };
    const list = byTask.get(a.task_id) ?? [];
    list.push({
      membershipId: a.organization_membership_id,
      name: m.profiles?.display_name || m.profiles?.full_name || "Member",
    });
    byTask.set(a.task_id, list);
  }

  return tasks.map((t) => ({
    id: t.id,
    title: t.title,
    status: t.status,
    priority: t.priority,
    dueDate: t.due_date,
    estimatedMinutes: t.estimated_minutes,
    sectionId: t.section_id,
    position: Number(t.position),
    assignees: byTask.get(t.id) ?? [],
  }));
}

export interface TaskInput {
  title: string;
  status?: TaskStatus;
  dueDate?: string | null;
  estimatedMinutes?: number | null;
  sectionId?: string | null;
  assigneeIds?: string[];
}

export async function createTask(
  project: Pick<ProjectRow, "id" | "organizationId" | "workspaceId">,
  input: TaskInput,
): Promise<string> {
  const { data, error } = await supabase
    .from("tasks")
    .insert({
      organization_id: project.organizationId,
      workspace_id: project.workspaceId,
      project_id: project.id,
      title: input.title.trim(),
      status: input.status ?? "todo",
      due_date: input.dueDate ?? null,
      estimated_minutes: input.estimatedMinutes ?? null,
      section_id: input.sectionId ?? null,
      position: Date.now(),
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  if (input.assigneeIds?.length) await setTaskAssignees(data.id, input.assigneeIds);
  return data.id;
}

export async function updateTask(taskId: string, input: Partial<TaskInput>): Promise<void> {
  const patch: Tables["tasks"]["Update"] = {};
  if (input.title !== undefined) patch.title = input.title.trim();
  if (input.status !== undefined) {
    patch.status = input.status;
    patch.completed_at = input.status === "completed" ? new Date().toISOString() : null;
  }
  if (input.dueDate !== undefined) patch.due_date = input.dueDate;
  if (input.estimatedMinutes !== undefined) patch.estimated_minutes = input.estimatedMinutes;
  if (input.sectionId !== undefined) patch.section_id = input.sectionId;

  if (Object.keys(patch).length) {
    const { error } = await supabase.from("tasks").update(patch).eq("id", taskId);
    if (error) throw new Error(error.message);
  }
  if (input.assigneeIds) await setTaskAssignees(taskId, input.assigneeIds);
}

export async function setTaskAssignees(taskId: string, membershipIds: string[]): Promise<void> {
  const { data: current } = await supabase
    .from("task_assignees")
    .select("organization_membership_id")
    .eq("task_id", taskId);
  const existing = new Set((current ?? []).map((r) => r.organization_membership_id));
  const next = new Set(membershipIds);

  const toAdd = membershipIds.filter((id) => !existing.has(id));
  const toRemove = [...existing].filter((id) => !next.has(id));

  if (toAdd.length) {
    const { error } = await supabase
      .from("task_assignees")
      .insert(toAdd.map((id) => ({ task_id: taskId, organization_membership_id: id })));
    if (error) throw new Error(error.message);
  }
  if (toRemove.length) {
    const { error } = await supabase
      .from("task_assignees")
      .delete()
      .eq("task_id", taskId)
      .in("organization_membership_id", toRemove);
    if (error) throw new Error(error.message);
  }
}

/** Tasks are soft deleted so time entries and history survive. */
export async function deleteTask(taskId: string): Promise<void> {
  const { error } = await supabase
    .from("tasks")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", taskId);
  if (error) throw new Error(error.message);
}

/* ---------------- activity ---------------- */

export interface ActivityRow {
  id: string;
  action: string | null;
  createdAt: string;
  actorName: string | null;
  newValues: unknown;
}

export async function fetchProjectActivity(projectId: string): Promise<ActivityRow[]> {
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id, action, created_at, new_values, actor_membership_id")
    .eq("entity_id", projectId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);

  const actorIds = [
    ...new Set((data ?? []).map((r) => r.actor_membership_id).filter(Boolean) as string[]),
  ];
  const names = new Map<string, string>();
  if (actorIds.length) {
    const { data: actors } = await supabase
      .from("organization_memberships")
      .select("id, profiles!inner(full_name, display_name)")
      .in("id", actorIds);
    for (const a of (actors ?? []) as unknown as {
      id: string;
      profiles: { full_name: string; display_name: string | null };
    }[]) {
      names.set(a.id, a.profiles?.display_name || a.profiles?.full_name || "Member");
    }
  }

  return (data ?? []).map((r) => ({
    id: r.id,
    action: r.action,
    createdAt: r.created_at,
    actorName: r.actor_membership_id ? (names.get(r.actor_membership_id) ?? null) : null,
    newValues: r.new_values,
  }));
}

/* ---------------- secure operations ---------------- */

/**
 * The generated RPC argument types mark defaulted parameters as optional and
 * non-nullable, but clearing a value (team, client, dates) requires sending an
 * explicit null, so the payload is passed through unchanged.
 */
const args = <T,>(v: Record<string, unknown>) => v as T;

function rpcError(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

export interface CreateProjectInput {
  workspaceId: string;
  name: string;
  description?: string | null;
  teamId?: string | null;
  clientId?: string | null;
  ownerMembershipId?: string | null;
  memberIds?: string[];
  visibility?: ProjectVisibility;
  startDate?: string | null;
  dueDate?: string | null;
  color?: string | null;
  estimatedMinutes?: number | null;
}

export async function createProject(input: CreateProjectInput): Promise<string> {
  const { data, error } = await supabase.rpc("create_project", args({
    p_workspace_id: input.workspaceId,
    p_name: input.name.trim(),
    p_description: input.description ?? null,
    p_team_id: input.teamId ?? null,
    p_client_id: input.clientId ?? null,
    p_owner_membership_id: input.ownerMembershipId ?? null,
    p_member_ids: input.memberIds ?? [],
    p_visibility: input.visibility ?? "workspace",
    p_status: "active",
    p_start_date: input.startDate ?? null,
    p_due_date: input.dueDate ?? null,
    p_color: input.color ?? null,
    p_icon: null,
    p_estimated_minutes: input.estimatedMinutes ?? null,
  }));
  rpcError(error);
  return (data as { project_id: string }).project_id;
}

export interface UpdateProjectInput {
  name: string;
  description?: string | null;
  status?: ProjectStatus;
  visibility?: ProjectVisibility;
  teamId?: string | null;
  clientId?: string | null;
  startDate?: string | null;
  dueDate?: string | null;
  estimatedMinutes?: number | null;
  color?: string | null;
  billingMethod?: BillingMethod;
  projectRate?: number | null;
  fixedFee?: number | null;
  budgetType?: BudgetType;
  budgetLimit?: number | null;
  budgetReset?: BudgetReset;
  budgetIncludesExpenses?: boolean;
  budgetVisibleToMembers?: boolean;
  budgetPreventTracking?: boolean;
  budgetThresholds?: number[];
}

export async function updateProject(
  projectId: string,
  input: UpdateProjectInput,
): Promise<void> {
  const { error } = await supabase.rpc("update_project", args({
    p_project_id: projectId,
    p_name: input.name.trim(),
    p_description: input.description ?? null,
    p_status: input.status ?? undefined,
    p_visibility: input.visibility ?? undefined,
    p_team_id: input.teamId ?? null,
    p_client_id: input.clientId ?? null,
    p_start_date: input.startDate ?? null,
    p_due_date: input.dueDate ?? null,
    p_estimated_minutes: input.estimatedMinutes ?? null,
    p_color: input.color ?? undefined,
    p_billing_method: input.billingMethod ?? undefined,
    p_project_rate: input.projectRate ?? null,
    p_fixed_fee: input.fixedFee ?? null,
    p_budget_type: input.budgetType ?? undefined,
    p_budget_limit: input.budgetLimit ?? null,
    p_budget_reset: input.budgetReset ?? undefined,
    p_budget_includes_expenses: input.budgetIncludesExpenses ?? undefined,
    p_budget_visible_to_members: input.budgetVisibleToMembers ?? undefined,
    p_budget_prevent_tracking: input.budgetPreventTracking ?? undefined,
    p_budget_thresholds: input.budgetThresholds ?? undefined,
  }));
  rpcError(error);
}

export async function setProjectArchived(projectId: string, archived: boolean): Promise<void> {
  const { error } = await supabase.rpc("set_project_archived", {
    p_project_id: projectId,
    p_archived: archived,
  });
  rpcError(error);
}

export async function addProjectMembers(
  projectId: string,
  membershipIds: string[],
  projectRole: ProjectRole = "member",
): Promise<void> {
  const { error } = await supabase.rpc("add_project_members", {
    p_project_id: projectId,
    p_membership_ids: membershipIds,
    p_project_role: projectRole,
  });
  rpcError(error);
}

export async function removeProjectMember(
  projectId: string,
  membershipId: string,
): Promise<void> {
  const { error } = await supabase.rpc("remove_project_member", {
    p_project_id: projectId,
    p_membership_id: membershipId,
  });
  rpcError(error);
}

export async function changeProjectMemberRole(
  projectId: string,
  membershipId: string,
  projectRole: ProjectRole,
): Promise<void> {
  const { error } = await supabase.rpc("change_project_member_role", {
    p_project_id: projectId,
    p_membership_id: membershipId,
    p_project_role: projectRole,
  });
  rpcError(error);
}

export async function changeProjectOwner(
  projectId: string,
  membershipId: string,
): Promise<void> {
  const { error } = await supabase.rpc("change_project_owner", {
    p_project_id: projectId,
    p_membership_id: membershipId,
  });
  rpcError(error);
}

export async function createProjectSection(projectId: string, name: string): Promise<void> {
  const { error } = await supabase.rpc("create_project_section", {
    p_project_id: projectId,
    p_name: name,
  });
  rpcError(error);
}

export async function renameProjectSection(sectionId: string, name: string): Promise<void> {
  const { error } = await supabase.rpc("update_project_section", {
    p_section_id: sectionId,
    p_name: name,
  });
  rpcError(error);
}

export async function toggleProjectFavorite(
  projectId: string,
  favorite: boolean,
): Promise<void> {
  const { error } = await supabase.rpc("toggle_project_favorite", {
    p_project_id: projectId,
    p_favorite: favorite,
  });
  rpcError(error);
}

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  planned: "Planned",
  active: "Active",
  on_hold: "On hold",
  completed: "Completed",
  archived: "Archived",
};

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  blocked: "Blocked",
  completed: "Completed",
  cancelled: "Cancelled",
};
