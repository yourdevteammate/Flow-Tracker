import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import {
  fetchTeamTimeEntries,
  type TeamTimeEntry,
  type TeamTimeFilters,
} from "@/lib/team-time/api";

/**
 * Stage 13 — Reports read layer.
 *
 * Every number below is derived at read time from `time_entries`, which stays
 * the single source of truth. Nothing here writes, caches or persists a total.
 * Row level security decides which rows come back; filters only narrow them,
 * so tampering with an id in the browser simply returns nothing.
 */

export type TaskStatus = Database["public"]["Enums"]["task_status"];
export type TaskPriority = Database["public"]["Enums"]["task_priority"];

export interface ProjectMeta {
  id: string;
  name: string;
  color: string | null;
  clientId: string | null;
  teamId: string | null;
  archived: boolean;
  billingMethod: Database["public"]["Enums"]["billing_method"];
  projectRate: number | null;
  fixedFee: number | null;
}

export interface ReportFilters extends TeamTimeFilters {}

/** Non-deleted, date-bounded time entries the viewer is allowed to read. */
export async function fetchReportEntries(f: ReportFilters): Promise<TeamTimeEntry[]> {
  return fetchTeamTimeEntries(f);
}

export async function fetchProjectMeta(workspaceId: string): Promise<ProjectMeta[]> {
  const { data, error } = await supabase
    .from("projects")
    .select(
      "id, name, color, client_id, team_id, status, deleted_at, billing_method, project_rate, fixed_fee",
    )
    .eq("workspace_id", workspaceId)
    .order("name");
  if (error) throw new Error(error.message);
  return (data ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    clientId: p.client_id,
    teamId: p.team_id,
    archived: Boolean(p.deleted_at) || p.status === "archived",
    billingMethod: p.billing_method,
    projectRate: p.project_rate,
    fixedFee: p.fixed_fee,
  }));
}

export interface ProjectMemberRate {
  projectId: string;
  membershipId: string;
  billableRate: number | null;
}

/** Per-project override rates — only used when a project bills at member rates. */
export async function fetchProjectMemberRates(projectIds: string[]): Promise<ProjectMemberRate[]> {
  if (projectIds.length === 0) return [];
  const { data, error } = await supabase
    .from("project_members")
    .select("project_id, organization_membership_id, billable_rate")
    .in("project_id", projectIds);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    projectId: r.project_id,
    membershipId: r.organization_membership_id,
    billableRate: r.billable_rate,
  }));
}

export interface MemberRate {
  membershipId: string;
  costRate: number | null;
  billableRate: number | null;
}

/** Cost/bill rates from member_work_settings — the fallback when no project override exists. */
export async function fetchMemberRates(membershipIds: string[]): Promise<MemberRate[]> {
  if (membershipIds.length === 0) return [];
  const { data, error } = await supabase
    .from("member_work_settings")
    .select("organization_membership_id, cost_rate, billable_rate")
    .in("organization_membership_id", membershipIds);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    membershipId: r.organization_membership_id,
    costRate: r.cost_rate,
    billableRate: r.billable_rate,
  }));
}

export interface ClientMeta {
  id: string;
  name: string;
}

export async function fetchWorkspaceClients(workspaceId: string): Promise<ClientMeta[]> {
  const { data, error } = await supabase
    .from("clients")
    .select("id, name")
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null)
    .order("name");
  if (error) throw new Error(error.message);
  return data ?? [];
}

export interface TaskStatusRow {
  projectId: string;
  status: TaskStatus;
  priority: TaskPriority;
}

/** Task rows for the status overview. Project visibility rules apply via RLS. */
export async function fetchTaskStatusRows(
  workspaceId: string,
  projectId?: string | "all",
): Promise<TaskStatusRow[]> {
  let query = supabase
    .from("tasks")
    .select("project_id, status, priority")
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null);
  if (projectId && projectId !== "all") query = query.eq("project_id", projectId);
  const { data, error } = await query.limit(5000);
  if (error) throw new Error(error.message);
  return (data ?? []).map((t) => ({
    projectId: t.project_id,
    status: t.status,
    priority: t.priority,
  }));
}

/* ------------------------------------------------------------------ *
 * Pure aggregators — derived views over the fetched entries
 * ------------------------------------------------------------------ */

export interface ProjectTotal {
  projectId: string | null;
  projectName: string;
  color: string | null;
  archived: boolean;
  total: number;
  tasks: { taskId: string | null; taskTitle: string; total: number }[];
}

