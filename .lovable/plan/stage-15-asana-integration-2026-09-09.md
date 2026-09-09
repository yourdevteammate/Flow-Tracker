# Stage 15 — Asana integration

Chronoly gets its first real outside connection. Everything runs on the framework built in Stage 14: the same connections, sync history, item links and conflict list. No Asana-only tables.

## What you'll be able to do

1. On the Integrations page, press **Connect Asana**. You are sent to Asana, approve access, and come back connected. Only owners and admins can do this.
2. Pick which Asana workspace and which projects to bring in.
3. Press **Sync now** to import those projects and their tasks into Chronoly, and to pick up later changes.
4. An hourly automatic refresh keeps things current between manual syncs.
5. Optionally switch on **Send completions back to Asana** per connection: ticking a synced task complete (or reopening it) updates Asana. Nothing else is ever written back.
6. Imported items show "Synced from Asana" and link out to the original.

## Behaviour rules

- Deleted or archived in Asana: the Chronoly project/task is archived, never deleted, so logged time stays attached and valid.
- Both sides changed since the last sync: newest change wins and the older one is written to the conflict list for review — nothing is silently dropped.
- Asana rate limits: the sync waits and retries, records how far it got, and finishes as "partial" instead of failing outright.
- Sign-in expires and can't be renewed: the connection shows an **Attention needed** state with a Reconnect button, and syncing stops until it's fixed.
- Disconnect: everything already imported stays as ordinary Chronoly records you can edit.
- Imported items obey the same private-project and time-privacy rules as anything else.

## What you need to provide

An Asana developer app (Asana → My Apps → Create new app), with the redirect URL set to:

`https://time-weave-ops.lovable.app/api/public/integrations/asana/callback`

Then I'll ask you to save its **client ID** and **client secret** in the secure secret store. I'll also generate a private key used to protect the hourly refresh endpoint.

## Technical detail

**OAuth**: authorization-code flow. Start is a server function (owner/admin only) that builds the Asana consent URL with a signed, short-lived `state` carrying organization + workspace + membership. Callback is a public server route `src/routes/api/public/integrations/asana/callback.ts` that verifies `state`, exchanges the code server-side using `ASANA_CLIENT_ID`/`ASANA_CLIENT_SECRET`, then creates/updates the `integration_connections` row (`provider='asana'`) and stores access token, refresh token and expiry through the Stage 14 Vault RPC. Tokens are never returned to the browser and never sit in a plain column.

**Server-side reads of credentials**: a new `private` SECURITY DEFINER function readable only by `service_role`, called from server functions via the admin client. Browser code has no path to token values.

**Refresh**: before each Asana call, refresh if the access token expires within 60s; on refresh failure set connection `status='expired'` (or `error`) with the reason in `config`, surfaced in the UI.

**Provider implementation**: `src/lib/integrations/asana/*` implementing the existing `SyncProvider` interface — `fetchRemoteChanges` (projects + tasks via `/projects/{gid}`, `/tasks?project=…&opt_fields=…&modified_since=…`), `pushLocalChanges` (only `completed` on tasks, gated by `config.pushCompletions`), `resolveConflict` (`lastWriteWins`). `syncHash` is a stable hash of name/notes/completed/due/parent. Because Asana calls must be server-side, the provider is driven by server functions in `src/lib/integrations/asana.functions.ts` (`startAsanaOAuth`, `listAsanaWorkspaces`, `listAsanaProjects`, `saveAsanaSelection`, `runAsanaSync`, `setPushEnabled`), each protected by `requireSupabaseAuth` plus an owner/admin check; the browser only calls these.

**Selection storage**: `integration_connections.config` jsonb — `{ asanaWorkspaceGid, projectGids: [], pushCompletions: bool, lastError }`. No new columns unless a webhook id is added later.

**Sync engine reuse**: pulls go through the Stage 14 job lifecycle (`start_sync_job` → `record_sync_progress` → `complete_sync_job`), mappings through `upsert_external_mapping`, conflicts through `record_sync_conflict`. Rows land as `source_type='asana'` with `external_id`, `external_url`, `integration_connection_id`. Re-sync compares `sync_hash` and skips unchanged items, so nothing duplicates. Archive-on-upstream-delete uses existing archive RPCs; nothing hard-deletes.

**Hourly refresh**: public route `src/routes/api/public/integrations/asana/cron.ts`, authenticated by a generated `ASANA_CRON_SECRET` header, which syncs every connected Asana connection. This project's Supabase is user-managed, so the schedule itself is driven by an external scheduler pointed at that URL (I'll give you the exact URL and header); the manual button works regardless.

**UI**: extends the existing Integrations page and its sync-activity/conflict tabs — connect/reconnect, workspace + project picker dialog, push toggle, per-connection status. No new UI pattern.

**Migration**: one forward migration adding the service-role-only credential read function and, if needed, a narrow status/error helper. Stage 14 tables and RLS are otherwise untouched.

**Tests** (rolled-back SQL harness plus server-function checks): tokens unreadable by signed-in users; only owner/admin can connect, select projects, toggle push; pull creates correct external fields and mappings; re-sync updates without duplicating; cross-tenant isolation on Asana-sourced rows; private-project and time-visibility rules still enforced; refresh failure surfaces as a visible error state.
