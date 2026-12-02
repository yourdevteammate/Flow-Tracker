import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { personName } from "@/lib/people/display-name";
import type { UpdateTag } from "./payload";

export interface ProjectUpdate {
  id: string;
  projectId: string;
  projectName: string;
  authorMembershipId: string | null;
  authorName: string;
  body: string;
  tag: UpdateTag | null;
  source: "manual" | "external";
  sourceSystem: string | null;
  occurredAt: string;
  edited: boolean;
}

const COLUMNS =
  "id, project_id, author_membership_id, author_name, body, tag, source, source_system, occurred_at, created_at, updated_at, projects(name), author:organization_memberships!project_updates_author_membership_id_fkey(profiles(full_name, email))";

type Row = {
  id: string; project_id: string; author_membership_id: string | null; author_name: string | null; body: string;
  tag: string | null; source: string; source_system: string | null; occurred_at: string; created_at: string; updated_at: string;
  projects: { name: string } | null;
  author: { profiles: { full_name: string | null; email: string | null } | null } | null;
};

function map(r: Row): ProjectUpdate {
  return {
    id: r.id,
    projectId: r.project_id,
    projectName: r.projects?.name ?? "Project",
    authorMembershipId: r.author_membership_id,
    authorName: r.source === "external" ? (r.author_name ?? "External") : personName(r.author?.profiles ?? null),
    body: r.body,
    tag: (r.tag as UpdateTag | null) ?? null,
    source: r.source as ProjectUpdate["source"],
    sourceSystem: r.source_system,
    occurredAt: r.occurred_at,
    edited: new Date(r.updated_at).getTime() - new Date(r.created_at).getTime() > 1000,
  };
}