export function totalsByProject(
  entries: TeamTimeEntry[],
  projects: ProjectMeta[],
): ProjectTotal[] {
  const meta = new Map(projects.map((p) => [p.id, p]));
  const map = new Map<string, ProjectTotal>();
  for (const e of entries) {
    const key = e.projectId ?? "none";
    let row = map.get(key);
    if (!row) {
      const m = e.projectId ? meta.get(e.projectId) : undefined;
      row = {
        projectId: e.projectId,
        projectName: m?.name ?? e.projectName ?? "No project",
        color: m?.color ?? e.projectColor,
        archived: m?.archived ?? false,
        total: 0,
        tasks: [],
      };
      map.set(key, row);
    }
    row.total += e.durationSeconds;
    const tKey = e.taskId ?? "none";
    let t = row.tasks.find((x) => (x.taskId ?? "none") === tKey);
    if (!t) {
      t = { taskId: e.taskId, taskTitle: e.taskTitle ?? "No task", total: 0 };
      row.tasks.push(t);
    }
    t.total += e.durationSeconds;
  }
  const rows = [...map.values()];
  for (const r of rows) r.tasks.sort((a, b) => b.total - a.total);
  return rows.sort((a, b) => b.total - a.total);
}

export interface MemberTotal {
  membershipId: string;
  name: string;
  total: number;
  billable: number;
  byDay: Record<string, number>;
}

