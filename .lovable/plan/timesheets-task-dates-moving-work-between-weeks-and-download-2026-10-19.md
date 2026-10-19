# Timesheets: task dates, moving work between weeks, and downloads

## How it works (the rule)

- **Time belongs to the day it was worked.** Each time record has its own date, and that date decides its week and its timesheet. Harvest, Everhour, Clockify and Toggl all work this way. It keeps submitted and approved weeks accurate.
- **Tasks get a start date and a due date.** The start date decides which week the task shows up in on your plan. Moving a task to last week changes only its schedule. Time already recorded stays where it was.
- **To move hours to another week,** change the date on that time record. If either week is already submitted or approved, the move is blocked until the timesheet is rejected or reopened. This rule already exists.

## 1. Task start date

- Add an editable **Start date** next to Due date, with a small calendar. It appears in the project task rows, in My Tasks and in the task side panel.
- My Tasks gets a **week filter** (This week / Last week / pick a week) based on start date, plus the existing All view.
- Quick actions on a task: "Move to previous week" and "Move to next week" shift the start and due dates together by 7 days.
- Tasks imported from Asana keep their Asana start date. Editing it here doesn't push anything back to Asana.

## 2. Moving recorded time

- Time records in My Time already have an editable date. Add a quick action to **move to another day**, and a hint when the move lands in a different week.
- Locked weeks show why the move isn't allowed.

## 3. Download timesheet

A **Download** button in My Time opens a small dialog:

- **Date range:** This week, Last week, This month, Last month, or a custom range (e.g. 1 Oct to 15 Oct).
- **Group by:** Week (default), Day, or Project.
- **Format:** PDF, Excel (.xlsx), CSV, or Google Sheets.

Each export contains:
- Person, organization, workspace, the date range, and when it was generated.
- One row per time record: date, week, project, client, task, description, start/end time, duration, billable, and approval status.
- Subtotals per week (or per day/project), per project and billable vs. non-billable, plus a grand total.
- **PDF only:** a weekly summary grid (Mon–Sun per task), the approval status of each week, and space for the employee's and approver's signatures.

**Managers and owners** get the same Download button in Team → Team Time with a person picker (one person or the whole team). Members can download only their own time. The database enforces this, not just the screen.

### Google Sheets option
- **First version:** "Google Sheets" downloads a file built for Sheets, and a short tip explains how to open it (File → Import). This needs no setup.
- **Optional upgrade:** each person signs in with their own Google account once. The export then creates the sheet directly in their own Drive and opens it. This takes Google setup on your side, so I'll do it as a separate step if you want it.

## Technical notes

- Schema: `tasks.start_date` already exists. Wire it through `src/lib/tasks/api.ts` (`updateTask`) and `task-row-controls.tsx` (new start-date control), and add a "shift week" helper that moves start and due dates together.
- Export data: new `fetchTimeExport({ membershipIds, workspaceId, from, to })` in `src/lib/time/api.ts`. It is RLS-scoped, so team exports return only the people the viewer may see. Approval status comes from `timesheets`.
- Generation runs in the browser, so no server is needed: `pdf-lib` for the PDF, `exceljs` (or SheetJS) for .xlsx, and a plain Blob for CSV. Downloads use the `deliverFile` helper (share sheet on iOS).
- Pure grouping and totals logic lives in `src/lib/time/export.ts` with unit tests: the week assigned to a date, subtotals, and range boundaries including the Oct 1–15 example.
- UI: `TimesheetExportDialog` component used in `src/routes/time.tsx` and `src/routes/team.time.tsx`.
- No RLS changes. Time-entry date moves keep using the existing `update_time_entry` RPC, which already enforces locks.

## Verification

Unit tests for grouping and totals. In the browser, export Oct 1–15 as PDF, XLSX and CSV, open each file, and check that the totals match My Time. Confirm a member can't export a teammate's time. Move a task to the previous week and confirm its recorded time stays put.
