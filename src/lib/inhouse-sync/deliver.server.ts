/**
 * Sends queued changes to the in-house platform's webhook.
 * The queue (public.sync_outbox) is filled by database triggers, so every way
 * of changing a synced project or task is covered. Each delivery is signed
 * with the connection's secret, which never leaves the server.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { readCredentials } from "@/lib/integrations/asana/credentials.server";
import { externalIdFromReply, retryDelaySeconds, signBody, webhookUrlError } from "./contract";

const TIMEOUT_MS = 10_000;

interface ClaimedDelivery {
  id: string;
  connection_id: string;
  attempts: number;
  event: string;
  webhook_url: string | null;
  connected: boolean;
  payload: Record<string, unknown> | null;
}

export interface PostResult { ok: boolean; status: number | null; error: string | null; reply: string }

export async function postSigned(url: string, secret: string, body: string, event: string, deliveryId: string): Promise<PostResult> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "FlowTracker-Sync/1",
        "X-Sync-Event": event,
        "X-Sync-Delivery": deliveryId,
        "X-Sync-Signature": await signBody(secret, body),
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const reply = (await response.text().catch(() => "")).slice(0, 20_000);
    if (response.status >= 200 && response.status < 300) return { ok: true, status: response.status, error: null, reply };
    return { ok: false, status: response.status, error: `Your platform answered ${response.status}`, reply };
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return { ok: false, status: null, error: timedOut ? "Your platform did not answer within 10 seconds" : "Could not reach your platform", reply: "" };
  }
}

async function finish(id: string, args: { ok: boolean; status: number | null; error: string | null; externalId?: string | null; retrySeconds?: number | null }) {
  const { error } = await supabaseAdmin.rpc("service_finish_sync_outbox", {
    p_id: id, p_ok: args.ok, p_status: args.status, p_error: args.error,
    p_external_id: args.externalId ?? null, p_retry_seconds: args.retrySeconds ?? null,
  } as never);
  if (error) console.error("[inhouse-sync] finish failed", error.message);
}

export interface DeliverResult { claimed: number; delivered: number; failed: number }

export async function deliverPending(options: { organizationId?: string; limit?: number } = {}): Promise<DeliverResult> {
  const { data, error } = await supabaseAdmin.rpc("service_claim_sync_outbox", {
    p_limit: options.limit ?? 10, p_organization_id: options.organizationId ?? null,
  } as never);
  if (error) throw new Error(error.message);
  const jobs = (data ?? []) as unknown as ClaimedDelivery[];
  const secrets = new Map<string, string | null>();
  let delivered = 0, failed = 0;

  for (const job of jobs) {
    if (!job.connected || !job.payload) {
      await finish(job.id, { ok: false, status: null, error: job.connected ? "The record no longer exists" : "Sync is disconnected" });
      failed += 1;
      continue;
    }
    if (!job.webhook_url || webhookUrlError(job.webhook_url)) {
      await finish(job.id, { ok: false, status: null, error: "The webhook address is missing or not allowed" });
      failed += 1;
      continue;
    }
    if (!secrets.has(job.connection_id)) {
      const creds = await readCredentials(job.connection_id).catch(() => ({}) as Record<string, unknown>);
      const secret = creds["signingSecret"];
      secrets.set(job.connection_id, typeof secret === "string" && secret ? secret : null);
    }
    const secret = secrets.get(job.connection_id);
    if (!secret) {
      await finish(job.id, { ok: false, status: null, error: "The signing secret is missing; create a new one" });
      failed += 1;
      continue;
    }

    const result = await postSigned(job.webhook_url, secret, JSON.stringify(job.payload), job.event, job.id);
    if (result.ok) {
      const entity = job.event.startsWith("task.") ? "task" : "project";
      await finish(job.id, { ok: true, status: result.status, error: null, externalId: externalIdFromReply(result.reply, entity) });
      delivered += 1;
    } else {
      await finish(job.id, { ok: false, status: result.status, error: result.error, retrySeconds: retryDelaySeconds(job.attempts, result.status) });
      failed += 1;
    }
  }
  return { claimed: jobs.length, delivered, failed };
}

export function newSigningSecret(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return "fts_" + Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}
