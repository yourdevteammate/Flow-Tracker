import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { OrganizationRole } from "@/lib/permissions";
import { isTimesheetPeriodKind, type TimesheetPeriodKind } from "./period";

type Rpc = Database["public"]["Functions"];
const args = <T,>(v: Record<string, unknown>) => v as T;

function rpcError(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

export type TimesheetStatus = "draft" | "submitted" | "approved" | "rejected";

export const TIMESHEET_STATUS_LABEL: Record<TimesheetStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  approved: "Approved",
  rejected: "Rejected",
};

export const timesheetTone = (s: TimesheetStatus) =>
  s === "approved" ? "success" : s === "rejected" ? "danger" : s === "submitted" ? "primary" : "neutral";

export interface TimesheetRecord {
  id: string;
  organizationId: string;
  workspaceId: string;
  membershipId: string;
  periodStart: string;
  periodEnd: string;
  status: TimesheetStatus;
  submittedAt: string | null;
  approvedAt: string | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
}

const COLUMNS =
  "id, organization_id, workspace_id, organization_membership_id, period_start, period_end, status, submitted_at, approved_at, rejected_at, rejection_reason";

type RawTimesheet = {
  id: string;
  organization_id: string;
  workspace_id: string;
  organization_membership_id: string;
  period_start: string;
  period_end: string;
  status: string;
  submitted_at: string | null;
  approved_at: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
};

const map = (r: RawTimesheet): TimesheetRecord => ({
  id: r.id,
  organizationId: r.organization_id,
  workspaceId: r.workspace_id,
  membershipId: r.organization_membership_id,
  periodStart: r.period_start,
  periodEnd: r.period_end,
  status: r.status as TimesheetStatus,
  submittedAt: r.submitted_at,
  approvedAt: r.approved_at,
  rejectedAt: r.rejected_at,
  rejectionReason: r.rejection_reason,
});

/** The signed-in person's timesheet for one week (row-level security keeps it personal). */
export async function fetchMyTimesheet(input: {
  membershipId: string;
  workspaceId: string;
  periodStart: string;
}): Promise<TimesheetRecord | null> {
  const { data, error } = await supabase
    .from("timesheets")
    .select(COLUMNS)
    .eq("organization_membership_id", input.membershipId)
    .eq("workspace_id", input.workspaceId)
    .eq("period_start", input.periodStart)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? map(data as RawTimesheet) : null;
}

/** Timesheets for a workspace week. RLS limits this to the people the reader may see. */
export async function fetchWorkspaceTimesheets(input: {
  workspaceId: string;
  periodStart: string;
}): Promise<TimesheetRecord[]> {
  const { data, error } = await supabase
    .from("timesheets")
    .select(COLUMNS)
    .eq("workspace_id", input.workspaceId)
    .eq("period_start", input.periodStart);
  if (error) throw new Error(error.message);
  return ((data ?? []) as RawTimesheet[]).map(map);
}

export interface PendingTimesheetApproval {
  id: string;
  membershipId: string;
  memberName: string;
  periodStart: string;
  periodEnd: string;
  submittedAt: string | null;
  totalSeconds: number;
}

/** All eligible submitted weeks, with live time-entry totals and caller RLS. */
export async function fetchPendingTimesheetApprovals(workspaceId: string): Promise<PendingTimesheetApproval[]> {
  const rows: PendingTimesheetApproval[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.rpc("list_pending_timesheet_approvals", { p_workspace_id: workspaceId }).range(offset, offset + pageSize - 1);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) rows.push({
      id: row.id, membershipId: row.membership_id, memberName: row.member_name,
      periodStart: row.period_start, periodEnd: row.period_end, submittedAt: row.submitted_at,
      totalSeconds: Number(row.total_seconds),
    });
    if ((data?.length ?? 0) < pageSize) return rows;
  }
}

/** The workspace's submission period (weekly when never set). */
export async function fetchTimesheetPeriodKind(workspaceId: string): Promise<TimesheetPeriodKind> {
  const { data, error } = await supabase
    .from("workspace_settings")
    .select("timesheet_period")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const v = (data as { timesheet_period?: string } | null)?.timesheet_period;
  return isTimesheetPeriodKind(v) ? v : "weekly";
}

