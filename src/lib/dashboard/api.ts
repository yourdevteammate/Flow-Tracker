import { supabase } from "@/integrations/supabase/client";

export interface OverviewProject {
  id: string;
  name: string;
  project_type: "client" | "internal" | "radar";
  status: string;
  client_name: string | null;
  lead_membership_id: string | null;
  due_date: string | null;
  total_tasks: number;
  done_tasks: number;
  overdue_tasks: number;
  month_seconds: number;
  last_update: string | null;
}
export interface OverviewDeadline {
  id: string;
  title: string;
  project_id: string;
  project_name: string;
  due_date: string;
  status: string;
  assignee_ids: string[];
}
export interface CompanyOverview {
  projects: OverviewProject[];
  deadlines: OverviewDeadline[];
  members: { membership_id: string; open_tasks: number; overdue_tasks: number }[];
  open_tasks: number;
  overdue_tasks: number;
  week_seconds: number;
  month_seconds: number;
  tracking_now: number;
}

export async function fetchCompanyOverview(
  workspaceId: string,
  today: string,
  weekStart: string,
): Promise<CompanyOverview> {
  const { data, error } = await supabase.rpc("company_overview", {
    p_workspace_id: workspaceId,
    p_today: today,
    p_week_start: weekStart,
  });
  if (error) throw new Error(error.message);
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw new Error("Couldn't load company overview");
  return data as unknown as CompanyOverview;
}
