# Make assigning a task actually work (list view and side panel)

## What I know so far

The picker opens and lists the right people (your screenshot), and the database side is correct: the assign action, the "add someone to the project" action and the task list all exist and are wired to the right places, in both the list rows and the task side panel.

What I have **not** confirmed is why the click hangs. Nothing in the error logs points at it, and I can't sign in as you to reproduce it from my side. So the first step is to find the real cause instead of guessing.

## Step 1 — Reproduce and find the cause

- Run the assign action directly against your company's data (as your own user) for a real task and a real person, and see whether it succeeds, refuses, or never answers.
- Check both people in your team, and both places: a task row on the list page, and the "Add people" control in the task side panel.
- If it refuses, read the exact refusal (for example: the person isn't allowed on that project yet) and fix that path.

## Step 2 — Fix the hang itself

Whatever the cause, the spinner must never be permanent:

- The picker closes and the row updates as soon as the change is saved.
- The chosen person appears immediately, before the list refreshes, and rolls back if saving fails.
- Any refusal shows a clear message on screen ("Aliyan isn't on this project yet", "You don't have permission to change assignees") instead of an endless spinner.
- A request that takes too long stops and reports it rather than spinning forever.

## Step 3 — Make both entry points behave identically

- Task row on the project list page.
- Board card.
- "Add people" in the task side panel, opened from the project page and from My Work.
- The person picker on the inline "Add task" row.

Each one: assign myself, assign a teammate, assign someone not yet on the project, remove a person, clear to unassigned.

## Step 4 — Confirm the chain end to end

Assign a task → it appears in that person's My Work → start and stop the timer on the row → the time shows in My Time against that task and in the project's totals.

## Technical notes

- No database rebuild, no permission or access-rule changes, no new tables. Assignment keeps going through the existing `set_task_assignees` / `add_project_members` functions.
- Work is confined to `src/components/app/task-assignee-picker.tsx` (mutation lifecycle, optimistic cache update via `queryClient.setQueryData` on `["project-tasks", projectId]` / `["my-tasks"]`, popover close on settle, error surfacing) plus the call sites in `src/routes/projects.$id.tsx`, `src/components/app/task-detail.tsx` and `src/routes/my-tasks.tsx` if the diagnosis points there.
- If step 1 shows the failure is in the database function's eligibility check rather than the UI, I'll report the exact condition before changing anything server-side.
