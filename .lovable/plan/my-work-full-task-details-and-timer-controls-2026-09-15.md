# My Work: full task details and timer controls

Bring the two My Work pages up to the same standard as the project task list, so a person can run their whole day from here.

## My Tasks

- Replace the plain row list with the same Asana-style table used inside a project: timer, task name, project, assignee, due date, priority, status, tags.
- A timer button on every row: press play to start tracking that task, press stop to stop. Starting a task while another is running switches over, exactly like in a project.
- Each row shows your own tracked time on that task (never anyone else's).
- Clicking a task name opens the same side panel used in projects, with description, subtasks, comments, attachments, dependencies and full editing.
- Rows stay grouped by project with a count, and the existing search / due-date / priority filters keep working. Completed items show struck through.
- Assignee can be changed inline, same control as the project list.
- Narrow screens drop tags first, then priority, then status, so the table never breaks.

## My Time

- Keep the week view, totals, list/timesheet toggle and Submit timesheet exactly as they are.
- Each recorded entry gains a play button that restarts the timer on that same project/task, so continuing yesterday's work is one click.
- When a timer is running for that project/task, the row's button becomes stop, with a live ticking duration.
- The running timer stays visible at the top of the page as today, so start and stop are reachable from both places.
- Entries locked by an approved or submitted timesheet show the timer control disabled, matching current edit rules.

## Technical notes

- `src/lib/time/api.ts`: add `fetchMyTaskTotalsForTasks(membershipId, taskIds)` (same membership-scoped query as `fetchMyTaskTotals`, filtered by task ids instead of project) for cross-project totals in My Tasks.
- `src/routes/my-tasks.tsx`: rebuild the body using the row/grid presentation from `projects.$id.tsx` (`TASK_GRID`, header row, `TaskRowLine`-style cells) extracted into a shared component so both pages stay in sync; reuse `TaskTimerButton`, `TaskAssigneeControl`, `TaskDetailDrawer`, `StatusBadge`.
- `src/routes/time.tsx`: add a per-entry timer toggle that calls existing `startTimer({ workspaceId, projectId, taskId, description })` / `stopTimer`, gated by `isEntryEditable` context and `canTrackTime`.
- No schema, RLS, or RPC changes; all reads stay membership-scoped and all start/stop go through the existing `start_timer` / `stop_timer` RPCs.

## Verification

Typecheck, build, and a walkthrough: start from My Tasks, confirm timer switches correctly, entry lands in My Time, side panel opens and edits save, and resume-from-entry produces a new entry on the right task.
