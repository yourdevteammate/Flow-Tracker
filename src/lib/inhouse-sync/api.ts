import { supabase } from "@/integrations/supabase/client";

/** Browser reads and checked actions for the in-house sync. All run under the signed-in person's access rules. */
export const INHOUSE_KEYS = {
  connection: (workspaceId: string | null) => ["inhouse-sync", "connection", workspaceId] as const,
  deliveries: (connectionId: string | null) => ["inhouse-sync", "deliveries", connectionId] as const,
  projects: (workspaceId: string | null) => ["inhouse-sync", "projects", workspaceId] as const,
  project: (projectId: string) => ["inhouse-sync", "project", projectId] as const,
  active: (workspaceId: string | null) => ["inhouse-sync", "active", workspaceId] as const,
};

export interface InhouseConnection {
  id: string;
  status: string;
  webhookUrl: string;
  connectedAt: string | null;
  lastSyncedAt: string | null;
}

export async function fetchInhouseConnection(workspaceId: string): Promise<InhouseConnection | null> {
  const { data, error } = await supabase.from("integration_connections")
    .select("id, status, config, connected_at, last_synced_at")
    .eq("workspace_id", workspaceId).eq("provider", "inhouse").is("deleted_at", null)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const config = (data.config ?? {}) as Record<string, unknown>;
  const webhookUrl = config["webhook_url"];
  return {
    id: data.id, status: data.status, webhookUrl: typeof webhookUrl === "string" ? webhookUrl : "",
    connectedAt: data.connected_at, lastSyncedAt: data.last_synced_at,
  };
}

export interface DeliveryRow {
  id: string;
  event: string;
  status: "pending" | "sending" | "delivered" | "failed" | "superseded";
  attempts: number;
  responseStatus: number | null;
  lastError: string | null;
  createdAt: string;
  deliveredAt: string | null;
  projectId: string;
}

export async function fetchDeliveries(connectionId: string): Promise<DeliveryRow[]> {
  const { data, error } = await (supabase as never as { from: (t: string) => any }).from("sync_outbox")
    .select("id, event, status, attempts, response_status, last_error, created_at, delivered_at, project_id")
    .eq("connection_id", connectionId).neq("status", "superseded").order("seq", { ascending: false }).limit(40);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: row["id"] as string, event: row["event"] as string, status: row["status"] as DeliveryRow["status"],
    attempts: row["attempts"] as number, responseStatus: (row["response_status"] as number | null) ?? null,
    lastError: (row["last_error"] as string | null) ?? null, createdAt: row["created_at"] as string,
    deliveredAt: (row["delivered_at"] as string | null) ?? null, projectId: row["project_id"] as string,
  }));
}

export async function fetchSyncedProjects(workspaceId: string): Promise<{ id: string; name: string }[]> {
  const { data, error } = await (supabase as never as { from: (t: string) => any }).from("project_sync_settings")
    .select("project_id, projects(name, deleted_at)").eq("workspace_id", workspaceId).eq("enabled", true);
  if (error) throw new Error(error.message);
  return ((data ?? []) as { project_id: string; projects: { name: string; deleted_at: string | null } | null }[])
    .filter((row) => row.projects && !row.projects.deleted_at)
    .map((row) => ({ id: row.project_id, name: row.projects?.name ?? "" }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export interface ProjectSyncState {
  connected: boolean;
  enabled: boolean;
  externalId: string | null;
  pending: number;
  failed: number;
  lastDeliveredAt: string | null;
}

const rpc = (name: string, args: Record<string, unknown>) =>
  (supabase as never as { rpc: (n: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> }).rpc(name, args);

export async function fetchProjectSyncState(projectId: string): Promise<ProjectSyncState> {
  const { data, error } = await rpc("project_sync_state", { p_project_id: projectId });
  if (error) throw new Error(error.message);
  const row = (data ?? {}) as Record<string, unknown>;
  return {
    connected: row["connected"] === true, enabled: row["enabled"] === true,
    externalId: typeof row["external_id"] === "string" ? row["external_id"] : null,
    pending: Number(row["pending"] ?? 0), failed: Number(row["failed"] ?? 0),
    lastDeliveredAt: typeof row["last_delivered_at"] === "string" ? row["last_delivered_at"] : null,
  };
}

export async function setProjectSync(projectId: string, enabled: boolean, externalId: string | null): Promise<{ queued: number }> {
  const { data, error } = await rpc("set_project_sync", { p_project_id: projectId, p_enabled: enabled, p_external_id: externalId });
  if (error) throw new Error(error.message);
  return { queued: Number((data as Record<string, unknown> | null)?.["queued"] ?? 0) };
}

export async function retryFailedDeliveries(connectionId: string): Promise<number> {
  const { data, error } = await rpc("retry_failed_sync_deliveries", { p_connection_id: connectionId });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

export async function isInhouseSyncActive(workspaceId: string): Promise<boolean> {
  const { data, error } = await rpc("inhouse_sync_active", { p_workspace_id: workspaceId });
  if (error) return false;
  return data === true;
}
