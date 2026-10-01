/**
 * Server-only Asana sync. Reuses the Stage 14 tables (integration_connections,
 * external_entity_mappings, sync_jobs, sync_conflicts) — no Asana-specific
 * tables anywhere.
 */
import { createHash } from "crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  AsanaAuthError,
  getProject,
  listProjectTasks,
  refreshCredentials,
  setTaskCompleted,
  type AsanaCredentials,
  type AsanaProject,
  type AsanaTask,
} from "./client.server";
import { withPolicyFlags } from "../policy";
import { mergeCredentials } from "./credentials.server";

export interface AsanaConnectionConfig {
  asanaWorkspaceGid?: string;
  asanaWorkspaceName?: string;
  projectGids?: string[];
  pushCompletion?: boolean;
  /** Create-only mirror of newly created Chronoly projects. Off unless set. */
  pushNewProjects?: boolean;
  pushTargetTeamGid?: string | null;
  pushTargetTeamName?: string | null;
  account?: { gid?: string; name?: string; email?: string };
  /** Asana project gid -> our webhook (event subscription) gid. */
  asanaWebhookIds?: Record<string, string>;
}

interface ConnectionRow {
  id: string;
  organization_id: string;
  workspace_id: string | null;
  provider: string;
  status: string;
  config: AsanaConnectionConfig | null;
  last_synced_at: string | null;
}

interface MappingRow {
  id: string;
  entity_type: string;
  internal_entity_id: string;
  external_id: string;
  sync_hash: string | null;
  last_synced_at: string | null;
}

