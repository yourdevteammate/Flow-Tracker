import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import type {
  ConnectionRow,
  MappingRow,
  SyncConflictRow,
  SyncDirection,
  SyncEntityType,
  SyncJobRow,
  SyncJobStatus,
} from "./types";

/**
 * Every write here goes through a SECURITY DEFINER RPC that re-checks the
 * caller against auth.uid() server-side. Reads rely on RLS. Credentials are
 * never fetched: no endpoint returns them.
 */

export async function fetchConnections(organizationId: string): Promise<ConnectionRow[]> {
  const { data, error } = await supabase
    .from("integration_connections")
    .select(
      "id, organization_id, workspace_id, provider, status, config, connected_at, last_synced_at, connected_by_membership_id, workspaces(name)",
    )
    .eq("organization_id", organizationId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => {
    const ws = row.workspaces as { name: string } | null;
    return {
      id: row.id,
      organizationId: row.organization_id,
      workspaceId: row.workspace_id,
      workspaceName: ws?.name ?? null,
      provider: row.provider,
      status: row.status,
      config: (row.config ?? {}) as Record<string, unknown>,
      connectedAt: row.connected_at,
      lastSyncedAt: row.last_synced_at,
      connectedBy: row.connected_by_membership_id,
    };
  });
}

export async function fetchSyncJobs(connectionIds: string[], limit = 50): Promise<SyncJobRow[]> {
  if (!connectionIds.length) return [];
  const { data, error } = await supabase
    .from("sync_jobs")
    .select(
      "id, integration_connection_id, direction, status, trigger, attempts, created_at, started_at, completed_at, items_processed, items_failed, error_message, target_external_ids",
    )
    .in("integration_connection_id", connectionIds)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: row.id,
    connectionId: row.integration_connection_id,
    direction: row.direction as SyncDirection,
    status: row.status as SyncJobStatus,
    trigger: (row.trigger ?? "manual") as SyncJobRow["trigger"],
    targetIds: (row.target_external_ids ?? []) as string[],
    createdAt: row.created_at,
    attempts: row.attempts ?? 0,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    itemsProcessed: row.items_processed,
    itemsFailed: row.items_failed,
    errorMessage: row.error_message,
  }));
}

export async function fetchConflicts(connectionIds: string[]): Promise<SyncConflictRow[]> {
  if (!connectionIds.length) return [];
  const { data, error } = await supabase
    .from("sync_conflicts")
    .select(
      "id, integration_connection_id, entity_type, internal_entity_id, external_id, local_snapshot, remote_snapshot, resolution, created_at",
    )
    .in("integration_connection_id", connectionIds)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: row.id,
    connectionId: row.integration_connection_id,
    entityType: row.entity_type as SyncEntityType,
    internalEntityId: row.internal_entity_id,
    externalId: row.external_id,
    localSnapshot: (row.local_snapshot ?? {}) as Record<string, unknown>,
    remoteSnapshot: (row.remote_snapshot ?? {}) as Record<string, unknown>,
    resolution: row.resolution as SyncConflictRow["resolution"],
    createdAt: row.created_at,
  }));
}

export async function fetchMappings(connectionId: string): Promise<MappingRow[]> {
  const { data, error } = await supabase
    .from("external_entity_mappings")
    .select(
      "id, integration_connection_id, entity_type, internal_entity_id, external_id, external_url, sync_hash, last_synced_at",
    )
    .eq("integration_connection_id", connectionId)
    .limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: row.id,
    connectionId: row.integration_connection_id,
    entityType: row.entity_type as SyncEntityType,
    internalEntityId: row.internal_entity_id,
    externalId: row.external_id,
    externalUrl: row.external_url,
    syncHash: row.sync_hash,
    lastSyncedAt: row.last_synced_at,
  }));
}

function unwrap<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export async function createConnection(
  workspaceId: string,
  provider: string,
  config: Record<string, unknown> = {},
): Promise<string> {
  const data = unwrap(
    await supabase.rpc("create_integration_connection", {
      p_workspace_id: workspaceId,
      p_provider: provider,
      p_config: config as Json,
    }),
  ) as { id: string };
  return data.id;
}

export async function updateConnectionConfig(
  connectionId: string,
  config: Record<string, unknown>,
): Promise<void> {
  unwrap(
    await supabase.rpc("update_integration_config", {
      p_connection_id: connectionId,
      p_config: config as Json,
    }),
  );
}

/** Stores credentials in Supabase Vault; nothing is ever readable afterwards. */
export async function setCredentials(
  connectionId: string,
  credentials: Record<string, unknown>,
): Promise<void> {
  unwrap(
    await supabase.rpc("set_integration_credentials", {
      p_connection_id: connectionId,
      p_credentials: credentials as Json,
    }),
  );
}

export async function disconnectConnection(
  connectionId: string,
): Promise<{ projects_released: number; tasks_released: number }> {
  return unwrap(
    await supabase.rpc("disconnect_integration", { p_connection_id: connectionId }),
  ) as { projects_released: number; tasks_released: number };
}

export async function startSyncJob(
  connectionId: string,
  direction: SyncDirection,
): Promise<string> {
  const data = unwrap(
    await supabase.rpc("start_sync_job", {
      p_connection_id: connectionId,
      p_direction: direction,
    }),
  ) as { id: string };
  return data.id;
}

export async function recordSyncProgress(
  jobId: string,
  processed: number,
  failed = 0,
  errorMessage: string | null = null,
): Promise<void> {
  unwrap(
    await supabase.rpc("record_sync_progress", {
      p_job_id: jobId,
      p_items_processed: processed,
      p_items_failed: failed,
      ...(errorMessage ? { p_error_message: errorMessage } : {}),
    }),
  );
}

export async function completeSyncJob(
  jobId: string,
  status: Exclude<SyncJobStatus, "queued" | "running">,
  errorMessage: string | null = null,
): Promise<void> {
  unwrap(
    await supabase.rpc("complete_sync_job", {
      p_job_id: jobId,
      p_status: status,
      ...(errorMessage ? { p_error_message: errorMessage } : {}),
    }),
  );
}

export async function upsertMapping(input: {
  connectionId: string;
  entityType: SyncEntityType;
  internalEntityId: string;
  externalId: string;
  externalUrl?: string | null;
  syncHash?: string | null;
}): Promise<void> {
  unwrap(
    await supabase.rpc("upsert_external_mapping", {
      p_connection_id: input.connectionId,
      p_entity_type: input.entityType,
      p_internal_entity_id: input.internalEntityId,
      p_external_id: input.externalId,
      ...(input.externalUrl ? { p_external_url: input.externalUrl } : {}),
      ...(input.syncHash ? { p_sync_hash: input.syncHash } : {}),
    }),
  );
}

export async function recordConflict(input: {
  connectionId: string;
  jobId: string | null;
  entityType: SyncEntityType;
  internalEntityId: string | null;
  externalId: string;
  local: Record<string, unknown>;
  remote: Record<string, unknown>;
}): Promise<void> {
  unwrap(
    await supabase.rpc("record_sync_conflict", {
      p_connection_id: input.connectionId,
      p_job_id: input.jobId as string,
      p_entity_type: input.entityType,
      p_internal_entity_id: input.internalEntityId as string,
      p_external_id: input.externalId,
      p_local: input.local as Json,
      p_remote: input.remote as Json,
    }),
  );
}

export async function resolveConflict(
  conflictId: string,
  resolution: "local" | "remote" | "ignored",
): Promise<void> {
  unwrap(
    await supabase.rpc("resolve_sync_conflict", {
      p_conflict_id: conflictId,
      p_resolution: resolution,
    }),
  );
}