export async function saveTimesheetPeriodKind(workspaceId: string, kind: TimesheetPeriodKind): Promise<void> {
  const { error } = await supabase.rpc("set_workspace_timesheet_period", { p_workspace_id: workspaceId, p_period: kind });
  rpcError(error);
}

/** The signed-in person's timesheet whose period contains a date. */
export async function fetchMyTimesheetCovering(input: {
  membershipId: string;
  workspaceId: string;
  date: string;
}): Promise<TimesheetRecord | null> {
  const { data, error } = await supabase
    .from("timesheets")
    .select(COLUMNS)
    .eq("organization_membership_id", input.membershipId)
    .eq("workspace_id", input.workspaceId)
    .lte("period_start", input.date)
    .gte("period_end", input.date)
    .order("updated_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(error.message);
  const row = (data ?? [])[0];
  return row ? map(row as RawTimesheet) : null;
}

export type ApprovalListStatus = "submitted" | "approved" | "rejected" | "all";

export interface TimesheetApprovalRow extends PendingTimesheetApproval {
  status: TimesheetStatus;
  decidedAt: string | null;
  rejectionReason: string | null;
}

/** Owner inbox across every period, newest first. */
export async function fetchTimesheetApprovals(workspaceId: string, status: ApprovalListStatus): Promise<TimesheetApprovalRow[]> {
  const rows: TimesheetApprovalRow[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .rpc("list_timesheet_approvals", { p_workspace_id: workspaceId, p_status: status })
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) rows.push({
      id: row.id, membershipId: row.membership_id, memberName: row.member_name,
      periodStart: row.period_start, periodEnd: row.period_end, submittedAt: row.submitted_at,
      totalSeconds: Number(row.total_seconds), status: row.status as TimesheetStatus,
      decidedAt: row.decided_at, rejectionReason: row.rejection_reason,
    });
    if ((data?.length ?? 0) < pageSize) return rows;
  }
}

/* ------------------------------------------------------------------ *
 * Writes — the database re-checks every rule below
 * ------------------------------------------------------------------ */

export async function submitTimesheet(workspaceId: string, periodStart: string): Promise<void> {
  const { error } = await supabase.rpc(
    "submit_timesheet",
    args<Rpc["submit_timesheet"]["Args"]>({
      p_workspace_id: workspaceId,
      p_period_start: periodStart,
    }),
  );
  rpcError(error);
}

/** Submits the workspace period that contains `date`. */
export async function submitTimesheetPeriod(workspaceId: string, date: string): Promise<void> {
  const { error } = await supabase.rpc("submit_timesheet_period", { p_workspace_id: workspaceId, p_date: date });
  rpcError(error);
}

export async function approveTimesheet(timesheetId: string): Promise<void> {
  const { error } = await supabase.rpc(
    "approve_timesheet",
    args<Rpc["approve_timesheet"]["Args"]>({ p_timesheet_id: timesheetId }),
  );
  rpcError(error);
}

export async function rejectTimesheet(timesheetId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc(
    "reject_timesheet",
    args<Rpc["reject_timesheet"]["Args"]>({ p_timesheet_id: timesheetId, p_reason: reason }),
  );
  rpcError(error);
}

export async function reopenTimesheet(timesheetId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc(
    "reopen_timesheet",
    args<Rpc["reopen_timesheet"]["Args"]>({ p_timesheet_id: timesheetId, p_reason: reason }),
  );
  rpcError(error);
}

/* ------------------------------------------------------------------ *
 * UX-only mirrors of the server rules (the database still decides)
 * ------------------------------------------------------------------ */

export function canApproveTimesheetFor(
  actorRole: OrganizationRole | null,
  targetRole: OrganizationRole,
  isSelf: boolean,
): boolean {
  if (!actorRole) return false;
  void targetRole;
  void isSelf;
  // Only owners approve (admin is a legacy owner-equivalent value).
  return actorRole === "owner" || actorRole === "admin";
}

export const canReopenTimesheet = (actorRole: OrganizationRole | null) =>
  actorRole === "owner" || actorRole === "admin";

/** Week is closed to changes by the person it belongs to. */
export const isPeriodLocked = (t: TimesheetRecord | null | undefined) =>
  t?.status === "submitted" || t?.status === "approved";
