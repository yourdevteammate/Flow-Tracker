import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Asana integration entry points for the browser. Everything that touches an
 * Asana token happens on the server; the client only ever sees ids and labels.
 */

export const CALLBACK_PATH = "/api/public/integrations/asana/callback";

/** Owner/Admin of the connection's organization, verified with the user's own RLS session. */
async function requireOrgAdmin(
  supabase: { from: (t: string) => any },
  organizationId: string,
  userId: string,
) {
  const { data, error } = await supabase
    .from("organization_memberships")
    .select("id, role, status")
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || data.status !== "active" || !["owner", "admin"].includes(data.role)) {
    throw new Error("Only organization owners and admins can manage integrations");
  }
  return data.id as string;
}

async function loadConnectionForAdmin(
  supabase: { from: (t: string) => any },
  userId: string,
  connectionId: string,
) {
  const { data, error } = await supabase
    .from("integration_connections")
    .select("id, organization_id, workspace_id, provider, status, config")
    .eq("id", connectionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Integration connection not found");
  const membershipId = await requireOrgAdmin(supabase, data.organization_id, userId);
  return { connection: data, membershipId };
}

export const startAsanaOAuth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { organizationId: string; workspaceId: string }) => data)
  .handler(async ({ data, context }) => {
    const membershipId = await requireOrgAdmin(
      context.supabase as never,
      data.organizationId,
      context.userId,
    );
    const { encodeState } = await import("./asana/state.server");
    const { authorizeUrl, resolveRedirectUri } = await import("./asana/client.server");
    const state = encodeState({
      organizationId: data.organizationId,
      workspaceId: data.workspaceId,
      membershipId,
      returnTo: "/integrations",
      issuedAt: Date.now(),
    });
    return { url: authorizeUrl(resolveRedirectUri(), state) };
  });

export const listAsanaResources = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { connectionId: string; workspaceGid?: string }) => data)
  .handler(async ({ data, context }) => {
    const { connection } = await loadConnectionForAdmin(
      context.supabase as never,
      context.userId,
      data.connectionId,
    );
    const { getAccessToken } = await import("./asana/sync.server");
    const { listWorkspaces, listProjects, listTeams } = await import("./asana/client.server");
    const token = await getAccessToken(connection.id);
    const workspaces = await listWorkspaces(token);
    const config = (connection.config ?? {}) as Record<string, unknown>;
    const selected =
      data.workspaceGid ?? (config["asanaWorkspaceGid"] as string | undefined) ?? workspaces[0]?.gid;
    const projects = selected ? await listProjects(token, selected) : [];
    let teams: { gid: string; name: string }[] = [];
    if (selected) {
      try {
        teams = await listTeams(token, selected);
      } catch {
        teams = [];
      }
    }
    return {
      workspaces,
      selectedWorkspaceGid: selected ?? null,
      projects: projects.map((p) => ({ gid: p.gid, name: p.name, archived: p.archived })),
      teams,
      current: {
        projectGids: (config["projectGids"] as string[] | undefined) ?? [],
        pushCompletion: config["pushCompletion"] === true,
        pushNewProjects: config["pushNewProjects"] === true,
        pushTargetTeamGid: (config["pushTargetTeamGid"] as string | null | undefined) ?? null,
      },
    };
  });

export const saveAsanaSelection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: {
      connectionId: string;
      asanaWorkspaceGid: string;
      asanaWorkspaceName?: string;
      projectGids: string[];
      pushCompletion: boolean;
      pushNewProjects?: boolean;
      pushTargetTeamGid?: string | null;
      pushTargetTeamName?: string | null;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const { connection } = await loadConnectionForAdmin(
      context.supabase as never,
      context.userId,
      data.connectionId,
    );
    const projectGids = data.projectGids.slice(0, 50);
    const { setConnectionState } = await import("./asana/sync.server");
    await setConnectionState(connection.id, "connected", {
      ...(connection.config ?? {}),
      asanaWorkspaceGid: data.asanaWorkspaceGid,
      asanaWorkspaceName: data.asanaWorkspaceName ?? null,
      projectGids,
      pushCompletion: !!data.pushCompletion,
      pushNewProjects: !!data.pushNewProjects,
      pushTargetTeamGid: data.pushTargetTeamGid ?? null,
      pushTargetTeamName: data.pushTargetTeamName ?? null,
    });

    // Subscribe to change events for the chosen projects. If Asana refuses a
    // subscription we still save the selection — the hourly reconciliation
    // pass keeps that project up to date.
    const { syncWebhookRegistrations } = await import("./asana/webhooks.server");
    let webhookErrors: string[] = [];
    try {
      const result = await syncWebhookRegistrations(connection.id, projectGids);
      webhookErrors = result.errors;
    } catch (err) {
      webhookErrors = [err instanceof Error ? err.message : String(err)];
    }

    const { enqueueJobIfIdle } = await import("./asana/queue.server");
    await enqueueJobIfIdle(connection.id, "manual", []);
    return { ok: true, webhookErrors };
  });

