import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type ProjectHealth = Database["public"]["Enums"]["project_health"];

export interface ProjectHealthRow {
  projectId: string;
  health: ProjectHealth;
  overridden: boolean;
  reason: string;
  openTasks: number;
  overdueOpenTasks: number;
  daysToDue: number | null;
  overrideReason: string | null;
  overrideBy: string | null;
}

export interface HealthThresholds {
  approachingDays: number;
  overdueTaskPercent: number;
}

export const DEFAULT_HEALTH_THRESHOLDS: HealthThresholds = {
  approachingDays: 14,
  overdueTaskPercent: 20,
};

export const HEALTH_LABEL: Record<ProjectHealth, string> = {
  on_track: "On track",
  approaching_late: "Approaching late",
  overdue: "Overdue",
  no_due_date: "No due date",
};

export const HEALTH_ORDER: ProjectHealth[] = ["overdue", "approaching_late", "on_track", "no_due_date"];

export function isProjectHealth(v: unknown): v is ProjectHealth {
  return v === "on_track" || v === "approaching_late" || v === "overdue" || v === "no_due_date";
}

export const healthKey = (workspaceId: string | null | undefined) =>
  ["project-health", workspaceId ?? null] as const;

/** Health is computed by the database on every read; it is never stored. */
export async function fetchProjectHealth(workspaceId: string): Promise<Map<string, ProjectHealthRow>> {
  const { data, error } = await supabase.rpc("project_health", { p_workspace_id: workspaceId });
  if (error) throw new Error(error.message);
  const map = new Map<string, ProjectHealthRow>();
  for (const r of data ?? []) {
    map.set(r.project_id, {
      projectId: r.project_id,
      health: r.health,
      overridden: r.overridden,
      reason: r.reason,
      openTasks: r.open_tasks,
      overdueOpenTasks: r.overdue_open_tasks,
      daysToDue: r.days_to_due,
      overrideReason: r.override_reason,
      overrideBy: r.override_by,
    });
  }
  return map;
}

export async function setProjectHealthOverride(projectId: string, status: ProjectHealth, reason: string) {
  const { error } = await supabase.rpc("set_project_health_override", {
    p_project_id: projectId,
    p_status: status,
    p_reason: reason.trim(),
  });
  if (error) throw new Error(error.message);
}

export async function clearProjectHealthOverride(projectId: string) {
  const { error } = await supabase.rpc("clear_project_health_override", { p_project_id: projectId });
  if (error) throw new Error(error.message);
}

export async function fetchHealthThresholds(workspaceId: string): Promise<HealthThresholds> {
  const { data, error } = await supabase
    .from("workspace_settings")
    .select("health")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const h = (data?.health ?? {}) as Record<string, unknown>;
  return {
    approachingDays: Number(h["approaching_days"] ?? DEFAULT_HEALTH_THRESHOLDS.approachingDays),
    overdueTaskPercent: Number(h["overdue_task_percent"] ?? DEFAULT_HEALTH_THRESHOLDS.overdueTaskPercent),
  };
}

export async function saveHealthThresholds(workspaceId: string, t: HealthThresholds) {
  const { error } = await supabase.rpc("set_workspace_health_thresholds", {
    p_workspace_id: workspaceId,
    p_approaching_days: t.approachingDays,
    p_overdue_task_percent: t.overdueTaskPercent,
  });
  if (error) throw new Error(error.message);
}

/**
 * Pure mirror of the database rules, used by tests to pin the behaviour.
 * The app always shows what the project_health RPC returns.
 */
export function computeHealth(input: {
  projectType: "client" | "internal" | "radar";
  status: string;
  dueDate: string | null;
  today: string;
  openTasks: number;
  overdueOpenTasks: number;
  override?: ProjectHealth | null;
  thresholds?: HealthThresholds;
}): ProjectHealth | null {
  const t = input.thresholds ?? DEFAULT_HEALTH_THRESHOLDS;
  if (input.projectType !== "client" || input.status === "completed" || input.status === "archived") return null;
  if (input.override) return input.override;
  if (!input.dueDate) return "no_due_date";
  if (input.dueDate < input.today) return "overdue";
  const days = Math.round(
    (Date.parse(`${input.dueDate}T00:00:00Z`) - Date.parse(`${input.today}T00:00:00Z`)) / 86_400_000,
  );
  if (days <= t.approachingDays) return "approaching_late";
  if (input.openTasks > 0 && input.overdueOpenTasks * 100 >= t.overdueTaskPercent * input.openTasks)
    return "approaching_late";
  return "on_track";
}
