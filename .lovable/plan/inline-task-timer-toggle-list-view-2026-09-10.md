# Inline Task Timer Toggle (List view)

Add a compact, personal start/stop timer control to each task row in the Projects > List view, sitting just left of the Assignee column. It drives the existing timer engine — no new timer system, no schema changes.

## What the user sees

- A new narrow, fixed-width Timer column between the task name and Assignee.
- Idle row: a play button plus your own tracked total on that task in small muted text (`0m` when you have never tracked time on it).
- Running row: a stop button in an active style with a live ticking duration (updates every second, no refetch).
- Clicking play while another task's timer runs stops that one and starts this one; both rows update immediately.
- Rows you can see but cannot track against show a disabled control instead of an error.
- Column stays fixed width so long task names never break the table.

## Scope guards

- List view only. Board view, subtask rows, My Time, and Team Time are untouched.
- The column always reflects only the signed-in person's own time and own timer, for every role including Owner/Admin/Manager. It never surfaces anyone else's tracked time.
- No new tables, no stored hour totals on tasks or projects, no new authoritative duration fields.

## Technical approach

Files to change:

- `src/lib/time/api.ts` — add two read-only helpers:
  - `fetchMyTaskTotals(membershipId, taskIds)`: selects `task_id, duration_seconds` from `time_entries` filtered by `organization_membership_id = membershipId`, `task_id in (...)`, `deleted_at is null`, and sums client-side into a `Record<taskId, seconds>`. RLS plus the membership filter keeps it own-time-only.
  - Reuse the existing `fetchActiveTimer(membershipId)` for the running-timer state; no new active-timer query needed.
- `src/components/app/task-timer-button.tsx` (new) — presentational + mutation control:
  - Props: `taskId`, `projectId`, `workspaceId`, `title`, `disabled`.
  - Reads the shared `["active-timer", membershipId]` query (already used by the global timer) and the task-totals query.
  - Running when `timer?.taskId === taskId`; renders `formatStopwatch(baseTotal + elapsed)` from a 1s interval derived from `timer.startedAt`.
  - Start calls existing `startTimer({ workspaceId, projectId, taskId, description: title })`; stop calls existing `stopTimer(timer.id)`. Switching is start-on-another-task: stop the running timer first, then start, so the one-active-timer rule is respected through the same RPCs.
  - Mutation `isPending` disables the button, guarding rapid double clicks.
  - On success invalidates `["active-timer"]`, `["my-time"]`, and the task-totals key so both affected rows re-render.
- `src/routes/projects.$id.tsx` —
  - Extend `TASK_GRID` with a leading fixed `92px` timer track at every breakpoint, and add a blank/icon header cell in `TaskListHeader`; `InlineTaskInput` gets a matching empty cell.
  - `TaskRowLine` renders `<TaskTimerButton />` in the new cell, receiving the task, project, workspace id from `useIdentity()`, and the per-task total from a totals map fetched once per visible task list in `TasksTab`.
  - Control is disabled when there is no `membershipId`/`workspaceId`, or the task is completed/cancelled (matching what the existing target picker offers).

No migrations, no RPC changes, no RLS changes — start/stop go through `start_timer` / `stop_timer` exactly as today, and elapsed time is still computed server-side on stop.

## Verification

- Typecheck, build, and existing integration tests.
- Confirm start then stop from the column produces a `time_entries` row with the right task, membership, and duration.
- Confirm starting on task B while task A runs leaves exactly one active timer and both rows show correct state.
- Confirm the totals query returns only the caller's rows (membership-filtered plus RLS).
- Confirm refresh and navigate-away/back restore the running state from the database.
