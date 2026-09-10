# Async Asana Sync — Webhooks + Background Queue

Sync stops running inside the request. Asana events and the "Sync now" button both just add a job to a queue; a scheduled worker does the actual pull; the Integrations page updates live as jobs move through queued → in progress → done.

One deviation from the brief: this app's backend is TanStack server routes, not Supabase Edge Functions. The webhook receiver and queue worker are built as public server routes (the platform-correct equivalent) — behaviour, security and scheduling are exactly as specified.

## 1. Database (new forward migration)

- `sync_jobs` gains: `trigger` (`manual` | `scheduled` | `webhook`, default `manual`), `processing_started_at`, `target_external_ids` (text[]), `attempts`.
- Index on `(integration_connection_id, status, created_at)` for the queue pick.
- `integration_connections.config` gains `asanaWebhookIds` (project gid → webhook gid). The webhook **secret** is not stored in config — it goes into the existing Vault credential blob per connection (`webhookSecrets` keyed by project gid), reusing `service_read/write_integration_credentials`.
- New service-role-only SECURITY DEFINER functions:
  - `service_enqueue_sync_job(connection, trigger, target_ids, membership)` — used by the webhook receiver and cron.
  - `service_claim_next_sync_job()` — atomic `FOR UPDATE SKIP LOCKED` claim that skips any connection already holding an `in_progress` job, sets `processing_started_at`.
  - `service_requeue_stale_sync_jobs(max_age)` — resets jobs stuck in progress past ~10 minutes.
  - `service_requeue_job(job, delay_reason)` — used for Asana 429 backoff.
- An authenticated `enqueue_sync_job(...)` RPC for the manual button, guarded by the existing Owner/Admin membership check.
- `sync_jobs` added to the Realtime publication with `REPLICA IDENTITY FULL`; existing workspace/org-scoped read policies stay as-is, so Realtime only delivers rows the user can already read.

## 2. Webhook registration and handshake

- After a workspace/project selection is saved, the server registers an Asana webhook per selected project pointing at `/api/public/integrations/asana/webhook/{connectionId}`.
- Asana's handshake sends `X-Hook-Secret`; the receiver echoes it back and stores it in the connection's Vault credentials before the webhook becomes active.
- Deselecting a project or disconnecting removes the webhook registration through Asana's webhook-management endpoint. This is webhook lifecycle only and touches no project or task in Asana; the outbound guard's allow-list is extended for exactly these webhook endpoints and nothing else.
- Reconnect or secret rotation re-runs the handshake and overwrites the stored secret.

## 3. Webhook receiver

`src/routes/api/public/integrations/asana/webhook.$connectionId.ts`

- Reads the raw body, computes HMAC-SHA256 with the stored per-connection secret, compares in constant time against `X-Hook-Signature`. Failure → 401 with no database write of any kind.
- Connection/org/workspace identity comes from the connection row resolved by the URL id **and** validated by the matching secret — never from payload contents.
- On success: one `service_enqueue_sync_job(..., trigger='webhook', target_external_ids=<changed resource gids>)` call and an immediate 200. No sync work inline.

## 4. Queue processor

`src/routes/api/public/integrations/asana/process.ts`, called every minute by pg_cron via `pg_net` with the existing `ASANA_CRON_SECRET`.

- Sweeps stale in-progress jobs, then claims a bounded number of jobs (max 5 per run, one per connection) via `service_claim_next_sync_job`.
- Runs the existing `runAsanaSync` logic, refactored to accept an optional set of target project/task gids so webhook jobs pull only what changed; manual and scheduled jobs pull the full selection.
- Existing `sync_hash` comparison already makes duplicate events no-ops.
- Asana 429 → job re-queued with an incremented attempt count and a backoff delay rather than marked failed; attempts are capped, after which the job fails with the error text.
- `402`/`403`-style auth failures flip the connection to `expired`/`error` as today.
- All work goes through the existing pull-only path and the `assertOutboundCallAllowed` guard plus the destructive-method proxy — unchanged, with no new exceptions.

## 5. Reconciliation poll

The existing hourly cron route becomes a low-frequency (every 4 hours) enqueuer: it inserts one `trigger='scheduled'` job per connected Asana connection and returns. It never syncs inline.

## 6. Frontend

- "Sync now" calls the enqueue RPC and returns immediately; the button shows a "Queued" state instead of a blocking spinner.
- The Integrations page subscribes to `sync_jobs` over Supabase Realtime, filtered to the active connection, inside a `useEffect` with proper channel cleanup. The sync log and status chips update live; the existing polling/refetch on that page is removed.
- Sync log rows gain a trigger label (Manual / Scheduled / Webhook) and a queued state.

## 7. Verification

- Tampered and missing signatures rejected with zero `sync_jobs` rows created.
- Two concurrent claims against one connection: only one job goes in progress.
- Manual sync returns instantly; the job row transitions live over Realtime.
- A simulated missed webhook (change made with delivery suppressed) is picked up by the reconciliation job.
- Repeat of the delete-prohibition audit: no DELETE call to any Asana task/project endpoint on any path, including the new webhook-registration code.
- Tenant isolation and Owner/Admin-only connection management re-checked against the new RPCs.

## Final report

Will cover the registration/handshake flow, cron interval and locking mechanism, the Realtime channel and filter used, and confirmation of zero regressions to delete-prohibition, tenant isolation, and role permissions.
