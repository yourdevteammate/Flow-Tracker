# Edit task values directly from the row

Make every task row editable in place — in a project's list view and in My Work — so priority, status, due date and tags can be changed without opening the side panel, exactly like the assignee and timer controls already work.

## What changes in each row

- **Priority**: the coloured pill becomes a small dropdown (Low, Normal, High, Urgent). Picking a value saves straight away and the pill recolours.
- **Status**: the status pill becomes a dropdown (To do, In progress, Blocked, Completed, Cancelled). Choosing Completed also ticks the row's checkbox, and ticking the checkbox keeps working as today.
- **Due date**: clicking the date (or "No date") opens a small calendar. Pick a day to set it, with a "Clear" option to remove it. Overdue dates stay highlighted in red.
- **Tags**: clicking the tag area opens a small popup listing the workspace's tags with tick boxes, plus a text box to type a new tag name and add it. Existing chips get a small remove control. The row still shows the first couple of chips and "+N more".

All four controls only appear as editable for people who are allowed to edit tasks; everyone else sees the current read-only pills and text.

## Where it applies

- Project page list view rows.
- My Work → My Tasks rows.
- Board cards keep their current behaviour; no change there.

## Behaviour details

- Every change saves immediately and updates the row without a full page flicker; the list refreshes in the background so section counts and filters stay correct.
- If a save fails, the row reverts to the stored value and an error toast appears.
- While a popup is open, opening the task name still works afterwards — clicking a control never opens the side panel.
- Narrow screens keep hiding tags first, then priority, then status, as today.

## Technical notes

- Add a shared `src/components/app/task-row-controls.tsx` exporting `TaskPriorityControl`, `TaskStatusControl`, `TaskDueDateControl` and `TaskTagsControl`, all taking a `TaskRow` plus `canEdit` and an `onChanged` callback, so `projects.$id.tsx` (`TaskRowLine`) and `my-tasks.tsx` (`TaskRowLine`) share one implementation.
- Priority/due date use the existing `updateTask` RPC wrapper (title must be passed through unchanged); status uses `setTaskStatus`; tags use `fetchWorkspaceTags` / `createWorkspaceTag` / `addTaskTag` / `removeTaskTag` — the same calls the side panel's `TagsSection` already makes.
- UI from existing primitives only: `DropdownMenu` for priority/status, `Popover` + `Calendar` (with `pointer-events-auto`) for due date, `Popover` + `Command`/`Input` for tags. Keep `StatusBadge` as the trigger surface so colours are unchanged.
- Optimistic local state per row plus `queryClient.invalidateQueries` on the task list keys (`["tasks", ...]`, `["my-tasks"]`), mirroring how `TaskAssigneeControl` already handles popover state and pointer-lock cleanup.
- No database, RLS or RPC changes.

## Verification

Typecheck and build, then a browser pass: change priority, status, due date and tags from a project row and from My Tasks, navigate away and back to confirm values persisted, check a read-only role sees no editable controls, and confirm the side panel still shows the same values.
