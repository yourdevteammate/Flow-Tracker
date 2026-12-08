import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  authorizeAppUserOAuth,
  callAsAppUser,
  disconnectAppUser,
  exchangeAppUserOAuthCode,
} from "@/integrations/lovable/appUserConnector";
import { deleteConnectionForUser, getConnectionForUser, saveConnectionKeyForUser } from "@/lib/appUserConnections.server";
import { GATEWAY_BASE_URL, GMAIL_CONNECTOR_ID, GMAIL_SCOPES } from "./constants";

export const startGmailConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const clientKey = process.env["GOOGLE_MAIL_APP_USER_CONNECTOR_CLIENT_API_KEY"];
    if (!clientKey) throw new Error("Gmail connection is not set up for this app yet");
    const request = getRequest();
    if (!request) throw new Error("OAuth must start from an app request.");
    const url = new URL(request.url);
    const sandboxHost = url.hostname === "localhost" ? request.headers.get("x-forwarded-host") : null;
    const returnUrl = new URL("/api/oauth/google/return", sandboxHost ? `https://${sandboxHost}` : url.origin).toString();
    const { authorizationUrl } = await authorizeAppUserOAuth({
      gatewayBaseUrl: GATEWAY_BASE_URL,
      connectorId: GMAIL_CONNECTOR_ID,
      appUserId: context.userId,
      clientAPIKey: clientKey,
      returnUrl,
      credentialsConfiguration: { scopes: GMAIL_SCOPES },
    });
    return { authorizationUrl };
  });

export const completeGmailConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ code: z.string().min(1).max(4000) }).parse(input))
  .handler(async ({ data, context }) => {
    const { connectionAPIKey, connectorId } = await exchangeAppUserOAuthCode(GATEWAY_BASE_URL, data.code);
    if (connectorId !== GMAIL_CONNECTOR_ID) throw new Error("OAuth completion returned the wrong connector");
    let accountEmail: string | null = null;
    const res = await callAsAppUser({
      gatewayBaseUrl: GATEWAY_BASE_URL, connectionAPIKey, connectorId, path: "/gmail/v1/users/me/profile",
    });
    if (res.ok) accountEmail = ((await res.json()) as { emailAddress?: string }).emailAddress ?? null;
    await saveConnectionKeyForUser(context.userId, connectorId, connectionAPIKey, accountEmail);
    return { ok: true, accountEmail };
  });

export const getGmailStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const conn = await getConnectionForUser(context.userId, GMAIL_CONNECTOR_ID);
    return {
      configured: Boolean(process.env["GOOGLE_MAIL_APP_USER_CONNECTOR_CLIENT_API_KEY"]),
      connected: Boolean(conn),
      reconnectRequired: conn?.reconnectRequired ?? false,
      accountEmail: conn?.accountEmail ?? null,
    };
  });

export const disconnectGmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const conn = await getConnectionForUser(context.userId, GMAIL_CONNECTOR_ID);
    if (conn) {
      try {
        await disconnectAppUser({ gatewayBaseUrl: GATEWAY_BASE_URL, connectionAPIKey: conn.key, connectorId: GMAIL_CONNECTOR_ID });
      } catch (err) {
        console.error("Gmail disconnect at gateway failed", err);
      }
      await deleteConnectionForUser(context.userId, GMAIL_CONNECTOR_ID);
    }
    return { ok: true };
  });

/** "Check now" on a project: reads the project owner's Gmail. Only reviewers may trigger it. */
export const checkProjectClientEmails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ projectId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: allowed, error } = await context.supabase.rpc("can_review_client_requirements", { p_project_id: data.projectId });
    if (error) throw new Error(error.message);
    if (!allowed) throw new Error("Only the project owner can check client emails");
    const { projectOwnerUserId, syncClientEmailsForUser } = await import("@/lib/client-requirements/sync.server");
    const ownerId = await projectOwnerUserId(data.projectId);
    if (!ownerId) return { status: "not_connected" as const, processed: 0, created: 0 };
    return syncClientEmailsForUser(ownerId, data.projectId);
  });