export function totalsByMember(
  entries: TeamTimeEntry[],
  names: Map<string, string>,
): MemberTotal[] {
  const map = new Map<string, MemberTotal>();
  for (const e of entries) {
    let row = map.get(e.membershipId);
    if (!row) {
      row = {
        membershipId: e.membershipId,
        name: names.get(e.membershipId) ?? "Former member",
        total: 0,
        billable: 0,
        byDay: {},
      };
      map.set(e.membershipId, row);
    }
    row.total += e.durationSeconds;
    row.byDay[e.entryDate] = (row.byDay[e.entryDate] ?? 0) + e.durationSeconds;
    if (e.billable) row.billable += e.durationSeconds;
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export interface GroupTotal {
  id: string | null;
  name: string;
  total: number;
}

export function totalsByTeam(
  entries: TeamTimeEntry[],
  projects: ProjectMeta[],
  teams: { id: string; name: string }[],
): GroupTotal[] {
  const projectTeam = new Map(projects.map((p) => [p.id, p.teamId]));
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  return rollup(entries, (e) => {
    const teamId = e.projectId ? (projectTeam.get(e.projectId) ?? null) : null;
    return { id: teamId, name: teamId ? (teamName.get(teamId) ?? "Unknown team") : "No team" };
  });
}

export function totalsByClient(
  entries: TeamTimeEntry[],
  projects: ProjectMeta[],
  clients: ClientMeta[],
): GroupTotal[] {
  const projectClient = new Map(projects.map((p) => [p.id, p.clientId]));
  const clientName = new Map(clients.map((c) => [c.id, c.name]));
  return rollup(entries, (e) => {
    const clientId = e.projectId ? (projectClient.get(e.projectId) ?? null) : null;
    return {
      id: clientId,
      name: clientId ? (clientName.get(clientId) ?? "Unknown client") : "No client",
    };
  });
}

function rollup(
  entries: TeamTimeEntry[],
  keyOf: (e: TeamTimeEntry) => { id: string | null; name: string },
): GroupTotal[] {
  const map = new Map<string, GroupTotal>();
  for (const e of entries) {
    const k = keyOf(e);
    const key = k.id ?? "none";
    const row = map.get(key) ?? { id: k.id, name: k.name, total: 0 };
    row.total += e.durationSeconds;
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export interface TaskStatusSummary {
  projectId: string;
  projectName: string;
  archived: boolean;
  total: number;
  byStatus: Record<string, number>;
  byPriority: Record<string, number>;
}

export function summarizeTaskStatus(
  rows: TaskStatusRow[],
  projects: ProjectMeta[],
): TaskStatusSummary[] {
  const meta = new Map(projects.map((p) => [p.id, p]));
  const map = new Map<string, TaskStatusSummary>();
  for (const r of rows) {
    let s = map.get(r.projectId);
    if (!s) {
      const m = meta.get(r.projectId);
      s = {
        projectId: r.projectId,
        projectName: m?.name ?? "Project",
        archived: m?.archived ?? false,
        total: 0,
        byStatus: {},
        byPriority: {},
      };
      map.set(r.projectId, s);
    }
    s.total += 1;
    s.byStatus[r.status] = (s.byStatus[r.status] ?? 0) + 1;
    s.byPriority[r.priority] = (s.byPriority[r.priority] ?? 0) + 1;
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export interface UtilizationRow {
  membershipId: string;
  name: string;
  weekStart: string;
  trackedSeconds: number;
  capacitySeconds: number | null;
  ratio: number | null;
}

/** Tracked hours vs weekly capacity, per member per week. Capacity comes from
 *  the same `get_team_capacity` RPC Team Time already uses. */
export function utilizationByWeek(
  entries: TeamTimeEntry[],
  members: { membershipId: string; name: string; capacityMinutes: number | null }[],
  weekOf: (isoDate: string) => string,
): UtilizationRow[] {
  const capacity = new Map(members.map((m) => [m.membershipId, m.capacityMinutes]));
  const names = new Map(members.map((m) => [m.membershipId, m.name]));
  const map = new Map<string, UtilizationRow>();
  for (const e of entries) {
    const week = weekOf(e.entryDate);
    const key = `${e.membershipId}::${week}`;
    let row = map.get(key);
    if (!row) {
      const capMinutes = capacity.get(e.membershipId) ?? null;
      row = {
        membershipId: e.membershipId,
        name: names.get(e.membershipId) ?? "Former member",
        weekStart: week,
        trackedSeconds: 0,
        capacitySeconds: capMinutes === null ? null : capMinutes * 60,
        ratio: null,
      };
      map.set(key, row);
    }
    row.trackedSeconds += e.durationSeconds;
  }
  const rows = [...map.values()];
  for (const r of rows) {
    r.ratio = r.capacitySeconds && r.capacitySeconds > 0 ? r.trackedSeconds / r.capacitySeconds : null;
  }
  return rows.sort((a, b) => a.weekStart.localeCompare(b.weekStart) || b.trackedSeconds - a.trackedSeconds);
}

/* ------------------------------------------------------------------ *
 * CSV — always built from the same rows shown on screen
 * ------------------------------------------------------------------ */

const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
const hours = (seconds: number) => (seconds / 3600).toFixed(2);

export function toCsv(headers: string[], rows: (string | number)[][]): string {
  return [
    headers.map(esc).join(","),
    ...rows.map((r) => r.map((c) => (typeof c === "number" ? String(c) : esc(c))).join(",")),
  ].join("\n");
}

export function csvProjects(rows: ProjectTotal[]): string {
  const out: (string | number)[][] = [];
  for (const p of rows) {
    out.push([p.projectName + (p.archived ? " (archived)" : ""), "", hours(p.total)]);
    for (const t of p.tasks) out.push([p.projectName, t.taskTitle, hours(t.total)]);
  }
  return toCsv(["Project", "Task", "Hours"], out);
}

export function csvMembers(rows: MemberTotal[], days: string[]): string {
  return toCsv(
    ["Member", ...days, "Total hours", "Billable hours"],
    rows.map((m) => [m.name, ...days.map((d) => hours(m.byDay[d] ?? 0)), hours(m.total), hours(m.billable)]),
  );
}

export function csvGroups(label: string, rows: GroupTotal[]): string {
  return toCsv([label, "Hours"], rows.map((r) => [r.name, hours(r.total)]));
}

export function csvTaskStatus(rows: TaskStatusSummary[], statuses: string[], priorities: string[]) {
  return toCsv(
    ["Project", "Tasks", ...statuses, ...priorities],
    rows.map((r) => [
      r.projectName + (r.archived ? " (archived)" : ""),
      r.total,
      ...statuses.map((s) => r.byStatus[s] ?? 0),
      ...priorities.map((p) => r.byPriority[p] ?? 0),
    ]),
  );
}

export function csvUtilization(rows: UtilizationRow[]): string {
  return toCsv(
    ["Member", "Week of", "Tracked hours", "Capacity hours", "Utilization %"],
    rows.map((r) => [
      r.name,
      r.weekStart,
      hours(r.trackedSeconds),
      r.capacitySeconds === null ? "" : hours(r.capacitySeconds),
      r.ratio === null ? "" : (r.ratio * 100).toFixed(0),
    ]),
  );
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
