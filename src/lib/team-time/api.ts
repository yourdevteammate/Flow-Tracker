import { personName } from "@/lib/people/display-name";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { OrganizationRole } from "@/lib/permissions";
import type { ApprovalStatus, TimeSource } from "@/lib/time/api";

/**
 * Team Time reads. Everything here is workspace-scoped and read-only:
 * row-level security decides what comes back, the filters below only narrow it.
 * No rate, cost or budget column is ever selected.
 */

export interface TeamTimeEntry {
  id: string;
  membershipId: string;
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
  taskId: string | null;
  taskTitle: string | null;
  entryDate: string;
  startedAt: string | null;
  endedAt: string | null;
  durationSeconds: number;
  description: string | null;
  note: string | null;
  source: TimeSource;
  approvalStatus: ApprovalStatus;
  billable: boolean;
}

export interface TeamMemberInfo {
  membershipId: string;
  userId: string;
  name: string;
  role: OrganizationRole;
  jobTitle: string | null;
  teams: { id: string; name: string }[];
  capacityMinutes: number | null;
}

export interface RunningTimerInfo {
  id: string;
  membershipId: string;
  projectName: string | null;
  taskTitle: string | null;
  description: string | null;
  startedAt: string;
}

export interface TeamTimeFilters {
  workspaceId: string;
  fromDate: string;
  toDate: string;
  membershipId?: string | "all";
  teamId?: string | "all" | "unassigned";
  projectId?: string | "all";
  taskId?: string | "all";
  status?: ApprovalStatus | "all";
}

type Raw = Database["public"]["Tables"]["time_entries"]["Row"] & {
  projects: { name: string; color: string | null } | null;
  tasks: { title: string } | null;
};

const COLUMNS = `
  id, organization_membership_id, project_id, task_id, entry_date, started_at, ended_at,
  duration_seconds, description, note, source, approval_status, billable,
  projects(name, color), tasks(title)
`;

