/**
 * Asana webhook lifecycle + signature verification.
 *
 * Registration is pure plumbing: it subscribes us to change events for a
 * project. It never touches project or task content, and unsubscribing removes
 * only our own subscription.
 */
import { createHmac, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { createWebhook, deleteWebhook, type AsanaWebhook } from "./client.server";
import { getAccessToken, setConnectionState, type AsanaConnectionConfig } from "./sync.server";
import { readCredentials } from "./credentials.server";

export const WEBHOOK_BASE_PATH = "/api/public/integrations/asana/webhook";

export function webhookTargetUrl(connectionId: string): string {
  const origin =
    process.env["ASANA_WEBHOOK_ORIGIN"] ??
    process.env["APP_PUBLIC_URL"] ??
    "https://time-weave-ops.lovable.app";
  return new URL(`${WEBHOOK_BASE_PATH}/${connectionId}`, origin).toString();
}

/** Constant-time HMAC-SHA256 check of the raw body against one stored secret. */
export function verifySignature(rawBody: string, signature: string, secret: string): boolean {
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(signature, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** True when the payload matches ANY secret currently stored for the connection. */
export async function verifyAgainstStoredSecrets(
  connectionId: string,
  rawBody: string,
  signature: string | null,
): Promise<boolean> {
  if (!signature) return false;
  const credentials = await readCredentials(connectionId);
  const secrets = credentials.webhookSecrets ?? [];
  return secrets.some((secret) => verifySignature(rawBody, signature, secret));
}

async function loadConfig(connectionId: string): Promise<AsanaConnectionConfig> {
  const { data, error } = await supabaseAdmin
    .from("integration_connections")
    .select("config")
    .eq("id", connectionId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return ((data as { config: AsanaConnectionConfig } | null)?.config ?? {}) as AsanaConnectionConfig;
}

/**
 * Brings Asana subscriptions in line with the selected projects: registers what
 * is missing, unsubscribes what is no longer selected. Failures are reported
 * but never abort the selection save — sync still works via the safety-net poll.
 */
export async function syncWebhookRegistrations(
  connectionId: string,
  projectGids: string[],
): Promise<{ registered: string[]; removed: string[]; errors: string[] }> {
  const config = await loadConfig(connectionId);
  const existing = { ...(config.asanaWebhookIds ?? {}) } as Record<string, string>;
  const token = await getAccessToken(connectionId);
  const target = webhookTargetUrl(connectionId);

  const registered: string[] = [];
  const removed: string[] = [];
  const errors: string[] = [];

  for (const gid of projectGids) {
    if (existing[gid]) continue;
    try {
      const hook: AsanaWebhook = await createWebhook(token, gid, target);
      existing[gid] = hook.gid;
      registered.push(gid);
    } catch (err) {
      errors.push(`${gid}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  for (const [gid, hookGid] of Object.entries(existing)) {
    if (projectGids.includes(gid)) continue;
    try {
      await deleteWebhook(token, hookGid);
    } catch (err) {
      errors.push(`${gid}: ${err instanceof Error ? err.message : String(err)}`);
    }
    delete existing[gid];
    removed.push(gid);
  }

  await setConnectionState(connectionId, "connected", {
    ...config,
    projectGids,
    asanaWebhookIds: existing,
  });

  return { registered, removed, errors };
}

/** Best-effort unsubscribe of every webhook for a connection (used on disconnect). */
export async function removeAllWebhooks(connectionId: string): Promise<void> {
  const config = await loadConfig(connectionId);
  const hooks = Object.values(config.asanaWebhookIds ?? {});
  if (!hooks.length) return;
  try {
    const token = await getAccessToken(connectionId);
    for (const hookGid of hooks) {
      try {
        await deleteWebhook(token, hookGid);
      } catch {
        /* subscription may already be gone */
      }
    }
  } catch {
    /* no usable token — Asana expires unreachable webhooks on its own */
  }
}
