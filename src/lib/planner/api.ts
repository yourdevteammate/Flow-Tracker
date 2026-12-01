import { supabase } from "@/integrations/supabase/client";
import { validatePlannerAssignment } from "./validation";

export type PlannerAssignmentKind = "project" | "task" | "time_off";

export interface PlannerAssignmentRow {
  id: string;
  organizationId: string;
  workspaceId: string;
  membershipId: string;
  kind: PlannerAssignmentKind;
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
  taskId: string | null;
  taskTitle: string | null;
  timeOffTypeId: string | null;
  timeOffTypeName: string | null;
  timeOffTypeColor: string | null;
  startDate: string;
  endDate: string;
  hoursPerDay: number;
  note: string;
  createdByMembershipId: string | null;
}

export interface PlannerFilters {
  organizationId: string;
  workspaceId: string;
  fromDate: string;
  toDate: string;
}

const COLUMNS = `
  id, organization_id, workspace_id, organization_membership_id, kind,
  project_id, task_id, time_off_type_id, start_date, end_date, hours_per_day, note,
  created_by_membership_id,
  projects(name, color), tasks(title), time_off_types(name, color)
`;

type Raw = {
  id: string;
  organization_id: string;
  workspace_id: string;
  organization_membership_id: string;
  kind: PlannerAssignmentKind;
  project_id: string | null;
  task_id: string | null;
  time_off_type_id: string | null;
  start_date: string;
  end_date: string;
  hours_per_day: number;
  note: string;
  created_by_membership_id: string | null;
  projects: { name: string; color: string | null } | null;
  tasks: { title: string } | null;
  time_off_types: { name: string; color: string | null } | null;
};

function mapRow(r: Raw): PlannerAssignmentRow {
  return {
    id: r.id,
    organizationId: r.organization_id,
    workspaceId: r.workspace_id,
    membershipId: r.organization_membership_id,
    kind: r.kind as PlannerAssignmentKind,
    projectId: r.project_id,
    projectName: r.projects?.name ?? null,
    projectColor: r.projects?.color ?? null,
    taskId: r.task_id,
    taskTitle: r.tasks?.title ?? null,
    timeOffTypeId: r.time_off_type_id,
    timeOffTypeName: r.time_off_types?.name ?? null,
    timeOffTypeColor: r.time_off_types?.color ?? null,
    startDate: r.start_date,
    endDate: r.end_date,
    hoursPerDay: Number(r.hours_per_day),
    note: r.note,
    createdByMembershipId: r.created_by_membership_id,
  };
}

/** Planner assignments for a workspace within a date window — owner/admin/manager only via RLS. */
export async function fetchPlannerAssignments(f: PlannerFilters): Promise<PlannerAssignmentRow[]> {
  const { data, error } = await supabase
    .from("planner_assignments")
    .select(COLUMNS)
    .eq("organization_id", f.organizationId)
    .eq("workspace_id", f.workspaceId)
    .lte("start_date", f.toDate)
    .gte("end_date", f.fromDate)
    .order("start_date", { ascending: true })
    .limit(2000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as Raw[]).map(mapRow);
}

export interface PlannerAssignmentInput {
  organizationId: string;
  workspaceId: string;
  membershipId: string;
  kind: PlannerAssignmentKind;
  projectId?: string | null;
  taskId?: string | null;
  timeOffTypeId?: string | null;
  startDate: string;
  endDate: string;
  hoursPerDay: number;
  note?: string;
  createdByMembershipId?: string | null;
}

export async function createPlannerAssignment(
  input: PlannerAssignmentInput,
): Promise<PlannerAssignmentRow> {
  const validation = validatePlannerAssignment(input.startDate, input.endDate, input.hoursPerDay);
  if (!validation.valid) throw new Error(validation.startError ?? validation.endError ?? validation.hoursError ?? "Invalid assignment");
  const { data, error } = await supabase
    .from("planner_assignments")
    .insert({
      organization_id: input.organizationId,
      workspace_id: input.workspaceId,
      organization_membership_id: input.membershipId,
      kind: input.kind,
      project_id: input.projectId ?? null,
      task_id: input.taskId ?? null,
      time_off_type_id: input.timeOffTypeId ?? null,
      start_date: input.startDate,
      end_date: input.endDate,
      hours_per_day: input.hoursPerDay,
      note: input.note ?? "",
      created_by_membership_id: input.createdByMembershipId ?? null,
    })
    .select(COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return mapRow(data as unknown as Raw);
}

export interface PlannerAssignmentPatch {
  projectId?: string | null;
  taskId?: string | null;
  timeOffTypeId?: string | null;
  startDate?: string;
  endDate?: string;
  hoursPerDay?: number;
  note?: string;
}

export async function updatePlannerAssignment(
  id: string,
  patch: PlannerAssignmentPatch,
): Promise<PlannerAssignmentRow> {
  const { data, error } = await supabase
    .from("planner_assignments")
    .update({
      ...(patch.projectId !== undefined ? { project_id: patch.projectId } : {}),
      ...(patch.taskId !== undefined ? { task_id: patch.taskId } : {}),
      ...(patch.timeOffTypeId !== undefined ? { time_off_type_id: patch.timeOffTypeId } : {}),
      ...(patch.startDate !== undefined ? { start_date: patch.startDate } : {}),
      ...(patch.endDate !== undefined ? { end_date: patch.endDate } : {}),
      ...(patch.hoursPerDay !== undefined ? { hours_per_day: patch.hoursPerDay } : {}),
      ...(patch.note !== undefined ? { note: patch.note } : {}),
    })
    .eq("id", id)
    .select(COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return mapRow(data as unknown as Raw);
}

export async function deletePlannerAssignment(id: string): Promise<void> {
  const { error } = await supabase.from("planner_assignments").delete().eq("id", id);
  if (error) throw new Error(error.message);
}
