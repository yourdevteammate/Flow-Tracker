import { supabase } from "@/integrations/supabase/client";

export type TimeOffKind = "vacation" | "sick" | "personal" | "holiday";
export type TimeOffPortion = "full" | "three_quarter" | "half" | "quarter" | "custom";
export type TimeOffStatus = "pending" | "approved" | "rejected";

export interface TimeOffTypeRow {
  id: string;
  organizationId: string;
  workspaceId: string;
  name: string;
  kind: TimeOffKind;
  color: string | null;
  paid: boolean;
}

function mapType(r: {
  id: string;
  organization_id: string;
  workspace_id: string;
  name: string;
  kind: string;
  color: string | null;
  paid: boolean;
}): TimeOffTypeRow {
  return {
    id: r.id,
    organizationId: r.organization_id,
    workspaceId: r.workspace_id,
    name: r.name,
    kind: r.kind as TimeOffKind,
    color: r.color,
    paid: r.paid,
  };
}

const TYPE_COLUMNS = "id, organization_id, workspace_id, name, kind, color, paid";

/** Time off types configured for a workspace. */
export async function fetchTimeOffTypes(
  organizationId: string,
  workspaceId: string,
): Promise<TimeOffTypeRow[]> {
  const { data, error } = await supabase
    .from("time_off_types")
    .select(TYPE_COLUMNS)
    .eq("organization_id", organizationId)
    .eq("workspace_id", workspaceId)
    .order("name");
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapType);
}

export interface TimeOffRequestRow {
  id: string;
  organizationId: string;
  workspaceId: string;
  membershipId: string;
  timeOffTypeId: string;
  typeName: string | null;
  typeColor: string | null;
  startDate: string;
  endDate: string;
  portion: TimeOffPortion;
  customHours: number | null;
  status: TimeOffStatus;
  note: string;
  reviewedByMembershipId: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

type RawRequest = {
  id: string;
  organization_id: string;
  workspace_id: string;
  organization_membership_id: string;
  time_off_type_id: string;
  start_date: string;
  end_date: string;
  portion: string;
  custom_hours: number | null;
  status: string;
  note: string;
  reviewed_by_membership_id: string | null;
  reviewed_at: string | null;
  created_at: string;
  time_off_types: { name: string; color: string | null } | null;
};

const REQUEST_COLUMNS = `
  id, organization_id, workspace_id, organization_membership_id, time_off_type_id,
  start_date, end_date, portion, custom_hours, status, note,
  reviewed_by_membership_id, reviewed_at, created_at,
  time_off_types(name, color)
`;

function mapRequest(r: RawRequest): TimeOffRequestRow {
  return {
    id: r.id,
    organizationId: r.organization_id,
    workspaceId: r.workspace_id,
    membershipId: r.organization_membership_id,
    timeOffTypeId: r.time_off_type_id,
    typeName: r.time_off_types?.name ?? null,
    typeColor: r.time_off_types?.color ?? null,
    startDate: r.start_date,
    endDate: r.end_date,
    portion: r.portion as TimeOffPortion,
    customHours: r.custom_hours,
    status: r.status as TimeOffStatus,
    note: r.note,
    reviewedByMembershipId: r.reviewed_by_membership_id,
    reviewedAt: r.reviewed_at,
    createdAt: r.created_at,
  };
}

export interface TimeOffFilters {
  organizationId: string;
  workspaceId: string;
  status?: TimeOffStatus | "all";
  /** Restrict to a single requester's own requests. */
  membershipId?: string;
  fromDate?: string;
  toDate?: string;
}

/**
 * Time off requests visible to the caller — RLS already limits rows to
 * managers+ or the requester's own submissions.
 */
export async function fetchTimeOffRequests(f: TimeOffFilters): Promise<TimeOffRequestRow[]> {
  let query = supabase
    .from("time_off_requests")
    .select(REQUEST_COLUMNS)
    .eq("organization_id", f.organizationId)
    .eq("workspace_id", f.workspaceId);

  if (f.status && f.status !== "all") query = query.eq("status", f.status);
  if (f.membershipId) query = query.eq("organization_membership_id", f.membershipId);
  if (f.fromDate) query = query.gte("end_date", f.fromDate);
  if (f.toDate) query = query.lte("start_date", f.toDate);

  const { data, error } = await query.order("start_date", { ascending: true }).limit(2000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as RawRequest[]).map(mapRequest);
}

export interface TimeOffRequestInput {
  organizationId: string;
  workspaceId: string;
  membershipId: string;
  timeOffTypeId: string;
  startDate: string;
  endDate: string;
  portion?: TimeOffPortion;
  customHours?: number | null;
  note?: string;
}

export async function createTimeOffRequest(
  input: TimeOffRequestInput,
): Promise<TimeOffRequestRow> {
  const { data, error } = await supabase
    .from("time_off_requests")
    .insert({
      organization_id: input.organizationId,
      workspace_id: input.workspaceId,
      organization_membership_id: input.membershipId,
      time_off_type_id: input.timeOffTypeId,
      start_date: input.startDate,
      end_date: input.endDate,
      portion: input.portion ?? "full",
      custom_hours: input.customHours ?? null,
      note: input.note ?? "",
      status: "pending",
    })
    .select(REQUEST_COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return mapRequest(data as unknown as RawRequest);
}

/** Approve or reject a pending request. Managers+ only, enforced by RLS. */
export async function reviewTimeOffRequest(
  id: string,
  decision: "approved" | "rejected",
  reviewerMembershipId: string,
): Promise<TimeOffRequestRow> {
  const { data, error } = await supabase
    .from("time_off_requests")
    .update({
      status: decision,
      reviewed_by_membership_id: reviewerMembershipId,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select(REQUEST_COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return mapRequest(data as unknown as RawRequest);
}

/** A requester can withdraw their own request while it is still pending. */
export async function cancelTimeOffRequest(id: string): Promise<void> {
  const { error } = await supabase.from("time_off_requests").delete().eq("id", id);
  if (error) throw new Error(error.message);
}
