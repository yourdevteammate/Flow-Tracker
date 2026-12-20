import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { webhookUrlError } from "./contract";

/**
 * In-house sync entry points for the browser. The signing secret is created
 * and kept on the server; it is returned once, when it is created.
 */
type Rls = { from: (t: string) => any };

async function requireOrgAdmin(supabase: Rls, organizationId: string, userId: string): Promise<string> {
  const { data, error } = await supabase.from("organization_memberships").select("id, role, status")
    .eq("organization_id", organizationId).eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || data.status !== "active" || !["owner", "admin"].includes(data.role)) {
    throw new Error("Only organization owners and admins can manage the sync");
  }
  return data.id as string;
}

async function requireMember(supabase: Rls, organizationId: string, userId: string) {
  const { data, error } = await supabase.from("organization_memberships").select("id, status")
    .eq("organization_id", organizationId).eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || data.status !== "active") throw new Error("Not a member of this organization");
}

async function loadInhouseConnection(supabase: Rls, userId: string, connectionId: string) {
  const { data, error } = await supabase.from("integration_connections")
    .select("id, organization_id, workspace_id, provider, status, config").eq("id", connectionId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || data.provider !== "inhouse") throw new Error("Sync connection not found");
  await requireOrgAdmin(supabase, data.organization_id, userId);
  return data as { id: string; organization_id: string; workspace_id: string; status: string; config: Record<string, unknown> | null };
}

const url = z.string().trim().max(500).refine((v) => webhookUrlError(v) === null, { message: "Enter a public https:// address" });

export const connectInhouseSync = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ organizationId: z.string().uuid(), workspaceId: z.string().uuid(), webhookUrl: url }).parse(d))
  .handler(async ({ data, context }) => {
    const membershipId = await requireOrgAdmin(context.supabase as never, data.organizationId, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { newSigningSecret } = await import("./deliver.server");
    const signingSecret = newSigningSecret();
    const { data: result, error } = await supabaseAdmin.rpc("service_connect_integration", {
      p_organization_id: data.organizationId, p_workspace_id: data.workspaceId, p_provider: "inhouse",
      p_membership_id: membershipId, p_config: { webhook_url: data.webhookUrl }, p_credentials: { signingSecret },
    } as never);
    if (error) throw new Error(error.message);
    return { connectionId: (result as unknown as { id: string }).id, signingSecret };
  });

export const updateInhouseWebhookUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ connectionId: z.string().uuid(), webhookUrl: url }).parse(d))
  .handler(async ({ data, context }) => {
    const connection = await loadInhouseConnection(context.supabase as never, context.userId, data.connectionId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("service_set_connection_state", {
      p_connection_id: connection.id, p_config: { webhook_url: data.webhookUrl },
    } as never);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const rotateInhouseSecret = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ connectionId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const connection = await loadInhouseConnection(context.supabase as never, context.userId, data.connectionId);
    if (connection.status !== "connected") throw new Error("Connect the sync first");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { newSigningSecret } = await import("./deliver.server");
    const signingSecret = newSigningSecret();
    const { error } = await supabaseAdmin.rpc("service_write_integration_credentials", {
      p_connection_id: connection.id, p_credentials: { signingSecret },
    } as never);
    if (error) throw new Error(error.message);
    return { signingSecret };
  });

/** Sends a signed `ping` so the owner can confirm their platform receives and verifies webhooks. */
export const sendInhouseTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ connectionId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const connection = await loadInhouseConnection(context.supabase as never, context.userId, data.connectionId);
    const webhookUrl = typeof connection.config?.["webhook_url"] === "string" ? (connection.config["webhook_url"] as string) : "";
    if (connection.status !== "connected" || webhookUrlError(webhookUrl)) return { ok: false, status: null, error: "Connect the sync first" };
    const { readCredentials } = await import("@/lib/integrations/asana/credentials.server");
    const { postSigned } = await import("./deliver.server");
    const secret = (await readCredentials(connection.id))["signingSecret"];
    if (typeof secret !== "string" || !secret) return { ok: false, status: null, error: "The signing secret is missing; create a new one" };
    const body = JSON.stringify({ event: "ping", source: "flowtracker", timestamp: new Date().toISOString() });
    const result = await postSigned(webhookUrl, secret, body, "ping", crypto.randomUUID());
    return { ok: result.ok, status: result.status, error: result.error };
  });

/** Sends this organization's waiting changes now. Any active member's edit may trigger it. */
export const flushInhouseSync = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ organizationId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await requireMember(context.supabase as never, data.organizationId, context.userId);
    const { deliverPending } = await import("./deliver.server");
    try {
      return await deliverPending({ organizationId: data.organizationId, limit: 15 });
    } catch (err) {
      console.error("[inhouse-sync] flush failed", err);
      return { claimed: 0, delivered: 0, failed: 0 };
    }
  });