/** Time entries inside one workspace and date range, already filtered server-side. */
export async function fetchTeamTimeEntries(f: TeamTimeFilters): Promise<TeamTimeEntry[]> {
  let query = supabase
    .from("time_entries")
    .select(COLUMNS)
    .eq("workspace_id", f.workspaceId)
    .gte("entry_date", f.fromDate)
    .lte("entry_date", f.toDate)
    .is("deleted_at", null);

  if (f.membershipId && f.membershipId !== "all")
    query = query.eq("organization_membership_id", f.membershipId);
  if (f.projectId && f.projectId !== "all") query = query.eq("project_id", f.projectId);
  if (f.taskId && f.taskId !== "all") query = query.eq("task_id", f.taskId);
  if (f.status && f.status !== "all") query = query.eq("approval_status", f.status);

  const { data, error } = await query
    .order("entry_date", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(20000);
  if (error) throw new Error(error.message);

  return ((data ?? []) as unknown as Raw[]).map((r) => ({
    id: r.id,
    membershipId: r.organization_membership_id,
    projectId: r.project_id,
    projectName: r.projects?.name ?? null,
    projectColor: r.projects?.color ?? null,
    taskId: r.task_id,
    taskTitle: r.tasks?.title ?? null,
    entryDate: r.entry_date,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    durationSeconds: Number(r.duration_seconds ?? 0),
    description: r.description,
    note: r.note,
    source: r.source,
    approvalStatus: r.approval_status,
    billable: r.billable,
  }));
}

/** People with access to this workspace, with their teams and weekly capacity. */
export async function fetchWorkspaceMembers(
  workspaceId: string,
  organizationId: string,
): Promise<TeamMemberInfo[]> {
  const { data, error } = await supabase
    .from("workspace_memberships")
    .select(
      "organization_membership_id, organization_memberships!inner(id, user_id, role, status, job_title, organization_id, profiles!inner(full_name, display_name, email))",
    )
    .eq("workspace_id", workspaceId)
    .eq("status", "active");
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as unknown as {
    organization_membership_id: string;
    organization_memberships: {
      id: string;
      user_id: string;
      role: OrganizationRole;
      status: string;
      job_title: string | null;
      organization_id: string;
      profiles: { full_name: string; display_name: string | null; email?: string | null };
    };
  }[];

  const members = rows
    .map((r) => r.organization_memberships)
    .filter((m) => m && m.organization_id === organizationId && m.status === "active");

  const ids = members.map((m) => m.id);
  if (ids.length === 0) return [];

  const [teamsRes, capacityRes] = await Promise.all([
    supabase
      .from("team_members")
      .select("organization_membership_id, teams!inner(id, name, organization_id, deleted_at)")
      .in("organization_membership_id", ids),
    supabase.rpc("get_team_capacity", { p_workspace_id: workspaceId } as never),
  ]);
  if (teamsRes.error) throw new Error(teamsRes.error.message);

  const teamsBy = new Map<string, { id: string; name: string }[]>();
  for (const t of (teamsRes.data ?? []) as unknown as {
    organization_membership_id: string;
    teams: { id: string; name: string; organization_id: string; deleted_at: string | null } | null;
  }[]) {
    if (!t.teams || t.teams.deleted_at || t.teams.organization_id !== organizationId) continue;
    const list = teamsBy.get(t.organization_membership_id) ?? [];
    list.push({ id: t.teams.id, name: t.teams.name });
    teamsBy.set(t.organization_membership_id, list);
  }

  const capacityBy = new Map<string, number>();
  if (!capacityRes.error) {
    for (const c of (capacityRes.data ?? []) as unknown as {
      organization_membership_id: string;
      weekly_capacity_minutes: number;
    }[]) {
      capacityBy.set(c.organization_membership_id, Number(c.weekly_capacity_minutes));
    }
  }

  return members
    .map((m) => ({
      membershipId: m.id,
      userId: m.user_id,
      name: personName(m.profiles, ""),
      role: m.role,
      jobTitle: m.job_title,
      teams: (teamsBy.get(m.id) ?? []).sort((a, b) => a.name.localeCompare(b.name)),
      capacityMinutes: capacityBy.get(m.id) ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Running timers the viewer is allowed to see, inside this workspace. */
export async function fetchWorkspaceTimers(workspaceId: string): Promise<RunningTimerInfo[]> {
  const { data, error } = await supabase
    .from("active_timers")
    .select(
      "id, organization_membership_id, description, started_at, projects(name), tasks(title)",
    )
    .eq("workspace_id", workspaceId);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as {
    id: string;
    organization_membership_id: string;
    description: string | null;
    started_at: string;
    projects: { name: string } | null;
    tasks: { title: string } | null;
  }[]).map((t) => ({
    id: t.id,
    membershipId: t.organization_membership_id,
    projectName: t.projects?.name ?? null,
    taskTitle: t.tasks?.title ?? null,
    description: t.description,
    startedAt: t.started_at,
  }));
}

export interface FilterOption {
  id: string;
  name: string;
}

/** Teams in the workspace (used for the team filter only). */
export async function fetchWorkspaceTeams(workspaceId: string): Promise<FilterOption[]> {
  const { data, error } = await supabase
    .from("teams")
    .select("id, name")
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null)
    .order("name");
  if (error) throw new Error(error.message);
  return (data ?? []).map((t) => ({ id: t.id, name: t.name }));
}

/** Only projects the viewer may read come back — private projects stay hidden. */
export async function fetchWorkspaceProjects(workspaceId: string): Promise<FilterOption[]> {
  const { data, error } = await supabase
    .from("projects")
    .select("id, name")
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null)
    .order("name");
  if (error) throw new Error(error.message);
  return (data ?? []).map((p) => ({ id: p.id, name: p.name }));
}

export async function fetchProjectTasks(projectId: string): Promise<FilterOption[]> {
  const { data, error } = await supabase
    .from("tasks")
    .select("id, title")
    .eq("project_id", projectId)
    .is("deleted_at", null)
    .order("title")
    .limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).map((t) => ({ id: t.id, name: t.title }));
}

/* ------------------------------------------------------------------ *
 * Aggregation — pure helpers, no fabricated totals
 * ------------------------------------------------------------------ */

export interface MemberSummary {
  member: TeamMemberInfo;
  byDay: Record<string, number>;
  entriesByDay: Record<string, TeamTimeEntry[]>;
  total: number;
  statuses: ApprovalStatus[];
}

export function summarizeByMember(
  members: TeamMemberInfo[],
  entries: TeamTimeEntry[],
  days: string[],
): MemberSummary[] {
  const map = new Map<string, MemberSummary>();
  for (const m of members) {
    const byDay: Record<string, number> = {};
    for (const d of days) byDay[d] = 0;
    map.set(m.membershipId, {
      member: m,
      byDay,
      entriesByDay: {},
      total: 0,
      statuses: [],
    });
  }
  for (const e of entries) {
    const row = map.get(e.membershipId);
    if (!row) continue; // person outside the current member filter
    row.byDay[e.entryDate] = (row.byDay[e.entryDate] ?? 0) + e.durationSeconds;
    (row.entriesByDay[e.entryDate] ??= []).push(e);
    row.total += e.durationSeconds;
    if (!row.statuses.includes(e.approvalStatus)) row.statuses.push(e.approvalStatus);
  }
  return [...map.values()];
}

export interface ProjectTaskGroup {
  taskId: string | null;
  taskTitle: string;
  total: number;
  entries: TeamTimeEntry[];
}

export interface ProjectGroup {
  projectId: string | null;
  projectName: string;
  color: string | null;
  total: number;
  memberIds: string[];
  tasks: ProjectTaskGroup[];
}

export function groupByProject(entries: TeamTimeEntry[]): ProjectGroup[] {
  const map = new Map<string, ProjectGroup>();
  for (const e of entries) {
    const key = e.projectId ?? "none";
    let g = map.get(key);
    if (!g) {
      g = {
        projectId: e.projectId,
        projectName: e.projectName ?? "No project",
        color: e.projectColor,
        total: 0,
        memberIds: [],
        tasks: [],
      };
      map.set(key, g);
    }
    g.total += e.durationSeconds;
    if (!g.memberIds.includes(e.membershipId)) g.memberIds.push(e.membershipId);
    const tKey = e.taskId ?? "none";
    let t = g.tasks.find((x) => (x.taskId ?? "none") === tKey);
    if (!t) {
      t = { taskId: e.taskId, taskTitle: e.taskTitle ?? "No task", total: 0, entries: [] };
      g.tasks.push(t);
    }
    t.total += e.durationSeconds;
    t.entries.push(e);
  }
  const groups = [...map.values()];
  for (const g of groups) g.tasks.sort((a, b) => b.total - a.total);
  return groups.sort((a, b) => b.total - a.total);
}

export function csvForEntries(
  entries: TeamTimeEntry[],
  memberNames: Map<string, string>,
): string {
  const head = [
    "Member",
    "Date",
    "Project",
    "Task",
    "Duration (hours)",
    "Description",
    "Source",
    "Status",
  ];
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const lines = [head.join(",")];
  for (const e of entries) {
    lines.push(
      [
        esc(memberNames.get(e.membershipId) ?? "Unknown"),
        esc(e.entryDate),
        esc(e.projectName ?? "No project"),
        esc(e.taskTitle ?? ""),
        (e.durationSeconds / 3600).toFixed(2),
        esc(e.description ?? ""),
        esc(e.source),
        esc(e.approvalStatus),
      ].join(","),
    );
  }
  return lines.join("\n");
}

/** Only the viewer's own cell may enter the personal time-entry form. */
export function dashboardCellAction(viewerMembershipId: string | null, targetMembershipId: string): "personal" | "read-only" {
  return viewerMembershipId && viewerMembershipId === targetMembershipId ? "personal" : "read-only";
}
