import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

type Tables = Database["public"]["Tables"];
export type ApprovalStatus = Database["public"]["Enums"]["approval_status"];
export type TimeSource = Database["public"]["Enums"]["time_source"];

const args = <T>(v: Record<string, unknown>) => v as T;

function rpcError(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

export const APPROVAL_LABEL: Record<ApprovalStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  approved: "Approved",
  rejected: "Rejected",
};

export const SOURCE_LABEL: Record<TimeSource, string> = {
  timer: "Timer",
  manual: "Manual",
  integration: "Integration",
  admin_adjustment: "Adjustment",
};

/* ------------------------------------------------------------------ *
 * Week + date helpers (workspace-local calendar days, no UTC drift)
 * ------------------------------------------------------------------ */

/** `YYYY-MM-DD` for a local Date, without going through UTC. */
export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Parses `YYYY-MM-DD` as a local calendar day (never UTC midnight). */
export function fromISODate(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

export function addDaysISO(value: string, days: number): string {
  const d = fromISODate(value);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

/** Start of the week containing `date`, honouring the workspace week start (0 = Sunday). */
export function weekStartISO(date: Date | string, weekStart = 1): string {
  const d = typeof date === "string" ? fromISODate(date) : new Date(date);
  const diff = (d.getDay() - weekStart + 7) % 7;
  d.setDate(d.getDate() - diff);
  return toISODate(d);
}

export function weekDays(startISO: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysISO(startISO, i));
}

/* ------------------------------------------------------------------ *
 * Reads
 * ------------------------------------------------------------------ */

export interface TimeEntryRow {
  id: string;
  organizationId: string;
  workspaceId: string;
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
  billable: boolean;
  approvalStatus: ApprovalStatus;
  lockedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

type RawEntry = Tables["time_entries"]["Row"] & {
  projects: { name: string; color: string | null } | null;
  tasks: { title: string } | null;
};

const ENTRY_COLUMNS = `
  id, organization_id, workspace_id, organization_membership_id, project_id, task_id, entry_date,
  started_at, ended_at, duration_seconds, description, note, source, billable, approval_status,
  locked_at, created_at, updated_at, projects(name, color), tasks(title)
`;

function mapEntry(r: RawEntry): TimeEntryRow {
  return {
    id: r.id,
    organizationId: r.organization_id,
    workspaceId: r.workspace_id,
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
    billable: r.billable,
    approvalStatus: r.approval_status,
    lockedAt: r.locked_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export interface MyTimeQuery {
  membershipId: string;
  workspaceId: string;
  fromDate?: string;
  toDate?: string;
}

export async function fetchMyTimeEntries(q: MyTimeQuery): Promise<TimeEntryRow[]> {
  let query = supabase
    .from("time_entries")
    .select(ENTRY_COLUMNS)
    .eq("organization_membership_id", q.membershipId)
    .eq("workspace_id", q.workspaceId)
    .is("deleted_at", null);
  if (q.fromDate) query = query.gte("entry_date", q.fromDate);
  if (q.toDate) query = query.lte("entry_date", q.toDate);
  const { data, error } = await query
    .order("entry_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(2000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as RawEntry[]).map(mapEntry);
}

export interface ActiveTimerRow {
  id: string;
  organizationId: string;
  workspaceId: string;
  membershipId: string;
  projectId: string | null;
  projectName: string | null;
  taskId: string | null;
  taskTitle: string | null;
  description: string | null;
  startedAt: string;
}

export async function fetchActiveTimer(membershipId: string): Promise<ActiveTimerRow | null> {
  const { data, error } = await supabase
    .from("active_timers")
    .select(
      "id, organization_id, workspace_id, organization_membership_id, project_id, task_id, description, started_at, projects(name), tasks(title)",
    )
    .eq("organization_membership_id", membershipId)
    .order("started_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  const first = data?.[0];
  if (!first) return null;
  const r = first as unknown as Tables["active_timers"]["Row"] & {
    projects: { name: string } | null;
    tasks: { title: string } | null;
  };
  return {
    id: r.id,
    organizationId: r.organization_id,
    workspaceId: r.workspace_id,
    membershipId: r.organization_membership_id,
    projectId: r.project_id,
    projectName: r.projects?.name ?? null,
    taskId: r.task_id,
    taskTitle: r.tasks?.title ?? null,
    description: r.description,
    startedAt: r.started_at,
  };
}

/** Project/task options the signed-in person may track time against. */
export interface TimeTargetOption {
  projectId: string;
  projectName: string;
  color: string | null;
  taskId: string | null;
  taskTitle: string | null;
  label: string;
}

export async function fetchTimeTargets(workspaceId: string): Promise<TimeTargetOption[]> {
  const [projects, tasks] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name, color, status")
      .eq("workspace_id", workspaceId)
      .is("deleted_at", null)
      .neq("status", "archived")
      .order("name"),
    supabase
      .from("tasks")
      .select("id, title, project_id, status, projects!inner(name, color, status)")
      .eq("workspace_id", workspaceId)
      .is("deleted_at", null)
      .not("status", "in", "(completed,cancelled)")
      .order("title")
      .limit(500),
  ]);
  if (projects.error) throw new Error(projects.error.message);
  if (tasks.error) throw new Error(tasks.error.message);

  const options: TimeTargetOption[] = (projects.data ?? []).map((p) => ({
    projectId: p.id,
    projectName: p.name,
    color: p.color,
    taskId: null,
    taskTitle: null,
    label: p.name,
  }));
  for (const t of (tasks.data ?? []) as unknown as {
    id: string;
    title: string;
    project_id: string;
    projects: { name: string; color: string | null; status: string } | null;
  }[]) {
    if (!t.projects || t.projects.status === "archived") continue;
    options.push({
      projectId: t.project_id,
      projectName: t.projects.name,
      color: t.projects.color,
      taskId: t.id,
      taskTitle: t.title,
      label: t.title,
    });
  }
  return options;
}

/* ------------------------------------------------------------------ *
 * Editability (mirrors the database rules; the server still decides)
 * ------------------------------------------------------------------ */

export interface EditabilityContext {
  /** organization_settings.allow_member_time_editing */
  allowMemberTimeEditing: boolean;
  /** true for member/guest roles, where the setting applies */
  settingApplies: boolean;
}

export function isEntryEditable(entry: TimeEntryRow, ctx: EditabilityContext): boolean {
  if (entry.lockedAt) return false;
  if (entry.approvalStatus !== "draft" && entry.approvalStatus !== "rejected") return false;
  if (ctx.settingApplies && !ctx.allowMemberTimeEditing) return false;
  return true;
}

export function entryLockReason(entry: TimeEntryRow, ctx: EditabilityContext): string | null {
  if (entry.lockedAt) return "Locked";
  if (entry.approvalStatus === "submitted") return "Submitted";
  if (entry.approvalStatus === "approved") return "Approved";
  if (ctx.settingApplies && !ctx.allowMemberTimeEditing) return "Editing disabled";
  return null;
}

/* ------------------------------------------------------------------ *
 * Writes — every one of these is a server-side checked RPC
 * ------------------------------------------------------------------ */

type Rpc = Database["public"]["Functions"];

export async function startTimer(input: {
  workspaceId: string;
  projectId?: string | null;
  taskId?: string | null;
  description?: string | null;
}): Promise<void> {
  const { error } = await supabase.rpc(
    "start_timer",
    args<Rpc["start_timer"]["Args"]>({
      p_workspace_id: input.workspaceId,
      p_project_id: input.projectId ?? null,
      p_task_id: input.taskId ?? null,
      p_description: input.description ?? null,
    }),
  );
  rpcError(error);
}

/** The RPC stops the previous timer and starts the next atomically, even across workspaces. */
export async function switchTimer(input: Parameters<typeof startTimer>[0]): Promise<void> {
  await startTimer(input);
}

export const TIMER_QUERY_KEYS = [
  ["active-timer"], ["my-time"], ["my-timesheet"], ["task-time-totals"], ["team-time"],
  ["reports"], ["task-tracked"], ["project"], ["workspace-timers"],
  ["dashboard-today-entries"], ["dashboard-week-entries"], ["dashboard-financial-entries"],
] as const;

export async function updateActiveTimer(input: {
  timerId: string;
  projectId?: string | null;
  taskId?: string | null;
  description?: string | null;
}): Promise<void> {
  const { error } = await supabase.rpc(
    "update_active_timer",
    args<Rpc["update_active_timer"]["Args"]>({
      p_timer_id: input.timerId,
      p_project_id: input.projectId ?? null,
      p_task_id: input.taskId ?? null,
      p_description: input.description ?? null,
    }),
  );
  rpcError(error);
}

export async function stopTimer(timerId: string, billable = true): Promise<void> {
  const { error } = await supabase.rpc(
    "stop_timer",
    args<Rpc["stop_timer"]["Args"]>({ p_timer_id: timerId, p_billable: billable }),
  );
  rpcError(error);
}

/** Stops the timer and returns the saved entry id (used to trim idle time). */
export async function stopTimerForEntry(timerId: string, billable = true): Promise<string | null> {
  const { data, error } = await supabase.rpc(
    "stop_timer",
    args<Rpc["stop_timer"]["Args"]>({ p_timer_id: timerId, p_billable: billable }),
  );
  rpcError(error);
  const id = (data as { id?: unknown } | null)?.id;
  return typeof id === "string" ? id : null;
}

export async function discardTimer(timerId: string): Promise<void> {
  const { error } = await supabase.rpc(
    "discard_timer",
    args<Rpc["discard_timer"]["Args"]>({ p_timer_id: timerId }),
  );
  rpcError(error);
}

export interface TimeEntryInput {
  workspaceId: string;
  entryDate: string;
  durationSeconds: number;
  projectId?: string | null;
  taskId?: string | null;
  startedAt?: string | null;
  endedAt?: string | null;
  description?: string | null;
  note?: string | null;
  billable?: boolean;
}

export async function createTimeEntry(input: TimeEntryInput): Promise<void> {
  const { error } = await supabase.rpc(
    "create_time_entry",
    args<Rpc["create_time_entry"]["Args"]>({
      p_workspace_id: input.workspaceId,
      p_entry_date: input.entryDate,
      p_duration_seconds: input.durationSeconds,
      p_project_id: input.projectId ?? null,
      p_task_id: input.taskId ?? null,
      p_started_at: input.startedAt ?? null,
      p_ended_at: input.endedAt ?? null,
      p_description: input.description ?? null,
      p_note: input.note ?? null,
      p_billable: input.billable ?? true,
    }),
  );
  rpcError(error);
}

export async function updateTimeEntry(
  entryId: string,
  input: Partial<Omit<TimeEntryInput, "workspaceId">>,
): Promise<void> {
  const { error } = await supabase.rpc(
    "update_time_entry",
    args<Rpc["update_time_entry"]["Args"]>({
      p_entry_id: entryId,
      p_entry_date: input.entryDate ?? null,
      p_duration_seconds: input.durationSeconds ?? null,
      p_project_id: input.projectId ?? null,
      p_task_id: input.taskId ?? null,
      p_started_at: input.startedAt ?? null,
      p_ended_at: input.endedAt ?? null,
      p_description: input.description ?? null,
      p_note: input.note ?? null,
      p_billable: input.billable ?? null,
    }),
  );
  rpcError(error);
}

export async function deleteTimeEntry(entryId: string): Promise<void> {
  const { error } = await supabase.rpc(
    "delete_time_entry",
    args<Rpc["delete_time_entry"]["Args"]>({ p_entry_id: entryId }),
  );
  rpcError(error);
}

/* ------------------------------------------------------------------ *
 * Derived shapes for the timesheet grid
 * ------------------------------------------------------------------ */

export interface TimesheetRowKey {
  projectId: string | null;
  taskId: string | null;
}

export const rowKeyOf = (k: TimesheetRowKey) => `${k.projectId ?? "none"}::${k.taskId ?? "none"}`;

export interface TimesheetRow extends TimesheetRowKey {
  key: string;
  projectName: string;
  taskTitle: string | null;
  color: string | null;
  /** entries per ISO date */
  byDay: Record<string, TimeEntryRow[]>;
  total: number;
}

export function buildTimesheet(
  entries: TimeEntryRow[],
  days: string[],
  extraRows: TimesheetRow[] = [],
): { rows: TimesheetRow[]; dayTotals: Record<string, number>; total: number } {
  const map = new Map<string, TimesheetRow>();
  for (const row of extraRows) map.set(row.key, { ...row, byDay: {}, total: 0 });

  for (const e of entries) {
    const key = rowKeyOf({ projectId: e.projectId, taskId: e.taskId });
    let row = map.get(key);
    if (!row) {
      row = {
        key,
        projectId: e.projectId,
        taskId: e.taskId,
        projectName: e.projectName ?? "No project",
        taskTitle: e.taskTitle ?? (e.taskId ? "Task" : null),
        color: e.projectColor,
        byDay: {},
        total: 0,
      };
      map.set(key, row);
    }
    (row.byDay[e.entryDate] ??= []).push(e);
    row.total += e.durationSeconds;
  }

  const dayTotals: Record<string, number> = {};
  let total = 0;
  for (const d of days) dayTotals[d] = 0;
  for (const e of entries) {
    if (!(e.entryDate in dayTotals)) continue;
    dayTotals[e.entryDate] = (dayTotals[e.entryDate] ?? 0) + e.durationSeconds;
    total += e.durationSeconds;
  }

  const rows = [...map.values()].sort(
    (a, b) =>
      a.projectName.localeCompare(b.projectName) ||
      (a.taskTitle ?? "").localeCompare(b.taskTitle ?? ""),
  );
  return { rows, dayTotals, total };
}

/* ------------------------------------------------------------------ *
 * Personal per-task totals (own time only — never other people's)
 * ------------------------------------------------------------------ */

/**
 * Total tracked seconds per task for ONE person in ONE project.
 *
 * The membership filter plus row-level security keep this strictly personal:
 * the quick-track control in the task list is a personal tool, not a
 * management view, so it must never surface another member's time.
 */
export async function fetchMyTaskTotals(
  membershipId: string,
  projectId: string,
): Promise<Record<string, number>> {
  const { data, error } = await supabase
    .from("time_entries")
    .select("task_id, duration_seconds")
    .eq("organization_membership_id", membershipId)
    .eq("project_id", projectId)
    .not("task_id", "is", null)
    .is("deleted_at", null);
  if (error) throw new Error(error.message);
  const totals: Record<string, number> = {};
  for (const row of (data ?? []) as { task_id: string | null; duration_seconds: number | null }[]) {
    if (!row.task_id) continue;
    totals[row.task_id] = (totals[row.task_id] ?? 0) + Number(row.duration_seconds ?? 0);
  }
  return totals;
}

/**
 * Total tracked seconds per task for ONE person across projects.
 *
 * Same personal-only guarantees as `fetchMyTaskTotals`, but keyed by an
 * explicit task list so My Tasks can show own totals for tasks that span
 * several projects.
 */
export async function fetchMyTaskTotalsForTasks(
  membershipId: string,
  taskIds: string[],
): Promise<Record<string, number>> {
  if (taskIds.length === 0) return {};
  const { data, error } = await supabase
    .from("time_entries")
    .select("task_id, duration_seconds")
    .eq("organization_membership_id", membershipId)
    .in("task_id", taskIds)
    .is("deleted_at", null);
  if (error) throw new Error(error.message);
  const totals: Record<string, number> = {};
  for (const row of (data ?? []) as { task_id: string | null; duration_seconds: number | null }[]) {
    if (!row.task_id) continue;
    totals[row.task_id] = (totals[row.task_id] ?? 0) + Number(row.duration_seconds ?? 0);
  }
  return totals;
}

/** Timers stop automatically after this many seconds (6 hours). */
export const MAX_TIMER_SECONDS = 21600;

/* ------------------------------------------------------------------ *
 * Timesheet export (RLS limits rows to people the reader may see)
 * ------------------------------------------------------------------ */

export interface TimeExportData {
  entries: TimeEntryRow[];
  clientByProject: Map<string, string>;
  /** `${membershipId}:${periodStart}` → timesheet status */
  timesheetStatus: Map<string, string>;
}

export async function fetchTimeExport(input: {
  workspaceId: string;
  membershipIds: string[];
  fromDate: string;
  toDate: string;
}): Promise<TimeExportData> {
  if (input.membershipIds.length === 0)
    return { entries: [], clientByProject: new Map(), timesheetStatus: new Map() };
  const { data, error } = await supabase
    .from("time_entries")
    .select(ENTRY_COLUMNS)
    .eq("workspace_id", input.workspaceId)
    .in("organization_membership_id", input.membershipIds)
    .gte("entry_date", input.fromDate)
    .lte("entry_date", input.toDate)
    .is("deleted_at", null)
    .order("entry_date", { ascending: true })
    .limit(10000);
  if (error) throw new Error(error.message);
  const entries = ((data ?? []) as unknown as RawEntry[]).map(mapEntry);

  const clientByProject = new Map<string, string>();
  const projectIds = [...new Set(entries.map((e) => e.projectId).filter(Boolean))] as string[];
  if (projectIds.length) {
    const { data: projects } = await supabase
      .from("projects")
      .select("id, client_id")
      .in("id", projectIds);
    const clientIds = [
      ...new Set((projects ?? []).map((p) => p.client_id).filter(Boolean)),
    ] as string[];
    if (clientIds.length) {
      const { data: clients } = await supabase.from("clients").select("id, name").in("id", clientIds);
      const names = new Map((clients ?? []).map((c) => [c.id, c.name as string]));
      for (const p of projects ?? [])
        if (p.client_id && names.has(p.client_id)) clientByProject.set(p.id, names.get(p.client_id)!);
    }
  }

  const timesheetStatus = new Map<string, string>();
  const { data: sheets } = await supabase
    .from("timesheets")
    .select("organization_membership_id, period_start, status")
    .eq("workspace_id", input.workspaceId)
    .in("organization_membership_id", input.membershipIds)
    .gte("period_start", addDaysISO(input.fromDate, -6))
    .lte("period_start", input.toDate);
  for (const s of sheets ?? [])
    timesheetStatus.set(`${s.organization_membership_id}:${s.period_start}`, s.status);

  return { entries, clientByProject, timesheetStatus };
}
