# Fix: Asana sync jobs never run

## What's actually wrong

Your Asana connection, project selection and the queue are all fine. Pressing "Sync now" creates a sync job correctly — there is one sitting in the queue right now, created 17 Sep 19:45, still untouched.

The problem is that **nothing ever picks jobs up**. The sync work was moved into a background queue that is supposed to be woken by a scheduled call every minute. That scheduler was never set up on your database: the scheduling extensions (`pg_cron`, `pg_net`) are not installed, and no external scheduler is calling the worker. So every job stays "queued" forever, and the next press just says "A sync is already waiting to run".

## The fix

1. **Make "Sync now" actually sync.** After queuing the job, the same request drives the queue worker directly and waits for that connection's job to finish, then returns the outcome (items pulled, partial, or the error). The existing safety rules are untouched: one job per connection at a time, the same atomic claim, pull-only, no outbound deletes.
2. **Drain the queue whenever something touches the integration.** The Asana webhook receiver and the "Choose projects" save also kick the worker after enqueuing (still returning fast to Asana), so webhook-triggered changes no longer wait for a scheduler that doesn't exist.
3. **Self-healing on the Integrations page.** If the page finds a job stuck in `queued` or an abandoned `running` job, it triggers a worker run so nothing can wedge permanently. Stuck-job recovery already exists in the worker; it just needs to be reachable.
4. **Reconciliation schedule (optional, needs your OK).** For unattended hourly catch-up I'd enable `pg_cron` + `pg_net` on your Supabase project and schedule an hourly call to the existing reconciliation endpoint. If you'd rather not enable extensions, manual sync plus webhooks will cover normal use and this step is skipped.
5. **Clear the stuck job.** The job currently waiting gets processed by the first run after the fix, so your selected Asana projects import right away.

## Technical notes

- `syncAsanaNow` (`src/lib/integrations/asana.functions.ts`): after `enqueue_sync_job`, call `processQueue` from `queue.server.ts` server-side and report the resulting job status back to the UI; guard it with a time budget so the request can't hang, falling back to the existing "queued" response.
- `src/routes/api/public/integrations/asana/webhook.$connectionId.ts`: enqueue, respond 200, then run the worker (bounded) rather than relying on `/process`.
- `src/routes/integrations.tsx`: "Sync now" shows real progress and the finished result instead of only "Queued"; a stale-job check triggers a worker run on load.
- No schema change for steps 1–3. Step 4, if approved, is a forward migration enabling `pg_cron`/`pg_net` plus one hourly `cron.schedule` hitting `/api/public/integrations/asana/cron` with `ASANA_CRON_SECRET`.

## Verification

- Press "Sync now": the queued job moves to running and completes, and the selected Asana projects and their tasks appear in the workspace.
- Sync log shows the run with counts rather than an endless "queued" row.
- Re-running produces no duplicates (unchanged-hash skip still applies).
- Confirm no Asana delete/archive call exists on any path after the change.