/**
 * Queues a sync and then drives the worker in the same request.
 *
 * This project's database has no scheduler extension installed, so nothing
 * would ever pick the job up otherwise. The worker itself is unchanged: the
 * same atomic claim, one job per connection, pull-only.
 */
export const syncAsanaNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { connectionId: string }) => data)
  .handler(async ({ data, context }) => {
    await loadConnectionForAdmin(context.supabase as never, context.userId, data.connectionId);
    const { data: result, error } = await context.supabase.rpc("enqueue_sync_job", {
      p_connection_id: data.connectionId,
    } as never);
    if (error) throw new Error(error.message);
    const payload = result as unknown as { id: string; already_queued: boolean };

    const { processQueue } = await import("./asana/queue.server");
    let status = "queued";
    let message: string | null = null;
    try {
      const worker = await processQueue();
      const mine = worker.results.find((r) => r.connectionId === data.connectionId);
      if (mine) {
        status = mine.status;
        message = mine.error ?? null;
      }
    } catch (err) {
      status = "failed";
      message = err instanceof Error ? err.message : String(err);
    }

    let processed = 0;
    let failed = 0;
    const { data: job } = await context.supabase
      .from("sync_jobs")
      .select("items_processed, items_failed, status")
      .eq("id", payload.id)
      .maybeSingle();
    if (job) {
      const row = job as { items_processed: number; items_failed: number; status: string };
      processed = row.items_processed ?? 0;
      failed = row.items_failed ?? 0;
      if (status === "queued") status = row.status;
    }

    return {
      jobId: payload.id,
      alreadyQueued: payload.already_queued,
      status,
      error: message,
      processed,
      failed,
    };
  });

/**
 * Self-healing entry point: drains whatever is sitting in the queue (including
 * jobs abandoned mid-run). Safe to call repeatedly — it no-ops on an empty queue.
 */
export const drainAsanaQueue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { connectionId: string }) => data)
  .handler(async ({ data, context }) => {
    await loadConnectionForAdmin(context.supabase as never, context.userId, data.connectionId);
    const { processQueue } = await import("./asana/queue.server");
    const worker = await processQueue();
    return { claimed: worker.claimed, recovered: worker.recovered };
  });


/**
 * Mirror a just-created project into Asana, when the organization has an active
 * Asana connection with push-create switched on. CREATE ONLY: no update and no
 * delete ever follows. Never throws — the project already exists here, and any
 * failure is logged as a push_create job the UI can retry.
 */
export const pushProjectToAsana = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { projectId: string }) => data)
  .handler(async ({ data, context }) => {
    // RLS check: the caller must be able to see this project.
    const { data: project, error } = await context.supabase
      .from("projects")
      .select("id, organization_id")
      .eq("id", data.projectId)
      .maybeSingle();
    if (error || !project) return { pushed: false, reason: "Project not found" };

    const { data: membership } = await context.supabase
      .from("organization_memberships")
      .select("id")
      .eq("organization_id", (project as { organization_id: string }).organization_id)
      .eq("user_id", context.userId)
      .maybeSingle();

    try {
      const { pushCreateProject } = await import("./asana/push.server");
      return await pushCreateProject({
        projectId: data.projectId,
        membershipId: (membership as { id: string } | null)?.id ?? null,
      });
    } catch (err) {
      console.error("[asana push] unexpected failure", err);
      return { pushed: false, reason: err instanceof Error ? err.message : String(err) };
    }
  });

/** Retry a failed push_create job. Owner/Admin only, same as every other integration action. */
export const retryPushCreate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { jobId: string }) => data)
  .handler(async ({ data, context }) => {
    const { data: job, error } = await context.supabase
      .from("sync_jobs")
      .select("id, integration_connection_id, target_external_ids, trigger")
      .eq("id", data.jobId)
      .maybeSingle();
    if (error || !job) throw new Error("Sync job not found");
    const row = job as {
      integration_connection_id: string;
      target_external_ids: string[] | null;
      trigger: string;
    };
    if (row.trigger !== "push_create") throw new Error("This job is not a push to Asana");

    const { connection, membershipId } = await loadConnectionForAdmin(
      context.supabase as never,
      context.userId,
      row.integration_connection_id,
    );
    const projectId = (row.target_external_ids ?? [])[0];
    if (!projectId) throw new Error("This job has no project to retry");

    const { pushCreateProject } = await import("./asana/push.server");
    return await pushCreateProject({ projectId, connectionId: connection.id, membershipId });
  });