export async function fetchProjectUpdates(projectId: string): Promise<ProjectUpdate[]> {
  const { data, error } = await supabase.from("project_updates").select(COLUMNS).eq("project_id", projectId)
    .order("occurred_at", { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as Row[]).map(map);
}

export async function fetchRecentUpdates(workspaceId: string, limit = 20): Promise<ProjectUpdate[]> {
  const { data, error } = await supabase.from("project_updates").select(COLUMNS).eq("workspace_id", workspaceId)
    .order("occurred_at", { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as Row[]).map(map);
}

/** Latest update per project for the given projects. */
export async function fetchLatestUpdates(projectIds: string[]): Promise<Map<string, ProjectUpdate>> {
  const out = new Map<string, ProjectUpdate>();
  if (!projectIds.length) return out;
  const { data, error } = await supabase.from("project_updates").select(COLUMNS).in("project_id", projectIds)
    .order("occurred_at", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  for (const r of (data ?? []) as unknown as Row[]) if (!out.has(r.project_id)) out.set(r.project_id, map(r));
  return out;
}

export async function postProjectUpdate(projectId: string, body: string, tag: UpdateTag | null) {
  const { error } = await supabase.rpc("post_project_update", { p_project_id: projectId, p_body: body, p_tag: tag as string });
  if (error) throw new Error(error.message);
}
export async function editProjectUpdate(id: string, body: string, tag: UpdateTag | null) {
  const { error } = await supabase.rpc("edit_project_update", { p_update_id: id, p_body: body, p_tag: tag as string });
  if (error) throw new Error(error.message);
}
export async function deleteProjectUpdate(id: string) {
  const { error } = await supabase.rpc("delete_project_update", { p_update_id: id });
  if (error) throw new Error(error.message);
}

export interface UnmatchedUpdate {
  id: string; externalId: string; authorName: string; body: string; tag: UpdateTag | null; occurredAt: string;
  sourceSystem: string | null; reason: string; projectRef: string;
}

export async function fetchUnmatched(workspaceId: string): Promise<UnmatchedUpdate[]> {
  const { data, error } = await supabase.from("project_update_inbox")
    .select("id, external_id, author_name, body, tag, occurred_at, source_system, reason, raw")
    .eq("workspace_id", workspaceId).eq("status", "pending").order("created_at", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => {
    const proj = (r.raw as { project?: Record<string, string> } | null)?.project ?? {};
    const [k, v] = Object.entries(proj)[0] ?? ["", ""];
    return {
      id: r.id, externalId: r.external_id, authorName: r.author_name, body: r.body, tag: (r.tag as UpdateTag | null) ?? null,
      occurredAt: r.occurred_at, sourceSystem: r.source_system, reason: r.reason, projectRef: k ? `${k}: ${v}` : "—",
    };
  });
}

export async function countUnmatched(workspaceId: string): Promise<number> {
  const { count, error } = await supabase.from("project_update_inbox").select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId).eq("status", "pending");
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function assignUnmatched(id: string, projectId: string) {
  const { error } = await supabase.rpc("assign_unmatched_update", { p_inbox_id: id, p_project_id: projectId });
  if (error) throw new Error(error.message);
}
export async function dismissUnmatched(id: string) {
  const { error } = await supabase.rpc("dismiss_unmatched_update", { p_inbox_id: id });
  if (error) throw new Error(error.message);
}

export interface ApiKeyRow { id: string; last4: string; label: string; createdAt: string; revokedAt: string | null; lastUsedAt: string | null }

export async function fetchApiKeys(workspaceId: string): Promise<ApiKeyRow[]> {
  const { data, error } = await supabase.from("workspace_api_keys").select("id, last4, label, created_at, revoked_at, last_used_at")
    .eq("workspace_id", workspaceId).order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({ id: r.id, last4: r.last4, label: r.label, createdAt: r.created_at, revokedAt: r.revoked_at, lastUsedAt: r.last_used_at }));
}
export async function createApiKey(workspaceId: string, label: string): Promise<string> {
  const { data, error } = await supabase.rpc("create_workspace_api_key", { p_workspace_id: workspaceId, p_label: label });
  if (error) throw new Error(error.message);
  const key = data?.[0]?.api_key;
  if (!key) throw new Error("Key was not created");
  return key;
}
export async function revokeApiKey(id: string) {
  const { error } = await supabase.rpc("revoke_workspace_api_key", { p_key_id: id });
  if (error) throw new Error(error.message);
}

export interface InboundLogRow { id: string; statusCode: number; errorCode: string | null; externalId: string | null; createdAt: string }
export async function fetchInboundFailures(workspaceId: string): Promise<InboundLogRow[]> {
  const { data, error } = await supabase.from("integration_inbound_log").select("id, status_code, error_code, external_id, created_at")
    .eq("workspace_id", workspaceId).gte("status_code", 400).order("created_at", { ascending: false }).limit(20);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({ id: r.id, statusCode: r.status_code, errorCode: r.error_code, externalId: r.external_id, createdAt: r.created_at }));
}

export async function setMimasId(entity: "project" | "client", id: string, value: string) {
  const { error } = await supabase.rpc("set_mimas_id", { p_entity: entity, p_id: id, p_mimas_id: value });
  if (error) throw new Error(error.message);
}

export const UPDATE_KEYS = ["project-updates", "recent-updates", "latest-updates", "unmatched-updates", "unmatched-count"] as const;

/**
 * Live: refetch update lists when a row is added/changed. RLS limits which rows
 * reach this subscriber. Debounced so bursts trigger one refetch.
 */
export function useProjectUpdatesRealtime(filter: { projectId?: string; workspaceId?: string | null }) {
  const qc = useQueryClient();
  const { projectId, workspaceId } = filter;
  useEffect(() => {
    const scope = projectId ? `project_id=eq.${projectId}` : workspaceId ? `workspace_id=eq.${workspaceId}` : null;
    if (!scope) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const bump = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { for (const k of UPDATE_KEYS) void qc.invalidateQueries({ queryKey: [k] }); }, 300);
    };
    const channel = supabase
      .channel(`project-updates-${scope}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "project_updates", filter: scope }, bump)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "project_updates", filter: scope }, bump)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [qc, projectId, workspaceId]);
}
