# Make task assignments persist everywhere

## Confirmed cause

The assignment is being saved in the database, but the picker clears its local selection immediately after the save and before the refreshed task data arrives. During that gap, the row and side panel render the older unassigned task again, so the person disappears when the picker closes. Current database rows confirm that recent assignments still exist.

## Changes

1. **Remove the stale-state rollback**
   - Keep the newly selected people visible after the picker closes and while fresh task data is loading.
   - Do not clear the local committed selection until the refreshed task record confirms the saved assignees.
   - If saving genuinely fails, restore the previous selection and show a clear error.

2. **Synchronize every task view**
   - Update the task row, board card, open side panel, project task list, and My Work data together after assignment changes.
   - Refresh the exact task and all affected task lists only after the save completes.
   - Ensure a side panel and its underlying row cannot overwrite each other with older assignment data.

3. **Use one reliable assignment flow**
   - Keep one shared picker for the project list, board, and side panel.
   - Support assigning and removing multiple people without closing the picker between selections.
   - Prevent duplicate submissions and stale responses when people are selected quickly.

4. **Cover all eligible people**
   - Always include everyone already added to the project.
   - Also allow an authorized project manager to choose an eligible workspace/team member; add that person to the project first, then assign the task.
   - Keep unauthorized or out-of-workspace people unavailable without weakening access controls.

5. **Regression verification**
   - Test assign-to-self, assign-to-another-person, multiple assignees, removal, and rapid changes.
   - Repeat each test from a task row, board card, and task side panel.
   - Close and reopen the picker, close and reopen the side panel, refresh the page, and confirm assignments remain.
   - Confirm assigned tasks appear in My Work for the correct person and remain linked to My Time entries.
   - Check loading/error behavior, compilation, current diagnostics, and the live page.

## Technical approach

Use an optimistic cache update for the exact task across the `project-tasks`, `task`, and `my-tasks` query families, followed by an awaited refetch. Preserve the committed selection until server data matches it, and roll back from a captured snapshot only on a real save error. The existing secure assignment and project-member functions remain unchanged unless verification proves a server-side defect; no schema or permission changes are planned.
