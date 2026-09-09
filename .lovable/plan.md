# Stage 14 — Integration framework and sync engine (provider-agnostic)

Build the shared plumbing every future external tool (Asana, ClickUp, Jira, Linear, Monday, Trello, Notion) will plug into. No real provider calls — a built-in mock provider proves the pipeline works end to end.

## What already exists

- `integration_connections` (organization, workspace, provider, status `not_connected/connected/error/disconnected`, connected-by, last synced, metadata) with owner/admin-only write and read policies.
- `external_entity_mappings` (connection, entity type, internal id, external id/url, sync metadata, last synced) with the same protection.
- `projects` and `tasks` already carry `source_type`, `external_id`, `external_url`, `integration_connection_id`.

So Stage 14 adds what's missing: expiry status, credentials storage, a job log, conflicts, indexes/uniqueness, secure operations, the service layer, and the settings screen.

## Database work (new forward migrations only)

1. Extend `integration_status` with `expired`. Add `connected_at`, `config jsonb`, and `deleted_at` to `integration_connections`; keep `metadata` as-is.
2. New `integration_credentials` table holding the encrypted token blob, keyed to a connection. No grants to `anon` or `authenticated` at all — only `service_role` plus security-definer functions. Encryption via `pgsodium`/Vault if available on the project, otherwise an encrypted-column pattern keyed by a server-held secret; either way values are unreadable by any client query.
3. New `sync_jobs`: connection, direction (`pull`/`push`), status (`queued/running/succeeded/failed/partial`), started/completed, `items_processed`, `items_failed`, `error_message`. Workspace-scoped read for people with access to that workspace; writes only through server-side functions.
4. New `sync_conflicts`: connection, entity type, local id, external id, local/remote snapshots, resolution state, resolved by/at — for manual review instead of silent overwrite.
5. Constraints and indexes: unique `(integration_connection_id, entity_type, external_id)` and `(integration_connection_id, entity_type, internal_entity_id)` on mappings; indexes on `external_id`, `integration_connection_id`, `sync_jobs(integration_connection_id, started_at desc)`.
6. RLS mirroring existing tenant isolation: owner/admin write on connections, conflicts resolution and job creation; workspace members get read-only status/log visibility; no cross-tenant read anywhere.
7. Security-definer RPCs (all re-deriving the caller's org from `auth.uid()`, never trusting ids from the client): `create_integration_connection`, `update_integration_config`, `set_integration_credentials`, `disconnect_integration`, `start_sync_job`, `record_sync_progress`, `complete_sync_job`, `upsert_external_mapping`, `resolve_sync_conflict`.

Disconnect keeps synced projects/tasks: it marks the connection disconnected, leaves mappings intact for history, and flips affected projects/tasks back to native-editable so nothing is deleted.

## Sync engine service layer

`src/lib/integrations/` gains:

- `types.ts` — provider keys, connection/job/mapping/conflict shapes.
- `provider.ts` — the `SyncProvider` interface: `fetchRemoteChanges()`, `pushLocalChanges()`, `resolveConflict()`, plus metadata (key, label, capabilities).
- `registry.ts` — provider catalogue; real providers registered as "coming soon", mock provider registered as usable.
- `mock-provider.ts` — deterministic fake data implementing the full interface.
- `engine.ts` — runs a provider through a job: start job, pull changes, map entities, detect changes via `sync_hash`, apply last-write-wins, log conflicts, record partial progress, complete job.
- `api.ts` — typed client calls onto the RPCs above.

## Integrations settings screen

New `/integrations` route (nav entry gated on existing `integrations.manage`, read-only view for everyone else):

- Provider cards grid with status badge; real providers show "Coming soon", the mock provider offers Connect / Run sync / Disconnect.
- Connection detail: status, workspace, connected by, last synced, config summary. Credentials are never fetched or displayed.
- Sync log table: recent jobs with direction, status, counts, duration, error text; conflicts list with a resolve action.
- Projects and tasks show a "Synced from X" badge wherever `source_type` is external, using the existing external fields.

## Verification

Rolled-back SQL harness covering: cross-tenant read/write blocked on connections, mappings, jobs and conflicts; only owner/admin can create or disconnect; credentials unreadable by `authenticated`; duplicate `external_id` rejected; disconnect preserves synced projects/tasks as native; partial-failure job records progress. Plus a mock-provider round trip through the engine, then typecheck/build and route checks.

Ends with a written report of tables, migrations, policies, credential handling, and the mock round-trip result. Stops at Stage 14.
