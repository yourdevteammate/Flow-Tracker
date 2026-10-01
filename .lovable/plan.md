# Keep Asana-imported work forever, even if Asana goes away

## What already holds
- Imported projects and tasks are real Flowtracker records. Removing the Asana connection only clears their "linked to Asana" marker; it does not delete them. Logged time, assignees, comments and invoices stay attached.
- Nothing is ever deleted in Asana from here.

## Gaps to close
1. **Losing Asana must not change anything here.** Today, if Asana disappears, a sync could see projects or tasks as "gone" and archive projects or cancel tasks. A deleted account, revoked access, or missing workspace will now stop the sync without touching your data. The connection shows "Asana unavailable".
2. **Safety check before any bulk change.** If one sync would archive or cancel a lot at once (for example more than 20% of a project's tasks, or a whole project), it is skipped and noted in the sync log instead.
3. **"Keep everything and disconnect" button.** On the Integrations page, owners can turn imported items into ordinary Flowtracker projects and tasks. The "Synced from Asana" badge goes away and editing is unrestricted. This also runs automatically when the connection is removed.
4. **Data stays intact everywhere else.** Workspace delete/transfer and connection removal never cascade into projects, tasks, sections, time entries, comments or tags. This will be checked against the database rules.

## Verification
- Simulate a revoked or deleted Asana account (invalid token, plus 404 on every project), then run a sync. Expect no archived projects, no cancelled tasks, and the connection marked unavailable.
- Disconnect a test connection and confirm the counts for projects, tasks, sections, time and assignees are the same before and after.
- Re-check that no Asana delete call can happen and workspace separation still holds.

## Technical details
- `sync.server.ts`: treat 401/403/404 at the workspace or project level as `source_unavailable`. Abort before the archive/cancel passes (including the vanished-task cancel at around line 371). Set the connection status to `error` and record the reason in `config.lastError`.
- Mass-change guard: before applying archives/cancels, compute their ratio per project and skip them above the threshold, recording a sync_conflict entry.
- New owner-only SECURITY DEFINER RPC `detach_integration_connection(connection_id)`: sets `integration_connection_id = null` and `source_type = 'internal'` on projects and tasks while keeping `external_id`/`external_url` as history, then marks the connection disconnected. `disconnect_integration` calls it.
- Forward-only migration, with RLS unchanged. Audit the FKs: projects and tasks already use `ON DELETE SET NULL`; sync tables cascade only their own logs and mappings.
