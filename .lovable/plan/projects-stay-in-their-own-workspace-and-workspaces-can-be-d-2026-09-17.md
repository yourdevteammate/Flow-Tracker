# Projects stay in their own workspace, and workspaces can be deleted

Two changes: stop projects from appearing in workspaces they don't belong to, and let the owner delete a workspace while moving its projects and people somewhere else.

## 1. A project only shows in its own workspace

The All Projects page already filters by the workspace you're in, but a few other places still ask for "projects from the whole company", which is why the project you made in Main Workspace appears while you're in Third Workspace:

- The **Recent projects** list in the left sidebar.
- The **My Day** panel on Home.
- **My Tasks**, which lists tasks from every workspace.
- The **Finance** pages (Expenses, Invoices) and the task/timer search box, which quietly fall back to "all workspaces" when nothing is chosen.

All of these will be scoped to the workspace currently selected, and will refresh when you switch workspaces. Opening a project link that belongs to another workspace will switch you to that workspace instead of showing it out of context.

## 2. Deleting a workspace, with a transfer

Each workspace row in Settings → Workspaces gets a **Delete** action, visible to the owner only.

Choosing it opens a confirmation window that:

- Asks which workspace everything should move to (the list of your other workspaces; the last remaining workspace can never be deleted).
- Explains in plain words what moves: projects and their tasks, sections, comments and attachments, clients, teams, tracked time and timesheets, planner entries, time off, expenses, invoices, tags and people's access.
- Requires typing the workspace name to confirm.

After it runs, everything lives in the chosen workspace, people who only had access to the deleted one keep access through the target workspace, and you are switched to the target workspace. Nothing is lost — the workspace itself is the only thing removed.

## Technical notes

- New forward-only migration adding `public.delete_workspace(p_workspace_id uuid, p_target_workspace_id uuid)` — `SECURITY DEFINER`, `search_path = public`, `EXECUTE` revoked from `public`/`anon`. It verifies the caller is an active `owner` of the organization, that both workspaces belong to that same organization, that they differ, and that at least one workspace remains. It then re-points `workspace_id` on every table that carries one (`projects`, `tasks`, `project_sections`, `task_comments`, `task_attachments`, `tags`, `clients`, `teams`, `time_entries`, `active_timers`, `timesheets`, `planner_assignments`, `time_off_types`, `time_off_requests`, `expenses`, `expense_categories`, `invoices`, `integration_connections`, `sync_jobs`, `audit_logs`, `organization_invitations`, `organization_invitation_workspaces`), merges `workspace_memberships` and `workspace_settings` into the target without creating duplicates (`ON CONFLICT DO NOTHING` on the existing unique keys), then deletes the workspace row. No RLS policy is weakened and no schema is rebuilt.
- Frontend: `deleteWorkspace()` wrapper in `src/lib/settings/api.ts`; a `DeleteWorkspaceDialog` used from `WorkspacesPanel` in `src/routes/settings.tsx`; `organization-context.tsx` reloads workspaces and selects the target afterwards.
- Scoping fixes: pass `workspaceId` in `fetchProjects` calls in `src/components/app/nav/panel.tsx` and `src/components/app/my-day.tsx`; add `workspaceId` to `fetchTasks` filters and query keys in `src/routes/my-tasks.tsx`; replace the `?? "all"` fallbacks in `expenses.tsx`, `invoices.tsx` and `task-picker.tsx` with a disabled query until a workspace is known. Every affected React Query key includes the active workspace id.
- Verification: SQL checks that after a transfer no row anywhere still references the deleted workspace id; sign-in walkthrough switching workspaces to confirm each shows only its own projects; typecheck and build must pass.
