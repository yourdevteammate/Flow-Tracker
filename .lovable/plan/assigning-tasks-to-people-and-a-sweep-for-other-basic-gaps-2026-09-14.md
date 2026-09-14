# Assigning tasks to people (and a sweep for other basic gaps)

## What's wrong today

Assigning exists only in one hidden place: you have to open a task's side panel and use the "Assignees" row. From the task list (the screen in your screenshot) the person column is a static icon — clicking it does nothing. And in My Work the side panel shows "No project members yet", so you can't assign from there at all. Nothing is broken in the database: the assign action, My Work filtering, and time-per-task all work once a task actually has an assignee.

## What I'll change

1. **Assign straight from the task list.** Click the person cell on any task row and pick one or more people. Shows their avatar and name right away, clears with "Unassigned". Same control on the board cards and in the side panel.
2. **Assign yourself in one click.** The picker puts "Assign to me" at the top.
3. **Assign people who aren't on the project yet.** The picker lists everyone in the workspace. Picking someone who isn't a project member yet adds them to the project first, then assigns them (only if you're allowed to manage project members; otherwise they're shown greyed out with a hint).
4. **Assign while creating a task.** The inline "Add task" row gets an optional person picker.
5. **My Work side panel gets the real people list**, so assigning works there too.
6. **Fix the task panel itself.** The "Assignees" row becomes a proper picker: an "Add people" button opening a searchable list of everyone in the workspace, plus a remove x on each chip — instead of today's row of chips limited to the few people already on the project.
7. **Remove the duplicate close button** at the top right of the task panel (two x's are stacked there today).
8. **Confirm the chain end to end**: assign a task to a person → it shows in their My Work → start/stop the row timer → the time lands in My Time on that task, and in the project's time totals.

## Then: the wider basic-gaps sweep

After the above lands, I'll walk the core day-to-day path as owner and as a member and list everything that is missing or dead in the same "basic thing" category, for example:

- due date / priority / status editable inline from the list, not only in the panel
- task search and filters returning what you'd expect
- notifications or at least a visible "assigned to you" signal
- editing and deleting time entries from My Time
- a member's view of Projects / My Work / My Time with no owner-only holes

I'll report that list back with a short recommendation of which to fix first, rather than silently changing more things.

## Technical notes

- Assignment continues to go through the existing `set_task_assignees` / `create_task` RPCs; no new permissions, no RLS changes, no schema changes unless adding a project member on the fly needs one (it doesn't — `add_project_members` already exists).
- New shared component `task-assignee-cell` used by `projects.$id.tsx` (list rows + board cards) and `task-detail.tsx`, backed by `fetchProjectMembers` plus eligible-workspace-members, same query keys so lists refresh instantly.
- `my-tasks.tsx` passes real `people` into `TaskDetailDrawer` instead of `[]`.
