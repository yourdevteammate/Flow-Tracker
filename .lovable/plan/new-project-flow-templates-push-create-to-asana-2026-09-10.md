# New Project flow — templates + push-create to Asana

Give people three ways to start a project (blank, a built-in project-management structure, or a template library), and optionally mirror newly created projects into Asana when an admin has explicitly turned that on.

## 1. Templates

**New table `project_templates`**: name, description, `structure` (sections list plus optional sample tasks), `is_system` flag, owning organization (empty for built-in templates), creator, timestamps.

- Two built-in templates ship with the migration: **Blank** (one "To Do" section) and **Project Management** (Backlog / To Do / In Progress / Review / Done plus a handful of starter tasks).
- Built-in templates are readable by every organization and editable by none.
- Custom templates are visible only inside the organization that created them.

**New Project dialog** gets a first step with three choices: Blank, Project Management, and "Browse templates" (a searchable list of built-in plus the organization's own templates, with a preview of the sections and sample tasks). The existing fields (name, workspace, client, owner, dates, etc.) stay exactly as they are on the following step.

After the project is created, its sections and sample tasks are created through the existing project/section/task routines — nothing about how projects are made changes.

**Save as template**: on a project's settings, anyone allowed to create projects can save that project's current sections (and optionally its open tasks) as a new organization template. This is how the library grows without any code change. Invalid or stale pieces of a template are skipped rather than failing the creation.

## 2. Push-create into Asana

A new per-connection switch, **"Create new projects in Asana"**, off by default, alongside a picker for which Asana workspace and team receives them. Only owners and admins can see or change it, exactly like the rest of the Asana settings.

When it's on and the Asana connection is healthy, creating a project in Timeflow Pro also creates a matching project and its sections in Asana, and records the link so the project shows the same "Synced from Asana" style badge and external link as pulled projects.

Rules:
- If there is no connected Asana account, or the switch is off, nothing happens and nobody sees an error.
- If Asana refuses (error, rate limit, expired access), the Timeflow Pro project is still created and kept intact. The failure is recorded in the sync history as a failed "push create" entry with a **Retry** button on the Integrations page.
- If the project is created in Asana but some sections fail, the entry is recorded as partially failed; the local project is untouched.
- This only ever creates. Later renames or edits are not pushed, and nothing is ever deleted or archived in Asana — the existing no-delete guarantee is unchanged and re-tested.

## Technical notes

- Migration: `project_templates` (+ grants, RLS: `is_system` global read / no write; custom rows scoped to `organization_id` with create-project-level write), seed rows for the two system templates, and a `create_project_template_from_project` style security-definer routine for "save as template".
- Template application runs through existing `create_project`, `create_project_section`, `create_task` RPCs from a server function; no duplicated business logic.
- Connection config gains `pushNewProjects: boolean`, `pushTargetWorkspaceGid`, `pushTargetTeamGid` inside `integration_connections.config`, written only via the existing Owner/Admin `update_integration_config` RPC.
- New server-only `pushCreateProject` in `src/lib/integrations/asana/` using `asanaFetch` POST `/projects` and POST `/sections` (both pass the existing `assertOutboundCallAllowed` guard), then `service_upsert_external_mapping` for the project mapping. Exposed generically as an optional `pushCreateProject` capability on the `SyncProvider` interface so other providers can implement it later.
- Failure logging reuses `sync_jobs` with `trigger='push_create'`, direction `push`; retry re-runs the same server function.
- Push runs in a server function after the create RPC returns, wrapped so no exception can propagate into the creation path.

## Tests

- Each template path yields the expected sections/tasks.
- System templates readable everywhere and unwritable; custom templates invisible cross-organization.
- Push fires only when connection is active and the toggle is on; skipped silently otherwise.
- Simulated Asana failure: project still created, failed `sync_jobs` row written, retry works.
- Non-admin cannot flip the toggle or set the target workspace.
- Existing policy tests re-run to confirm no outbound delete path is added.
