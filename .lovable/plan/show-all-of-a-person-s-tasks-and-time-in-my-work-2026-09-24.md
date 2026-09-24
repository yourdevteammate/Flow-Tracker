# Show all of a person's tasks and time in My Work

## Why they're missing now
- My Tasks only shows unfinished tasks by default. Completed ones only show if you switch to the "Completed" filter, so the finished tasks in your screenshot don't appear.
- My Time only shows the current week (Sep 21–27). The time in your screenshot was logged Sep 8–13, so it sits in earlier weeks you'd have to click back to.
- Both pages only show the workspace you're currently in.

## Changes

### My Tasks
- New default filter "All": every task assigned to you in any project in this workspace, open and completed together. Completed ones are struck through and listed after open ones in each project group.
- Keep the Open / Completed options in the filter.
- Each row shows your total tracked time for that task, as it already does.

### My Time
- Add a view switch at the top: **This week** (the current timesheet, submit stays here) and **All time**.
- All time lists every entry you've logged, newest first, grouped by day, with a grand total and totals per project. Play/stop and edit work the same as in the week view; locked entries stay read-only.
- Week view keeps the Previous / Next arrows.

### Check it end to end
- Using the Tech Team account: confirm all 14 project tasks show on My Tasks with the same times as the project page, and that all their logged hours show in My Time → All time.

## Technical notes
- `src/routes/my-tasks.tsx`: add bucket `"all"` (default); omit status filter when "all"; sort completed last within groups.
- `src/lib/time/api.ts`: make `fromDate`/`toDate` optional in `fetchMyTimeEntries` (still filtered by membership + workspace, RLS unchanged), with a limit of 2000.
- `src/routes/time.tsx`: add `range: "week" | "all"` toggle; "all" uses the unbounded query and a day-grouped list reusing the existing entry row.
- No database changes.
