# Make task assignment a direct database action

## What is actually failing

The database and membership links are already structured correctly: a project has project members, and each task can have one or more rows in `task_assignees`. Existing saved rows for Agent Orchestration are valid and point to active project members.

The current screen does **not** save when a person is selected. It keeps the choice only in temporary screen state and waits for the people popup to close. Closing that popup can happen before the temporary selection reaches the close handler, so no save request is sent. The name appears briefly, then disappears after navigation because the database was never changed. The audit trail confirms no new assignment write was made for the recent attempts.

## Fix

1. **Save each click immediately**
   - Selecting a person immediately calls the existing secure `set_task_assignees` database function.
   - Removing a person immediately saves the remaining list.
   - Do not depend on closing the popup to save anything.
   - Keep the popup open so multiple people can be selected naturally.

2. **Use the database response as the source of truth**
   - Change the assignment function to return the final saved assignee IDs.
   - After every save, read the task back from the database and replace the displayed row with that result.
   - Remove the temporary “committed”, delayed-close, cache-repair, and stale-refetch workaround logic that made this flow fragile.

3. **Keep membership rules straightforward**
   - A task assignee must be an active member of the project.
   - Owners/managers may add an eligible workspace person to the project, then assign them in the same action.
   - Team membership remains a way to organize people; project membership is the authoritative eligibility list for task assignment.
   - Multiple assignees remain supported by one `task_assignees` row per task/person pair.

4. **Make every task surface consistent**
   - Apply the same immediate-save control to project list rows, board cards, the task side panel, and My Work.
   - New-task assignment continues to be included in the task creation request.
   - Show a clear error and restore the last database-confirmed selection if saving fails.

5. **Verify the real workflow**
   - Test assigning the owner alone, another project member alone, and both people together.
   - Close and reopen the popup, navigate away and back, reload the page, open the side panel, and confirm My Work matches.
   - Confirm timer entries stay linked to the same task and do not alter assignments.
   - Add regression tests for immediate selection, multi-assignee add/remove, failed saves, and fresh database reloads.
   - Run type, build, runtime, and database-policy checks without weakening tenant isolation.

## Scope

No database rebuild, no new table, no role changes, and no weaker access rules. This replaces the fragile front-end save timing with one direct write-and-read flow through the existing secured assignment model.
