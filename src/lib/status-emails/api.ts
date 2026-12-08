import { supabase } from "@/integrations/supabase/client";
import { isCadence, type StatusEmailCadence, type StatusEmailStatus } from "./logic";

export interface StatusEmailRow {
  id: string; status: StatusEmailStatus; trigger: string; subject: string; body: string; recipients: string[];
  periodStart: string | null; periodEnd: string | null; taskCount: number; updateCount: number;
  reason: string | null; createdAt: string; sentAt: string | null; sentBy: string | null;
}

export async function fetchStatusEmails(projectId: string): Promise<StatusEmailRow[]> {
  const { data, error } = await supabase.from("client_status_emails").select("*").eq("project_id", projectId)
    .order("created_at", { ascending: false }).limit(50);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id, status: r.status as StatusEmailStatus, trigger: r.trigger, subject: r.subject, body: r.body_text,
    recipients: r.recipients, periodStart: r.period_start, periodEnd: r.period_end,
    taskCount: r.source_task_ids.length, updateCount: r.source_update_ids.length,
    reason: r.reason, createdAt: r.created_at, sentAt: r.sent_at, sentBy: r.sent_by,
  }));
}

export async function fetchStatusEmailSettings(projectId: string): Promise<{ cadence: StatusEmailCadence; weekdays: number[] }> {
  const { data, error } = await supabase.from("client_status_email_settings").select("cadence, weekdays").eq("project_id", projectId).maybeSingle();
  if (error) throw error;
  return { cadence: data && isCadence(data.cadence) ? data.cadence : "daily_ai", weekdays: data?.weekdays ?? [1] };
}

export async function fetchDraftCount(projectId: string): Promise<number> {
  const { count, error } = await supabase.from("client_status_emails").select("id", { count: "exact", head: true })
    .eq("project_id", projectId).eq("status", "draft");
  if (error) throw error;
  return count ?? 0;
}

export async function fetchMyStatusDrafts(): Promise<{ projectId: string; projectName: string; count: number }[]> {
  const { data, error } = await supabase.from("client_status_emails").select("project_id, projects(name)").eq("status", "draft").limit(200);
  if (error) throw error;
  const map = new Map<string, { projectId: string; projectName: string; count: number }>();
  for (const r of data ?? []) {
    const name = (r.projects as { name: string } | null)?.name ?? "Project";
    const cur = map.get(r.project_id) ?? { projectId: r.project_id, projectName: name, count: 0 };
    cur.count += 1;
    map.set(r.project_id, cur);
  }
  return [...map.values()];
}
