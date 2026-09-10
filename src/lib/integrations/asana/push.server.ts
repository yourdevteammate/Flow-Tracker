/**
 * Push-create: mirror a project we just created into Asana.
 *
 * Scope is deliberately tiny and CREATE-ONLY:
 *   - one project, created once, in the configured Asana workspace/team
 *   - its sections, created once
 *   - a mapping row so the project links back to Asana like a pulled one
 *
 * It never updates or removes anything in Asana afterwards, and a failure here
 * can never affect the project that already exists in Chronoly.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  AsanaAuthError,
  createAsanaProject,
  createAsanaSection,
  ASANA_PROJECT_URL,
} from "./client.server";
import { getAccessToken, loadConnection, setConnectionState } from "./sync.server";
import type { AsanaConnectionConfig } from "./sync.server";

export interface PushCreateResult {
  pushed: boolean;
  reason?: string;
  externalId?: string;
  externalUrl?: string;
  sectionsCreated?: number;
  sectionsFailed?: number;
}

async function logJob(
  connectionId: string,
  status: "succeeded" | "failed" | "partial",
  processed: number,
  failed: number,
  errorMessage: string | null,
  membershipId: string | null,
  projectId: string,
) {
  await supabaseAdmin.rpc("service_log_push_create_job", {
    p_connection_id: connectionId,
    p_status: status,
    p_items_processed: processed,
    p_items_failed: failed,
    p_error_message: errorMessage,
    p_membership_id: membershipId,
    p_target_ids: [projectId],
  } as never);
}

/**
 * Finds the Asana connection that should receive new projects for this
 * organization/workspace, or null when push-create is off or unavailable.
 */
export async function findPushConnection(
  organizationId: string,
  workspaceId: string,
): Promise<{ id: string; config: AsanaConnectionConfig } | null> {
  const { data, error } = await supabaseAdmin
    .from("integration_connections")
    .select("id, config, status")
    .eq("organization_id", organizationId)
    .eq("workspace_id", workspaceId)
    .eq("provider", "asana")
    .is("deleted_at", null)
    .limit(5);
  if (error) return null;
  for (const row of (data ?? []) as { id: string; config: AsanaConnectionConfig; status: string }[]) {
    const config = (row.config ?? {}) as AsanaConnectionConfig;
    if (row.status !== "connected") continue;
    if (config.pushNewProjects !== true) continue;
    if (!config.asanaWorkspaceGid) continue;
    return { id: row.id, config };
  }
  return null;
}

/**
 * Creates the matching Asana project + sections. Never throws: every failure is
 * recorded as a push_create sync job so it can be retried from the UI.
 */
export async function pushCreateProject(input: {
  projectId: string;
  connectionId?: string;
  membershipId?: string | null;
}): Promise<PushCreateResult> {
  const { data: projectRow, error: projectError } = await supabaseAdmin
    .from("projects")
    .select("id, name, description, organization_id, workspace_id")
    .eq("id", input.projectId)
    .maybeSingle();
  if (projectError || !projectRow) return { pushed: false, reason: "Project not found" };
  const project = projectRow as {
    id: string;
    name: string;
    description: string | null;
    organization_id: string;
    workspace_id: string;
  };

  let connectionId = input.connectionId ?? null;
  let config: AsanaConnectionConfig | null = null;
  if (connectionId) {
    const connection = await loadConnection(connectionId);
    config = (connection.config ?? {}) as AsanaConnectionConfig;
    if (connection.status !== "connected" || config.pushNewProjects !== true) {
      return { pushed: false, reason: "Push-create is not enabled for this connection" };
    }
  } else {
    const found = await findPushConnection(project.organization_id, project.workspace_id);
    if (!found) return { pushed: false, reason: "No Asana connection with push-create enabled" };
    connectionId = found.id;
    config = found.config;
  }

  // Already mirrored? Never create a second Asana project for the same one.
  const { data: existing } = await supabaseAdmin
    .from("external_entity_mappings")
    .select("external_id, external_url")
    .eq("integration_connection_id", connectionId)
    .eq("entity_type", "project")
    .eq("internal_entity_id", project.id)
    .maybeSingle();
  if (existing) {
    const row = existing as { external_id: string; external_url: string | null };
    return {
      pushed: true,
      externalId: row.external_id,
      ...(row.external_url ? { externalUrl: row.external_url } : {}),
      reason: "Already mirrored",
    };
  }

  const workspaceGid = config?.asanaWorkspaceGid;
  if (!workspaceGid) return { pushed: false, reason: "No Asana workspace configured" };

  let remoteProjectGid: string | null = null;
  let sectionsCreated = 0;
  let sectionsFailed = 0;

  try {
    const token = await getAccessToken(connectionId);
    const remote = await createAsanaProject(token, {
      workspaceGid,
      teamGid: config?.pushTargetTeamGid ?? null,
      name: project.name,
      notes: project.description,
    });
    remoteProjectGid = remote.gid;
    const externalUrl = remote.permalink_url ?? ASANA_PROJECT_URL(remote.gid);

    await supabaseAdmin.rpc("service_upsert_external_mapping", {
      p_connection_id: connectionId,
      p_entity_type: "project",
      p_internal_entity_id: project.id,
      p_external_id: remote.gid,
      p_external_url: externalUrl,
      p_sync_hash: null,
      p_external_parent_id: workspaceGid,
    } as never);

    const { data: sectionRows } = await supabaseAdmin
      .from("project_sections")
      .select("name, position")
      .eq("project_id", project.id)
      .is("deleted_at", null)
      .order("position", { ascending: true });

    for (const section of (sectionRows ?? []) as { name: string }[]) {
      try {
        await createAsanaSection(token, remote.gid, section.name);
        sectionsCreated += 1;
      } catch (err) {
        sectionsFailed += 1;
        console.error("[asana push] section create failed", err);
      }
    }

    await logJob(
      connectionId,
      sectionsFailed ? "partial" : "succeeded",
      1 + sectionsCreated,
      sectionsFailed,
      sectionsFailed ? `${sectionsFailed} section(s) could not be created in Asana` : null,
      input.membershipId ?? null,
      project.id,
    );

    return {
      pushed: true,
      externalId: remote.gid,
      externalUrl,
      sectionsCreated,
      sectionsFailed,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (err instanceof AsanaAuthError) {
      await setConnectionState(connectionId, "expired").catch(() => undefined);
    }
    await logJob(
      connectionId,
      remoteProjectGid ? "partial" : "failed",
      remoteProjectGid ? 1 : 0,
      1,
      message,
      input.membershipId ?? null,
      project.id,
    ).catch(() => undefined);
    console.error("[asana push] project create failed", message);
    return { pushed: false, reason: message };
  }
}
