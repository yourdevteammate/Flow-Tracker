# Stage 7 — Production Project Management

Projects, Clients and basic Tasks move off browser demo data onto the real multi-tenant database, with Asana-style list/board views, project membership and ownership, private-project security, sections, archive/restore, personal favorites and full activity history.

## Database changes (new forward migrations only)

1. **New tables**
   - `project_favorites` — personal per-person favorites (membership + project, unique pair), with grants and RLS so a person only ever sees and edits their own rows.
   - Budget/billing columns on `projects`: billing method enum (non-billable, project rate, member rate, fixed fee), project rate, fixed fee, budget type (none/hours/money), budget limit, budget reset period, and the budget behaviour flags currently used by the list (includes expenses, visible to members, prevents tracking, threshold alerts). Rates stay readable only to people with financial access.
   - Optional per-project member rate on `project_members`.

2. **Secure database routines** (actor always derived server-side from the signed-in user, everything rolls back on failure)
   - `create_project` — validates workspace/team/client/owner all belong to the same organization and workspace, enforces creation permission (owner/admin/manager always; member only when the organization setting allows; guest never), creates the project, the owner membership row, selected members, the default sections To Do / In Progress / Completed, and the audit event.
   - `update_project`, `set_project_status`, `set_project_visibility`, `archive_project` / `restore_project` — organization and workspace stay immutable; external integration fields are not editable by normal users.
   - `change_project_owner` — new owner must be active and in the same organization/workspace, is added as a project member if missing, becomes project owner, previous owner drops to manager; a project can never end with no owner.
   - `add_project_members`, `remove_project_member`, `change_project_member_role` — project owner manages everyone, project manager manages ordinary members, ordinary members manage nobody; removing the owner is blocked.
   - `set_project_client`, `set_project_team` (extends the Stage 6 routine), `manage_project_sections` (create/rename/reorder).
   - Every routine writes the matching audit event: created, updated, status changed, visibility changed, owner changed, member added/removed/role changed, team changed, client changed, archived, restored, section created/updated/reordered.

3. **RLS review** — a new migration only if the review finds a gap. Confirm: workspace projects visible to workspace members; private projects visible only to owner/admin, permitted managers and explicit project members; team membership never grants private-project access; guests only see projects they are members of; cross-tenant team/client/owner references rejected; project visibility never exposes another person's time entries. No permissive policies added.

## Permissions

Add the capabilities `projects.view`, `projects.create`, `projects.manage`, `projects.archive`, `projects.manage_members`, `projects.change_visibility`, `projects.change_owner`, `projects.manage_sections`, `projects.view_activity` to the existing matrix, and contextual helpers `canViewProject`, `canManageProject`, `canManageProjectMembers`, `canChangeProjectOwner`, `canArchiveProject` that combine organization role, project role and the member-creation setting. Components ask for capabilities only — no scattered role checks. Project role never affects organization role.

## Projects list (`/projects`)

Server-side filtering, sorting and pagination against the database, with tenant-aware query keys that clear when the organization or workspace changes.

- **List view** (default): Favorite, Project, Status, Team, Client, Owner, Members, Start, Due, Progress, Visibility, Source, Actions.
- **Board view**: cards grouped by status.
- Search; filters for status, team, client, owner, visibility, source, favorites, archived, my projects; grouping by status/team/client/owner/visibility; sorting by name, created, updated, start, due, status.
- Progress is real: completed tasks ÷ total tasks. Overdue styling when the due date has passed and the project is neither completed nor archived.
- **New Project** dialog: name, description, workspace (defaults to active), team, client, owner (defaults to current user), members, visibility (workspace), status (active), start/due date, colour, estimated hours. Due date must not precede start date.

## Project detail (`/projects/:id`)

Header with name, status, visibility, team, client, owner, members, dates, favorite toggle and actions. Tabs:

- **Overview** — description, key facts, task counts, progress, upcoming deadlines, recent activity.
- **Tasks** — real tasks in list and board form: name, status, assignees, due date, estimate. No subtasks, attachments, comment threads, dependencies or custom fields (Stage 8).
- **Members** — avatar, name, email, organization role, project role, teams, status; add existing workspace people, change project role, remove. No organization invitations here; instead a pointer to Team > Members.
- **Activity** — audit history for the project.
- **Settings** — name, description, status, visibility, team, client, owner, dates, estimated hours, colour/icon, budget and billing; archive/restore. Moving between workspaces is not offered.

Archiving never deletes: tasks, sections, members, time, comments, activity and integration mappings are preserved, and archived projects are hidden from normal lists and pickers but reachable via the Archived filter. Completed and archived stay distinct.

## Clients

The Clients page moves to the real database (list, create, edit, archive) so the project client picker and client filters use real data throughout, scoped by existing tenant rules.

## Testing

A temporary rollback-only database harness covering the 20 required checks: creation permission by role, creator becomes project owner, cross-tenant team/client/owner rejection, workspace vs private visibility, membership granting access, guest scope, member-as-project-owner without organization escalation, owner change safety, cross-functional membership, private team projects staying private, archive preservation and restore, personal favorites, organization switching clearing data, project visibility never exposing others' time, and no permissive RLS workaround. Plus typecheck, production build and route checks.

## Out of scope

Stripe, Asana/ClickUp integrations, the advanced task system (Stage 8), custom fields, workspace transfer, hard delete.
