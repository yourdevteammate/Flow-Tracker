import { supabase } from "@/integrations/supabase/client";

export type AppKey = "clients" | "invoices" | "expenses" | "timecards" | "timeoff" | "planner";

export interface SharedWorkspaceSettings {
  apps: Record<AppKey, boolean>;
  tracking: {
    allowWithoutTask: boolean;
    requireEstimate: boolean;
    preventAfterEstimate: boolean;
    maxDailyHours: number | null;
    maxWeeklyHours: number | null;
    autoStopHours: number | null;
    normalDayMin: number;
    normalDayMax: number;
  };
  team: {
    approvalsEnabled: boolean;
    editWindowDays: number | null;
  };
  billing: {
    defaultTax: number;
    dueDays: number;
    rounding: 0 | 5 | 10 | 15 | 30;
  };
}

export const DEFAULT_WORKSPACE_SETTINGS: SharedWorkspaceSettings = {
  apps: {
    clients: true,
    invoices: true,
    expenses: true,
    timecards: true,
    timeoff: true,
    planner: true,
  },
  tracking: {
    allowWithoutTask: true,
    requireEstimate: false,
    preventAfterEstimate: false,
    maxDailyHours: 12,
    maxWeeklyHours: 60,
    autoStopHours: 10,
    normalDayMin: 7,
    normalDayMax: 9,
  },
  team: { approvalsEnabled: true, editWindowDays: null },
  billing: { defaultTax: 0, dueDays: 14, rounding: 0 },
};

function merge(row: Record<string, unknown> | null): SharedWorkspaceSettings {
  if (!row) return DEFAULT_WORKSPACE_SETTINGS;
  const d = DEFAULT_WORKSPACE_SETTINGS;
  return {
    apps: { ...d.apps, ...((row["apps"] as Partial<Record<AppKey, boolean>>) ?? {}) },
    tracking: { ...d.tracking, ...((row["tracking"] as Partial<SharedWorkspaceSettings["tracking"]>) ?? {}) },
    team: { ...d.team, ...((row["team"] as Partial<SharedWorkspaceSettings["team"]>) ?? {}) },
    billing: { ...d.billing, ...((row["billing"] as Partial<SharedWorkspaceSettings["billing"]>) ?? {}) },
  };
}

export async function fetchWorkspaceSettings(workspaceId: string): Promise<SharedWorkspaceSettings> {
  const { data, error } = await supabase
    .from("workspace_settings")
    .select("apps, tracking, team, billing")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return merge(data as Record<string, unknown> | null);
}

/** Owners and admins only — enforced by row level security. */
export async function saveWorkspaceSettings(
  organizationId: string,
  workspaceId: string,
  next: SharedWorkspaceSettings,
): Promise<SharedWorkspaceSettings> {
  const { data, error } = await supabase
    .from("workspace_settings")
    .upsert(
      {
        workspace_id: workspaceId,
        organization_id: organizationId,
        apps: next.apps,
        tracking: next.tracking,
        team: next.team,
        billing: next.billing,
      },
      { onConflict: "workspace_id" },
    )
    .select("apps, tracking, team, billing")
    .single();
  if (error) throw new Error(error.message);
  return merge(data as Record<string, unknown> | null);
}

export const workspaceSettingsKey = (workspaceId: string | null) => ["workspace-settings", workspaceId] as const;

/**
 * Deletes a workspace and moves everything it contained into another workspace
 * of the same organization. Owner-only; enforced in the database.
 */
export async function deleteWorkspace(
  workspaceId: string,
  targetWorkspaceId: string,
): Promise<void> {
  const { error } = await supabase.rpc("delete_workspace", {
    p_workspace_id: workspaceId,
    p_target_workspace_id: targetWorkspaceId,
  });
  if (error) throw new Error(error.message);
}
