# Project Updates with live feed, inbound endpoint and Mimas IDs

## What exists today (checked)
- No project-updates table and no `mimas_id` column exist.
- Access helpers exist: `private.can_view_project`, `private.can_manage_project`, `private.has_org_role`, `private.can_access_workspace`.
- Realtime is enabled only for `sync_jobs`.
- Client health appears in `project-health-badge.tsx` and `client-health-summary.tsx`, on the project list, the project page and the dashboard.
- Public endpoints already live under `src/routes/api/public/` (Asana callback and cron).

## User experience
- **Project page → Updates tab**: a newest-first timeline showing author, time, optional health tag (On track / At risk / Blocked) and an "External" label when the update came from another system. A composer at the top for people allowed to post.
- **Dashboard → Recent updates**: the latest 20 updates across projects the viewer can see, each linking to its project.
- **Client health cards**: show the latest update's first line, its tag and how long ago it was posted.
- **Live**: new updates appear on all three places without a page reload.
- **Settings → Integrations → Inbound updates** (Owner only): create, rotate or revoke the workspace API key. The full key is shown once when created; after that only its last 4 characters show. Also shows the endpoint URL and recent failures.
- **Unmatched updates queue** (Owner/Manager): updates whose project could not be matched. Each can be assigned to a project, which publishes it to the timeline, or dismissed. A count badge sits next to the dashboard feed.
- **Mimas ID**: an optional text field in client settings and project settings only.

## Who can do what
- **Read updates**: anyone who can view the project (`can_view_project`), workspace-scoped.
- **Post**: project members, plus Owner/Manager on any project in their workspace. Authors can edit or delete their own manual updates; Owner/Manager can delete any update.
- **External updates**: written only by the server endpoint and never editable in the app.
- **Unmatched queue**: readable and actionable by Owner/Manager of that workspace only.
- **API keys**: Owner only, and only a hash is stored. No secret ever reaches the browser.

## Endpoint contract
`POST /api/public/project-updates`
Headers: `Authorization: Bearer <workspace key>`, `Content-Type: application/json`.

Request body:
```text
{
  "external_id":  string, 1-200, required   (idempotency key per workspace)
  "project":      { "id": uuid } | { "name": string } | { "mimas_id": string }   required, exactly one
  "author_name":  string, 1-120, required
  "body":         string, 1-10000, required
  "tag":          "on_track" | "at_risk" | "blocked" | null, optional
  "occurred_at":  ISO-8601 timestamp, optional (defaults to receive time; future >5 min rejected)
  "source_system": string, 1-60, optional (e.g. "jill-dashboard")
  "extra":        object, optional, max 16 KB (stored untouched for a later adapter)
}
```
Name matching is exact and case-insensitive among non-deleted projects in the key's workspace. If several projects share the name, the update goes to the unmatched queue.

Responses (JSON):
```text
201 { "status": "created",   "update_id": uuid }                   matched, new
202 { "status": "unmatched", "unmatched_id": uuid, "reason": "..." } stored for review
200 { "status": "duplicate", "update_id"|"unmatched_id": uuid }      same external_id seen before (nothing changes)
400 { "error": "invalid_payload", "details": [{ "field", "message" }] }
401 { "error": "unauthorized" }       missing, unknown or revoked key
413 { "error": "payload_too_large" }  body > 64 KB
429 { "error": "rate_limited" }       > 120 requests/minute per key
500 { "error": "internal_error" }
```
The endpoint never returns project data beyond the IDs above.

## Build order
1. **Migration**:
   - `project_updates`: project, workspace, organization, author membership (manual), author name (external), body, tag, source manual/external, `external_id`, source system, `occurred_at`, timestamps. Unique (workspace, external_id) when not null; index on (project, occurred_at desc).
   - `project_update_inbox`: unmatched payloads with the original raw JSON, external_id unique per workspace, reason, status pending/assigned/dismissed, resolved by and at.
   - `workspace_api_keys`: workspace, purpose 'project_updates', sha256 hash, last 4 characters, created by, `revoked_at`, `last_used_at`.
   - `integration_inbound_log`: workspace (nullable), status code, error code, external_id, time. No payload bodies and no keys are stored.
   - `mimas_id text` on `clients` and `projects`, unique per workspace when set.
   - Grants, RLS as described above, and `project_updates` added to the realtime publication.
2. **RPCs**:
   - `post_project_update`, `edit_project_update`, `delete_project_update`
   - `create_workspace_api_key` (returns the plaintext once) and `revoke_workspace_api_key` (Owner)
   - `assign_unmatched_update` and `dismiss_unmatched_update` (Owner/Manager)
   - service-only `service_ingest_project_update` (key hash lookup, match, idempotent insert, log)
3. **Endpoint**: a server route that validates with Zod, hashes the bearer key, calls the ingest RPC with the service role, maps results to the contract and logs failures.
4. **UI**:
   - updates timeline and composer on the project page
   - dashboard feed with live subscription and unmatched badge
   - latest update on health cards
   - unmatched queue page
   - API key management in settings
   - Mimas ID fields in client and project settings
5. **Tests**: payload validation, tag and timestamp rules, match resolution (id / name / ambiguous name / mimas_id), duplicate handling, plus a database check that a non-member cannot read or post.

## Technical details
- **Server route instead of an edge function**: this stack runs server logic as server routes, so the endpoint is `/api/public/project-updates` on the app's domain. It is equally server-only; the key check happens in the handler.
- **Keys**: generated server-side as 32 random bytes in the format `ftk_<base62>`. Only sha256 is stored, and comparison is by hash lookup. Rotating creates a new key and revokes the old one after confirmation. Several active keys are allowed during a changeover.
- **Idempotency**: the external_id is checked across both `project_updates` and the inbox, so a retry after an unmatched update was assigned still returns `duplicate`.
- **Adapter readiness**: the raw payload is stored in `extra` / the inbox's raw JSON and `source_system` is recorded. A future mapping adapter can transform Jill's real shape into this contract before validation, with no schema change.
- **Realtime**: subscribed inside effects with unique channel names and cleanup. Rows reach a subscriber only if RLS allows that user to read them.
- **Health cards**: the latest update is read with a separate query, so the `project_health` RPC stays unchanged.

## Optional ideas
- Notify the project lead by email when an update tagged "blocked" arrives.
