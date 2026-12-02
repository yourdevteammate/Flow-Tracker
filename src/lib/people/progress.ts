import { supabase } from "@/integrations/supabase/client";

export type PersonProjectStatus = "finished" | "in_progress" | "upcoming";

export const PERSON_PROJECT_STATUS_LABEL: Record<PersonProjectStatus, string> = {
  finished: "Finished",
  in_progress: "In progress",
  upcoming: "Upcoming",
};

export interface MemberProjectRow {
  membershipId: string;
  projectId: string;
  projectName: string;
  status: PersonProjectStatus;
  openTasks: number;
  doneTasks: number;
  hours: number;
}

export interface MonthlyHoursRow {
  membershipId: string;
  month: string; // YYYY-MM-01
  totalHours: number;
  billableHours: number;
}

export interface TeamProgressRow {
  membershipId: string;
  trackedHours: number;
  plannedHours: number;
  completedTasks: number;
  openDueTasks: number;
  onTimeTasks: number;
  completedWithDue: number;
}

// The RPCs are newer than the generated types; call them through a narrow cast.
const rpc = supabase.rpc.bind(supabase) as unknown as (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message: string } | null }>;

export async function fetchMemberProjectStatus(workspaceId: string): Promise<MemberProjectRow[]> {
  const { data, error } = await rpc("member_project_status", { p_workspace_id: workspaceId });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[])
    .filter((r) => r["status"])
    .map((r) => ({
      membershipId: String(r["membership_id"]),
      projectId: String(r["project_id"]),
      projectName: String(r["project_name"]),
      status: r["status"] as PersonProjectStatus,
      openTasks: Number(r["open_tasks"] ?? 0),
      doneTasks: Number(r["done_tasks"] ?? 0),
      hours: Number(r["hours"] ?? 0),
    }));
}

export async function fetchMonthlyHours(workspaceId: string, month: string): Promise<MonthlyHoursRow[]> {
  const { data, error } = await rpc("member_monthly_hours", {
    p_workspace_id: workspaceId,
    p_month: month,
    p_months_back: 5,
  });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    membershipId: String(r["membership_id"]),
    month: String(r["month"]),
    totalHours: Number(r["total_hours"] ?? 0),
    billableHours: Number(r["billable_hours"] ?? 0),
  }));
}

export async function fetchTeamProgress(workspaceId: string, month: string): Promise<TeamProgressRow[]> {
  const { data, error } = await rpc("team_progress", { p_workspace_id: workspaceId, p_month: month });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    membershipId: String(r["membership_id"]),
    trackedHours: Number(r["tracked_hours"] ?? 0),
    plannedHours: Number(r["planned_hours"] ?? 0),
    completedTasks: Number(r["completed_tasks"] ?? 0),
    openDueTasks: Number(r["open_due_tasks"] ?? 0),
    onTimeTasks: Number(r["on_time_tasks"] ?? 0),
    completedWithDue: Number(r["completed_with_due"] ?? 0),
  }));
}

/** Percent or null when the denominator is zero (shown as "—" with an explanation). */
export function ratio(num: number, den: number): number | null {
  return den > 0 ? Math.round((num / den) * 100) : null;
}

export function completionRate(r: Pick<TeamProgressRow, "completedTasks" | "openDueTasks">): number | null {
  return ratio(r.completedTasks, r.completedTasks + r.openDueTasks);
}

export function onTimeRate(r: Pick<TeamProgressRow, "onTimeTasks" | "completedWithDue">): number | null {
  return ratio(r.onTimeTasks, r.completedWithDue);
}

export function sumProgress(rows: TeamProgressRow[]): TeamProgressRow {
  return rows.reduce(
    (a, r) => ({
      membershipId: "team",
      trackedHours: a.trackedHours + r.trackedHours,
      plannedHours: a.plannedHours + r.plannedHours,
      completedTasks: a.completedTasks + r.completedTasks,
      openDueTasks: a.openDueTasks + r.openDueTasks,
      onTimeTasks: a.onTimeTasks + r.onTimeTasks,
      completedWithDue: a.completedWithDue + r.completedWithDue,
    }),
    { membershipId: "team", trackedHours: 0, plannedHours: 0, completedTasks: 0, openDueTasks: 0, onTimeTasks: 0, completedWithDue: 0 },
  );
}

/** Test-only mirror of the member_project_status rules (the RPC is the source of truth). */
export function personProjectStatus(i: {
  today: string;
  projectCompleted: boolean;
  projectStart: string | null;
  assignedTotal: number;
  assignedOpen: number;
  openFutureTasks: number;
  hoursLogged: number;
  plannerFuture: boolean;
  plannerStarted: boolean;
}): PersonProjectStatus | null {
  if (i.projectCompleted || (i.assignedTotal > 0 && i.assignedOpen === 0)) return "finished";
  if (
    (i.projectStart && i.projectStart > i.today) ||
    (i.hoursLogged === 0 &&
      i.assignedOpen === i.openFutureTasks &&
      !i.plannerStarted &&
      (i.openFutureTasks > 0 || i.plannerFuture))
  )
    return "upcoming";
  if (i.assignedOpen > 0 || i.hoursLogged > 0) return "in_progress";
  return null;
}
