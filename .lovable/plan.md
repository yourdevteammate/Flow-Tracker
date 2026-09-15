# Make task assignment reliable across projects, teams, and every task view

## Confirmed diagnosis

- The database relationship is already valid and many-to-many: people belong to the organization and workspace, may belong to teams, are explicitly added to projects, and tasks can have one or many rows in `task_assignees`.
- The **Agent Orchestration** project currently has two explicit project members. Existing task-assignment rows are still stored for Aliyan Bukhari, proving the save is not being undone by the database.
- The visible failure is in the screen state: after the optimistic name appears, task queries refresh asynchronously and an older task snapshot can replace it. The picker and its parent screens do not share one awaited save-and-refresh lifecycle.
- Assignment logic is also duplicated between the current task API and a legacy project API. The current project screen uses the newer API, but leaving two implementations makes future behavior inconsistent.
- Team membership and project membership are separate today. This is correct for allowing someone to work on a project without joining its linked team, but the picker must apply that rule consistently and never confuse team IDs, project-member IDs, user IDs, and organization-membership IDs.

## Changes

1. **Make one assignment operation authoritative**
   - Keep the secure `set_task_assignees` database function as the only write path for saved tasks.
   - Pass organization-membership IDs only; validate and normalize duplicate IDs before saving.
   - Remove or retire the duplicate client-side assignment implementation so all screens call the same API.

2. **Define and enforce the membership sequence**
   - An assignee must be an active member of the organization with access to the project's workspace.
   - A person already in `project_members` can be assigned immediately.
   - An eligible workspace or linked-team member not yet on the project is first added to `project_members`, then assigned.
   - A separately added project member remains assignable even when they are not in the project's linked team.
   - Keep multiple assignees supported through one row per task/person; removing one person must not remove the others.

3. **Stop stale data from removing names**
   - Maintain a per-task committed selection until fresh server data confirms exactly the same assignee IDs.
   - Optimistically update every matching cache: project list filters, board cards, open task details, My Work, and any task picker data.
   - Await the assignment save and the relevant refetches as one lifecycle; do not let a parent callback start an untracked refresh.
   - Prevent older or overlapping responses from overwriting a newer selection.
   - On a genuine failure, restore the captured previous value and show the exact error; never leave an endless spinner.

4. **Use the same control everywhere**
   - Project task list assignee cell.
   - Project board card.
   - Task side panel opened from Projects or My Work.
   - Inline Add task row.
   - All entry points show the same eligible people and support self-assignment, one person, multiple people, removal, and unassigned.

5. **Add regression coverage before declaring it fixed**
   - Add focused tests for the reported sequence: open picker → select person → close picker → delayed refresh → name remains visible.
   - Cover assign to self, assign another project member, add-and-assign an eligible non-project member, multiple assignees, remove one, clear all, rapid consecutive changes, rejected writes, and timeout recovery.
   - Verify the side panel and underlying row stay synchronized without overwriting each other.

6. **Verify the complete user workflow**
   - Confirm database rows after each assignment and after a fresh reload.
   - Confirm the assigned person's My Work includes the task.
   - Start and stop time for that task and confirm it appears in My Time and project totals.
   - Run current automated checks, compilation, diagnostics, and desktop interaction checks. Because this externally managed sign-in cannot be impersonated in the preview, authenticated browser verification will use automated controlled tests plus direct database confirmation; no credentials will be requested or exposed.

## Technical scope

- Primary files: `src/components/app/task-assignee-picker.tsx`, `src/lib/tasks/api.ts`, `src/routes/projects.$id.tsx`, `src/components/app/task-detail.tsx`, and `src/routes/my-tasks.tsx`.
- Consolidate the overlapping task-assignment helpers in `src/lib/projects/api.ts` without changing unrelated project behavior.
- No database rebuild or RLS weakening. Add a forward-only migration only if the final constraint audit finds a missing relationship guarantee; the current assignment RPC and tables otherwise remain intact.
