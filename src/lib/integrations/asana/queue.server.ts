/**
 * Background sync queue for Asana.
 *
 * Nothing syncs inline any more: webhooks, the schedule and the "Sync now"
 * button all just enqueue a job. A worker run claims a bounded batch — at most
 * one job per connection, never one whose connection is already running — and
 * processes it. Every safeguard from the sync engine (pull-only, tenant
 * scoping, conflict logging) still applies because the worker calls the same
 * engine.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { AsanaAuthError } from "./client.server";
import { runAsanaSync, setConnectionState } from "./sync.server";

/** Hard bound on work per worker run. */
export const MAX_JOBS_PER_RUN = 5;
/** A job stuck in `running` longer than this is assumed abandoned. */
const STALE_AFTER = "10 minutes";
/** Give up on a job after this many attempts. */
const MAX_ATTEMPTS = 5;

export interface ClaimedJob {
  id: string;
  integration_connection_id: string;
  trigger: string;
  attempts: number;
  triggered_by_membership_id: string | null;
  target_external_ids: string[] | null;
}

export async function enqueueJob(
  connectionId: string,
  trigger: "manual" | "scheduled" | "webhook",
  targetIds: string[] = [],
  membershipId: string | null = null,
): Promise<string> {
  const { data, error } = await supabaseAdmin.rpc("service_enqueue_sync_job", {
    p_connection_id: connectionId,
    p_trigger: trigger,
    p_target_ids: targetIds,
    p_membership_id: membershipId,
  } as never);
  if (error) throw new Error(error.message);
  return (data as unknown as { id: string }).id;
}

/** Coalesces: skips the enqueue when this connection already has work waiting. */
export async function enqueueJobIfIdle(
  connectionId: string,
  trigger: "manual" | "scheduled" | "webhook",
  targetIds: string[] = [],
): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from("sync_jobs")
    .select("id")
    .eq("integration_connection_id", connectionId)
    .eq("status", "queued")
    .limit(1);
  if (error) throw new Error(error.message);
  if ((data ?? []).length) return null;
  return enqueueJob(connectionId, trigger, targetIds);
}

function retryDelaySeconds(attempts: number, message: string): number {
  if (/429|rate limit/i.test(message)) return Math.min(60 * 2 ** Math.max(attempts - 1, 0), 900);
  return Math.min(30 * 2 ** Math.max(attempts - 1, 0), 600);
}

export interface WorkerResult {
  recovered: number;
  claimed: number;
  results: Array<{ jobId: string; connectionId: string; status: string; error?: string }>;
}

export async function processQueue(limit = MAX_JOBS_PER_RUN): Promise<WorkerResult> {
  const { data: recoveredData } = await supabaseAdmin.rpc("service_requeue_stale_sync_jobs", {
    p_max_age: STALE_AFTER,
  } as never);
  const recovered = Number(recoveredData ?? 0);

  const { data, error } = await supabaseAdmin.rpc("service_claim_sync_jobs", {
    p_limit: Math.min(limit, MAX_JOBS_PER_RUN),
  } as never);
  if (error) throw new Error(error.message);
  const jobs = (data ?? []) as unknown as ClaimedJob[];

  const results: WorkerResult["results"] = [];

  for (const job of jobs) {
    const connectionId = job.integration_connection_id;
    try {
      const result = await runAsanaSync(connectionId, job.triggered_by_membership_id, job.id);
      results.push({ jobId: job.id, connectionId, status: result.status });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const transient = !(err instanceof AsanaAuthError) && job.attempts < MAX_ATTEMPTS;

      if (transient) {
        await supabaseAdmin.rpc("service_requeue_sync_job", {
          p_job_id: job.id,
          p_delay_seconds: retryDelaySeconds(job.attempts, message),
          p_reason: message,
        } as never);
        results.push({ jobId: job.id, connectionId, status: "requeued", error: message });
        continue;
      }

      await supabaseAdmin.rpc("service_complete_sync_job", {
        p_job_id: job.id,
        p_status: "failed",
        p_error_message: message,
      } as never);
      if (err instanceof AsanaAuthError) await setConnectionState(connectionId, "expired");
      results.push({ jobId: job.id, connectionId, status: "failed", error: message });
    }
  }

  return { recovered, claimed: jobs.length, results };
}
