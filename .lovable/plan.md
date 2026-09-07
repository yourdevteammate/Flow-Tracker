# Stage 8 — Production Task Management

Turn tasks into a real Asana-style engine inside Projects, ready for the timer in Stage 9. Projects, Clients, roles and tenant isolation stay as they are.

## What you'll be able to do

- Open a project's Tasks tab and work in a **List** or **Board** view.
- Add a task with title, description, section, status, priority, several assignees, start/due dates, estimate and tags.
- Click any task to open a **Task Details** panel: edit fields, complete/reopen, add subtasks, comments, attachments, tags, and "blocked by / blocking" links, plus a history of what changed.
- Drag tasks between board columns (sections) and reorder them; the new place is saved.
- Search, filter (status, priority, assignee, section, due date, tags, my tasks) sort and group the list.
- Manage sections: create, rename, reorder, and remove safely (tasks get moved, never orphaned).
- A new **My Tasks** page showing only what you're assigned, with Today / Upcoming / Overdue / Completed / project / priority filters.

## Database work (new forward migrations only)

1. **Task engine migration**
   - New `task_attachments` table (organization, workspace, task, uploader membership, file name, storage path, mime type, size, timestamps, soft delete) with grants + RLS tied to task visibility.
   - Private Storage bucket `task-attachments` (never public) with storage policies keyed on the tenant/task path; downloads via signed URLs only.
   - Indexes for task lists: `(project_id, section_id, position)`, `(project_id, status)`, assignee lookups, comments/attachments by task.
   - Guard triggers: no self parent, no circular parent chain, subtask must live in the same project; section must belong to the task's project; dependency both sides same workspace and not self/duplicate; tag same workspace; comment author must be the caller's membership; `completed_at` set/cleared automatically from status; `source_type`/`external_*`/`integration_connection_id` locked to `internal` for normal users.

2. **Task RPC migration** (SECURITY DEFINER, actor derived from `auth.uid()`, audit written server-side)
   - `create_task`, `update_task`, `set_task_status`, `set_task_assignees`, `move_task` (section + position, used by drag/drop), `reorder_tasks`, `delete_task` (soft), `create_subtask`.
   - `add_task_tag` / `remove_task_tag`, `add_task_dependency` / `remove_task_dependency`.
   - `add_task_comment`, `update_task_comment`, `delete_task_comment` (soft; author or org owner/admin).
   - `delete_project_section` with a required destination section for existing tasks.
   - Every routine validates project access via existing Stage 7 helpers, tenant/workspace consistency, due ≥ start, estimate ≥ 0, and writes the audit events listed in the brief.

3. **RLS review migration** if the review finds gaps — task/comment/tag/dependency/attachment reads follow existing project visibility (private projects stay hidden, guests only see projects they're on).

## Frontend work

- `src/lib/tasks/api.ts` — typed, tenant-scoped queries and RPC wrappers; server-side filtering and paging; comments/attachments/activity loaded lazily only when the details panel opens.
- Rewritten Tasks tab in `src/routes/projects.$id.tsx` (list + board, drag/drop via `@dnd-kit`).
- New `src/components/app/task-detail.tsx` drawer with tabs for details, subtasks, comments, attachments, dependencies and activity.
- New route `src/routes/my-tasks.tsx` plus a navigation entry, capability-filtered like the rest.
- Permission layer: add task capabilities and contextual checks so buttons are hidden/disabled correctly; the database stays the real boundary.
- Tracked time shows a safe placeholder derived from `time_entries` totals for your own entries only — no other employee's time is exposed and no `tracked_hours` column is created.

## Verification

A rollback-only SQL harness covering the 20 required cases (authorization, private projects, multiple/cross-tenant assignees, drag and reorder persistence, subtask rules, comment permissions, attachment privacy, workspace-scoped tags, dependency isolation, completion timestamps, project progress, My Tasks scoping, org switching, time privacy), plus typecheck, production build and browser checks of `/projects/:id` and `/my-tasks`.

## Out of scope

Stripe, Asana/ClickUp integrations, the production timer, rebuilding Projects, custom fields, notification delivery for mentions.
