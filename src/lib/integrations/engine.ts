import { supabase } from "@/integrations/supabase/client";
import type { RemoteEntity, SyncContext, SyncProvider } from "./provider";
import {
  completeSyncJob,
  fetchMappings,
  recordConflict,
  recordSyncProgress,
  startSyncJob,
  upsertMapping,
} from "./api";
import type { MappingRow } from "./types";
import { guardProvider } from "./policy";

export interface SyncResult {
  jobId: string;
  processed: number;
  failed: number;
  created: number;
  updated: number;
  unchanged: number;
  conflicts: number;
  status: "succeeded" | "partial" | "failed";
}

async function createProject(workspaceId: string, name: string): Promise<string> {
  const { data, error } = await supabase.rpc("create_project", {
    p_workspace_id: workspaceId,
    p_name: name,
  });
  if (error) throw new Error(error.message);
  const payload = data as { project_id?: string; id?: string };
  const id = payload.project_id ?? payload.id;
  if (!id) throw new Error("Project could not be created");
  return id;
}

async function createTask(projectId: string, title: string): Promise<string> {
  const { data, error } = await supabase.rpc("create_task", {
    p_project_id: projectId,
    p_title: title,
  });
  if (error) throw new Error(error.message);
  const payload = data as { task_id?: string; id?: string };
  const id = payload.task_id ?? payload.id;
  if (!id) throw new Error("Task could not be created");
  return id;
}

async function localSnapshot(mapping: MappingRow) {
  const table = mapping.entityType === "project" ? "projects" : "tasks";
  const column = mapping.entityType === "project" ? "name" : "title";
  const { data } = await supabase
    .from(table)
    .select(`id, ${column}, updated_at`)
    .eq("id", mapping.internalEntityId)
    .maybeSingle();
  return (data ?? null) as Record<string, unknown> | null;
}

/**
 * Runs one pull for a connection through any provider that implements the
 * SyncProvider interface. Progress is written per item, so a failure halfway
 * through still leaves an accurate job record instead of silence.
 */
export async function runPull(rawProvider: SyncProvider, ctx: SyncContext): Promise<SyncResult> {
  // Policy: providers are proxied so destructive methods are unreachable.
  const provider = guardProvider(rawProvider);
  const jobId = await startSyncJob(ctx.connectionId, "pull");
  let processed = 0;
  let failed = 0;
  let created = 0;
  let updated = 0;
  let unchanged = 0;
  let conflicts = 0;

  try {
    const mappings = await fetchMappings(ctx.connectionId);
    const byExternal = new Map(mappings.map((m) => [`${m.entityType}:${m.externalId}`, m]));
    const remote = await provider.fetchRemoteChanges(ctx, null);

    // Projects first so tasks can attach to their parent project.
    const ordered = [...remote].sort((a, b) =>
      a.entityType === b.entityType ? 0 : a.entityType === "project" ? -1 : 1,
    );
    const projectIdByExternal = new Map<string, string>();
    for (const m of mappings) {
      if (m.entityType === "project") projectIdByExternal.set(m.externalId, m.internalEntityId);
    }

    for (const entity of ordered) {
      try {
        const key = `${entity.entityType}:${entity.externalId}`;
        const existing = byExternal.get(key);

        if (existing && existing.syncHash === entity.syncHash) {
          unchanged += 1;
          processed += 1;
          await recordSyncProgress(jobId, 1);
          continue;
        }

        let internalId = existing?.internalEntityId ?? null;

        if (existing) {
          // Change detected on both sides → last-write-wins, conflict logged.
          const local = await localSnapshot(existing);
          const localUpdated = (local?.["updated_at"] as string | undefined) ?? null;
          if (localUpdated && existing.lastSyncedAt && localUpdated > existing.lastSyncedAt) {
            const decision = provider.resolveConflict(
              {
                entityType: existing.entityType,
                internalId: existing.internalEntityId,
                externalId: existing.externalId,
                title: String(local?.["name"] ?? local?.["title"] ?? ""),
                syncHash: existing.syncHash,
                updatedAt: localUpdated,
              },
              entity,
            );
            conflicts += 1;
            await recordConflict({
              connectionId: ctx.connectionId,
              jobId,
              entityType: entity.entityType,
              internalEntityId: existing.internalEntityId,
              externalId: entity.externalId,
              local: { ...(local ?? {}), decision: decision.winner, reason: decision.reason },
              remote: entity.raw,
            });
          }
          updated += 1;
        } else if (entity.entityType === "project") {
          internalId = await createProject(ctx.workspaceId, entity.title);
          projectIdByExternal.set(entity.externalId, internalId);
          created += 1;
        } else {
          const parent = entity.externalParentId
            ? projectIdByExternal.get(entity.externalParentId)
            : undefined;
          if (!parent) throw new Error(`No local project for ${entity.externalParentId ?? "task"}`);
          internalId = await createTask(parent, entity.title);
          created += 1;
        }

        if (internalId) {
          await upsertMapping({
            connectionId: ctx.connectionId,
            entityType: entity.entityType,
            internalEntityId: internalId,
            externalId: entity.externalId,
            externalUrl: entity.externalUrl,
            syncHash: entity.syncHash,
          });
        }

        processed += 1;
        await recordSyncProgress(jobId, 1);
      } catch (err) {
        failed += 1;
        await recordSyncProgress(
          jobId,
          0,
          1,
          err instanceof Error ? err.message : "Unknown sync error",
        );
      }
    }

    const status = failed === 0 ? "succeeded" : processed > 0 ? "partial" : "failed";
    await completeSyncJob(jobId, status);
    return { jobId, processed, failed, created, updated, unchanged, conflicts, status };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Sync failed";
    await completeSyncJob(jobId, "failed", message);
    throw err;
  }
}

/** Push side of the interface. The mock provider simply acknowledges. */
export async function runPush(
  rawProvider: SyncProvider,
  ctx: SyncContext,
  entityIds: string[] = [],
): Promise<SyncResult> {
  // Push may only update status/completion on already-synced remote items.
  const provider = guardProvider(rawProvider);
  const jobId = await startSyncJob(ctx.connectionId, "push");
  try {
    const mappings = await fetchMappings(ctx.connectionId);
    const selected = entityIds.length
      ? mappings.filter((m) => entityIds.includes(m.internalEntityId))
      : mappings;
    const { pushed } = await provider.pushLocalChanges(
      ctx,
      selected.map((m) => ({
        entityType: m.entityType,
        internalId: m.internalEntityId,
        externalId: m.externalId,
        title: "",
        syncHash: m.syncHash,
        updatedAt: m.lastSyncedAt ?? new Date().toISOString(),
      })),
    );
    if (pushed) await recordSyncProgress(jobId, pushed);
    await completeSyncJob(jobId, "succeeded");
    return {
      jobId,
      processed: pushed,
      failed: 0,
      created: 0,
      updated: pushed,
      unchanged: 0,
      conflicts: 0,
      status: "succeeded",
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Push failed";
    await completeSyncJob(jobId, "failed", message);
    throw err;
  }
}
