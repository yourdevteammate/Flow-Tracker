import { supabase } from "@/integrations/supabase/client";
import type { RequirementKind, RequirementStatus } from "./logic";

export interface ClientRequirementRow {
  id: string;
  kind: RequirementKind;
  title: string;
  summary: string;
  quote: string;
  status: RequirementStatus;
  needsSorting: boolean;
  taskId: string | null;
  createdAt: string;
  source: { fromEmail: string; subject: string | null; receivedAt: string; excerpt: string | null } | null;
}

export async function fetchClientRequirements(projectId: string): Promise<ClientRequirementRow[]> {
  const { data, error } = await supabase
    .from("client_requirements")
    .select("id, kind, title, summary, quote, status, needs_sorting, task_id, created_at, client_requirement_sources(from_email, subject, received_at, excerpt)")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => {
    const s = r.client_requirement_sources as unknown as { from_email: string; subject: string | null; received_at: string; excerpt: string | null } | null;
    return {
      id: r.id, kind: r.kind as RequirementKind, title: r.title, summary: r.summary, quote: r.quote,
      status: r.status as RequirementStatus, needsSorting: r.needs_sorting, taskId: r.task_id, createdAt: r.created_at,
      source: s ? { fromEmail: s.from_email, subject: s.subject, receivedAt: s.received_at, excerpt: s.excerpt } : null,
    };
  });
}

export async function fetchNewRequirementCount(projectId: string): Promise<number> {
  const { count, error } = await supabase.from("client_requirements").select("id", { count: "exact", head: true })
    .eq("project_id", projectId).eq("status", "new");
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function fetchClientEmails(projectId: string): Promise<string[]> {
  const { data, error } = await supabase.from("project_client_emails").select("email").eq("project_id", projectId).order("created_at");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => r.email);
}

export async function saveClientEmails(projectId: string, emails: string[]): Promise<void> {
  const { error } = await supabase.rpc("set_project_client_emails", { p_project_id: projectId, p_emails: emails });
  if (error) throw new Error(error.message);
}

export async function fetchEmailWatch(projectId: string): Promise<{ lastCheckedAt: string | null; lastError: string | null }> {
  const { data, error } = await supabase.from("client_email_watch").select("last_checked_at, last_error").eq("project_id", projectId).maybeSingle();
  if (error) throw new Error(error.message);
  return { lastCheckedAt: data?.last_checked_at ?? null, lastError: data?.last_error ?? null };
}

export async function canReviewClientRequirements(projectId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("can_review_client_requirements", { p_project_id: projectId });
  if (error) throw new Error(error.message);
  return Boolean(data);
}

export async function resolveClientRequirement(id: string, status: RequirementStatus, taskId: string | null = null): Promise<void> {
  const { error } = await supabase.rpc("resolve_client_requirement", {
    p_id: id, p_status: status, ...(taskId ? { p_task_id: taskId } : {}),
  });
  if (error) throw new Error(error.message);
}

export interface NewRequirementsSummary { projectId: string; projectName: string; count: number }

export async function fetchMyNewRequirements(): Promise<NewRequirementsSummary[]> {
  const { data, error } = await supabase.rpc("my_new_client_requirements");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({ projectId: r.project_id, projectName: r.project_name, count: Number(r.new_count) }));
}

export async function fetchProjectTaskTitles(projectId: string): Promise<{ id: string; title: string }[]> {
  const { data, error } = await supabase.from("tasks").select("id, title").eq("project_id", projectId).is("deleted_at", null)
    .order("created_at", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  return data ?? [];
}