const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function loadConnection(connectionId: string): Promise<ConnectionRow> {
  const { data, error } = await supabaseAdmin
    .from("integration_connections")
    .select("id, organization_id, workspace_id, provider, status, config, last_synced_at")
    .eq("id", connectionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Integration connection not found");
  return data as unknown as ConnectionRow;
}

/** Reads Vault credentials and refreshes them when they are about to expire. */
export async function getAccessToken(connectionId: string): Promise<string> {
  const { data, error } = await supabaseAdmin.rpc("service_read_integration_credentials", {
    p_connection_id: connectionId,
  } as never);
  if (error) throw new Error(error.message);
  const credentials = data as unknown as AsanaCredentials | null;
  if (!credentials?.accessToken) {
    throw new AsanaAuthError("No stored Asana credentials for this connection");
  }

  if (credentials.expiresAt && credentials.expiresAt - Date.now() > 60_000) {
    return credentials.accessToken;
  }

  try {
    const next = await refreshCredentials(credentials);
    // Merge, never overwrite: the same blob also carries the webhook secrets.
    await mergeCredentials(connectionId, next as unknown as Record<string, unknown>);
    await setConnectionState(connectionId, "connected");
    return next.accessToken;
  } catch (err) {
    await setConnectionState(connectionId, "expired");
    throw err instanceof AsanaAuthError ? err : new AsanaAuthError(String(err));
  }
}

export async function setConnectionState(
  connectionId: string,
  status: "connected" | "error" | "expired" | "disconnected",
  config?: Record<string, unknown>,
) {
  await supabaseAdmin.rpc("service_set_connection_state", {
    p_connection_id: connectionId,
    p_status: status,
    // Policy constant travels with every config write; never a user toggle.
    p_config: (config ? withPolicyFlags(config) : null) as never,
  } as never);
}

async function loadMappings(connectionId: string): Promise<MappingRow[]> {
  const { data, error } = await supabaseAdmin
    .from("external_entity_mappings")
    .select("id, entity_type, internal_entity_id, external_id, sync_hash, last_synced_at")
    .eq("integration_connection_id", connectionId);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as MappingRow[];
}

function projectHash(project: AsanaProject) {
  return hash({ name: project.name, archived: project.archived, modified: project.modified_at });
}

function taskHash(task: AsanaTask) {
  return hash({
    name: task.name,
    completed: task.completed,
    due: task.due_on ?? null,
    notes: task.notes ?? "",
    modified: task.modified_at,
  });
}

interface LocalTaskShape {
  title?: string | null;
  status?: string | null;
  due_date?: string | null;
  description?: string | null;
}

/**
 * A fingerprint of the Chronoly-side task. Comparing fingerprints — rather than
 * timestamps — is what makes "did this side change since the last sync?"
 * reliable; the sync itself touches updated_at, so timestamps always look newer.
 */
function localTaskHash(task: LocalTaskShape) {
  return hash({
    title: task.title ?? "",
    completed: task.status === "completed",
    due: task.due_date ?? null,
    notes: task.description ?? "",
  });
}

/** Mappings store both fingerprints in one column: `remote|local`. */
function splitHashes(value: string | null) {
  const [remote = null, local = null] = (value ?? "").split("|");
  return { remote, local };
}

const combineHashes = (remote: string, local: string) => `${remote}|${local}`;

interface SyncResult {
  jobId: string;
  status: "succeeded" | "partial" | "failed";
  processed: number;
  failed: number;
  conflicts: number;
  error?: string;
}

export async function runAsanaSync(
  connectionId: string,
  membershipId: string | null,
  /** When the queue worker already claimed a job row, reuse it instead of opening a new one. */
  existingJobId?: string,
): Promise<SyncResult> {
  const connection = await loadConnection(connectionId);
  if (connection.provider !== "asana") throw new Error("Connection is not an Asana connection");
  if (connection.status === "disconnected") throw new Error("Connection is disconnected");

  const config = (connection.config ?? {}) as AsanaConnectionConfig;
  const projectGids = config.projectGids ?? [];

  let jobId = existingJobId ?? "";
  if (!jobId) {
    const { data: jobData, error: jobError } = await supabaseAdmin.rpc("service_start_sync_job", {
      p_connection_id: connectionId,
      p_direction: "pull",
      p_membership_id: membershipId,
    } as never);
    if (jobError) throw new Error(jobError.message);
    jobId = (jobData as unknown as { id: string }).id;
  }

  let processed = 0;
  let failed = 0;
  let conflicts = 0;
  let fatal: string | undefined;

  try {
    const token = await getAccessToken(connectionId);
    const mappings = await loadMappings(connectionId);
    const byKey = new Map(mappings.map((m) => [`${m.entity_type}:${m.external_id}`, m]));

    for (const projectGid of projectGids) {
      try {
        const remoteProject = await getProject(token, projectGid);
        const remoteHash = projectHash(remoteProject);
        const mapping = byKey.get(`project:${projectGid}`);
        let localProjectId = mapping?.internal_entity_id ?? null;

        if (!localProjectId) {
          const { data: inserted, error: insertError } = await supabaseAdmin
            .from("projects")
            .insert({
              organization_id: connection.organization_id,
              workspace_id: connection.workspace_id!,
              name: remoteProject.name,
              status: remoteProject.archived ? "archived" : "active",
            } as never)
            .select("id")
            .single();
          if (insertError) throw new Error(insertError.message);
          localProjectId = (inserted as { id: string }).id;
        } else if (mapping?.sync_hash !== remoteHash) {
          const { error: updateError } = await supabaseAdmin
            .from("projects")
            .update({
              name: remoteProject.name,
              status: remoteProject.archived ? "archived" : "active",
              updated_at: new Date().toISOString(),
            } as never)
            .eq("id", localProjectId);
          if (updateError) throw new Error(updateError.message);
        }

        await supabaseAdmin.rpc("service_upsert_external_mapping", {
          p_connection_id: connectionId,
          p_entity_type: "project",
          p_internal_entity_id: localProjectId,
          p_external_id: projectGid,
          p_external_url: remoteProject.permalink_url ?? null,
          p_sync_hash: remoteHash,
          p_external_parent_id: config.asanaWorkspaceGid ?? null,
        } as never);
        processed += 1;

        const remoteTasks = (await listProjectTasks(token, projectGid)).filter(
          (task) => task.resource_subtype !== "section",
        );
        const seen = new Set<string>();

        // Optional push-back: local completion changes win when the local row
        // changed after the last sync.
        for (const task of remoteTasks) {
          seen.add(task.gid);
          const taskMapping = byKey.get(`task:${task.gid}`);
          const remoteTaskHash = taskHash(task);

          try {
            if (!taskMapping) {
              const { data: inserted, error: insertError } = await supabaseAdmin
                .from("tasks")
                .insert({
                  organization_id: connection.organization_id,
                  workspace_id: connection.workspace_id!,
                  project_id: localProjectId,
                  title: task.name || "Untitled task",
                  description: task.notes ?? null,
                  due_date: task.due_on ?? null,
                  status: task.completed ? "completed" : "todo",
                } as never)
                .select("id")
                .single();
              if (insertError) throw new Error(insertError.message);
              const taskId = (inserted as { id: string }).id;
              await supabaseAdmin.rpc("service_upsert_external_mapping", {
                p_connection_id: connectionId,
                p_entity_type: "task",
                p_internal_entity_id: taskId,
                p_external_id: task.gid,
                p_external_url: task.permalink_url ?? null,
                p_sync_hash: combineHashes(
                  remoteTaskHash,
                  localTaskHash({
                    title: task.name || "Untitled task",
                    status: task.completed ? "completed" : "todo",
                    due_date: task.due_on ?? null,
                    description: task.notes ?? null,
                  }),
                ),
                p_external_parent_id: projectGid,
              } as never);
              processed += 1;
              continue;
            }

            const { data: localTaskRow } = await supabaseAdmin
              .from("tasks")
              .select("id, title, status, due_date, description, updated_at")
              .eq("id", taskMapping.internal_entity_id)
              .maybeSingle();
            const localTask = (localTaskRow ?? null) as (LocalTaskShape & { id: string }) | null;

            const stored = splitHashes(taskMapping.sync_hash);
            const currentLocalHash = localTask ? localTaskHash(localTask) : null;
            const localChanged =
              !!localTask && !!stored.local && currentLocalHash !== stored.local;
            const remoteChanged = stored.remote !== remoteTaskHash;

            if (localTask && config.pushCompletion && localChanged) {
              const localCompleted = localTask.status === "completed";
              if (localCompleted !== task.completed) {
                await setTaskCompleted(token, task.gid, localCompleted);
              }
            }

            if (localChanged && remoteChanged) {
              await supabaseAdmin.rpc("service_record_sync_conflict", {
                p_connection_id: connectionId,
                p_job_id: jobId,
                p_entity_type: "task",
                p_internal_entity_id: taskMapping.internal_entity_id,
                p_external_id: task.gid,
                p_local: (localTask ?? {}) as never,
                p_remote: {
                  name: task.name,
                  completed: task.completed,
                  due_on: task.due_on ?? null,
                } as never,
              } as never);
              conflicts += 1;
            }

            let appliedLocal: LocalTaskShape = localTask ?? {};
            if (remoteChanged) {
              // Last write wins: remote is applied, the conflict above keeps the
              // local snapshot for review.
              appliedLocal = {
                title: task.name || "Untitled task",
                description: task.notes ?? null,
                due_date: task.due_on ?? null,
                status: task.completed ? "completed" : "todo",
              };
              const { error: updateError } = await supabaseAdmin
                .from("tasks")
                .update({ ...appliedLocal, updated_at: new Date().toISOString() } as never)
                .eq("id", taskMapping.internal_entity_id);
              if (updateError) throw new Error(updateError.message);
            }

            await supabaseAdmin.rpc("service_upsert_external_mapping", {
              p_connection_id: connectionId,
              p_entity_type: "task",
              p_internal_entity_id: taskMapping.internal_entity_id,
              p_external_id: task.gid,
              p_external_url: task.permalink_url ?? null,
              p_sync_hash: combineHashes(remoteTaskHash, localTaskHash(appliedLocal)),
              p_external_parent_id: projectGid,
            } as never);
            processed += 1;
          } catch (taskError) {
            failed += 1;
            await supabaseAdmin.rpc("service_record_sync_progress", {
              p_job_id: jobId,
              p_items_processed: 0,
              p_items_failed: 1,
              p_error_message: String(taskError),
            } as never);
          }
        }

        // Tasks that vanished from Asana are cancelled locally, never deleted,
        // so tracked time stays intact. Safety guard: if Asana suddenly returns
        // nothing or a large share is missing (account deleted, access revoked,
        // partial outage), local data is left untouched.
        const candidates = mappings.filter(
          (m) => m.entity_type === "task" && !seen.has(m.external_id),
        );
        const orphanIds: string[] = [];
        for (const orphan of candidates) {
          const { data: task } = await supabaseAdmin
            .from("tasks")
            .select("id, project_id")
            .eq("id", orphan.internal_entity_id)
            .maybeSingle();
          if (task && (task as { project_id: string }).project_id === localProjectId) {
            orphanIds.push(orphan.internal_entity_id);
          }
        }
        const knownInProject = orphanIds.length + remoteTasks.length;
        const massChange =
          orphanIds.length > 0 &&
          (remoteTasks.length === 0 || orphanIds.length / Math.max(knownInProject, 1) > 0.2);
        if (massChange) {
          await supabaseAdmin.rpc("service_record_sync_progress", {
            p_job_id: jobId,
            p_items_processed: 0,
            p_items_failed: 0,
            p_error_message: `Safety guard: ${orphanIds.length} task(s) missing from Asana project ${remoteProject.name}; kept unchanged in Flowtracker.`,
          } as never);
        } else {
          for (const id of orphanIds) {
            await supabaseAdmin
              .from("tasks")
              .update({ status: "cancelled", updated_at: new Date().toISOString() } as never)
              .eq("id", id);
          }
        }
      } catch (projectError) {
        failed += 1;
        if (projectError instanceof AsanaAuthError) throw projectError;
        await supabaseAdmin.rpc("service_record_sync_progress", {
          p_job_id: jobId,
          p_items_processed: 0,
          p_items_failed: 1,
          p_error_message: String(projectError),
        } as never);
      }
    }
  } catch (error) {
    fatal = error instanceof Error ? error.message : String(error);
  }

  await supabaseAdmin.rpc("service_record_sync_progress", {
    p_job_id: jobId,
    p_items_processed: processed,
    p_items_failed: 0,
    p_error_message: null,
  } as never);

  const status: SyncResult["status"] = fatal ? "failed" : failed > 0 ? "partial" : "succeeded";
  await supabaseAdmin.rpc("service_complete_sync_job", {
    p_job_id: jobId,
    p_status: status,
    p_error_message: fatal ?? null,
  } as never);

  return { jobId, status, processed, failed, conflicts, ...(fatal ? { error: fatal } : {}) };
}
