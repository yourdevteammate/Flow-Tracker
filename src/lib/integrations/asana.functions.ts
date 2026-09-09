import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Asana integration entry points for the browser. Everything that touches an
 * Asana token happens on the server; the client only ever sees ids and labels.
 */

export const CALLBACK_PATH = "/api/public/integrations/asana/callback";

function redirectUri(): string {
  const configured = process.env["ASANA_REDIRECT_URI"];
  if (configured) return configured;
  const request = getRequest();
  return new URL(CALLBACK_PATH, request.url).toString();
}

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
    const { authorizeUrl } = await import("./asana/client.server");
    const state = encodeState({
      organizationId: data.organizationId,
      workspaceId: data.workspaceId,
      membershipId,
      returnTo: "/integrations",
      issuedAt: Date.now(),
    });
    return { url: authorizeUrl(redirectUri(), state) };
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
    const { listWorkspaces, listProjects } = await import("./asana/client.server");
    const token = await getAccessToken(connection.id);
    const workspaces = await listWorkspaces(token);
    const selected =
      data.workspaceGid ?? (connection.config?.asanaWorkspaceGid as string | undefined) ?? workspaces[0]?.gid;
    const projects = selected ? await listProjects(token, selected) : [];
    return {
      workspaces,
      selectedWorkspaceGid: selected ?? null,
      projects: projects.map((p) => ({ gid: p.gid, name: p.name, archived: p.archived })),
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
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const { connection } = await loadConnectionForAdmin(
      context.supabase as never,
      context.userId,
      data.connectionId,
    );
    const { setConnectionState } = await import("./asana/sync.server");
    await setConnectionState(connection.id, "connected", {
      asanaWorkspaceGid: data.asanaWorkspaceGid,
      asanaWorkspaceName: data.asanaWorkspaceName ?? null,
      projectGids: data.projectGids.slice(0, 50),
      pushCompletion: !!data.pushCompletion,
    });
    return { ok: true };
  });

export const syncAsanaNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { connectionId: string }) => data)
  .handler(async ({ data, context }) => {
    const { connection, membershipId } = await loadConnectionForAdmin(
      context.supabase as never,
      context.userId,
      data.connectionId,
    );
    const { runAsanaSync } = await import("./asana/sync.server");
    return runAsanaSync(connection.id, membershipId);
  });
