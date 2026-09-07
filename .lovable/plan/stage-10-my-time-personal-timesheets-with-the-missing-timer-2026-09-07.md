# Stage 10 — My Time + Personal Timesheets (with the missing timer backend)

## What I found first

The timer and time entries in the app still run on browser-local demo data (`src/lib/data/actions.ts`), and the database has no timer or time-entry actions yet. The `active_timers` and `time_entries` tables exist with row-level security from Stage 2, but nothing writes to them. So Stage 10 starts by making time real, then builds My Time on top of it.

The Timecard tab (clock in/out, breaks) is demo-only and will be hidden for now.

## Part A — Real time tracking backend

New database functions (forward-only migration), each checking the caller server-side:

- Start timer, update running timer (project/task/description), stop timer (writes one time entry and clears the running timer), discard timer.
- Create, update and soft-delete a time entry for the signed-in person only.
- Rules enforced in the database, not the screen: manual time only when the organization allows it; editing own entries only when member editing is allowed, the entry is not locked, and its status is draft or rejected; task must belong to the project; only one running timer per person; duration must be positive and sane.
- Every action writes an activity/audit record.

The global timer control and the add/edit time dialog get rewired to these functions, so starting a timer anywhere in the app saves to the database.

## Part B — My Time page (`/time`)

Header: title, week range, Previous / This / Next week, weekly total, and **+ Add time** (hidden when manual time is turned off).

**List tab**
- Entries grouped by day with a daily total and a per-day "+ Add time".
- Each row shows duration, task, project, description/note, source (timer or manual) and status.
- Edit and delete appear only on entries that are actually editable; otherwise a lock/status badge.
- Clicking a row opens a compact details panel: date, project, task, duration, start/end, description, note, source, status, created and updated.

**Timesheet tab**
- Weekly grid: one row per project+task (project + description for entries with no task), columns Mon–Sun plus a row total, with daily totals and a weekly total at the bottom.
- Rows come from the week's own entries plus any rows the person adds — no separate timesheet storage.
- Clicking a cell opens all entries behind that task/day: add another, edit or delete the permitted ones. Multiple entries are never merged into one.
- **+ Add task** searches projects and tasks the person can see and adds an empty row (no hours created).
- **Copy previous week** brings across last week's task rows only, with zero hours.

**Running timer**: shown on today with a live "RUNNING" counter, clearly marked as not yet saved, and the day/week totals update the moment it is stopped.

**Filters**: project, task, source, date, and billable where available. No person selector — My Time is always the signed-in person, for every role including owners and managers.

**Empty state**: "No time tracked this week." plus Add time when permitted.

## Technical notes

- Only the selected week is fetched, keyed by organization + workspace + user + week, and refetched on week change, workspace/organization switch, timer stop, and any add/edit/delete.
- Week boundaries use the workspace `week_start` and timezone; dates are handled as workspace-local calendar days so navigation has no UTC off-by-one.
- All totals are summed from live non-deleted entries; no stored total columns.
- Permission engine gains explicit own-time add/edit/delete checks; team-time checks are never consulted on this page.
- Row-level security is not relaxed anywhere; screen-level checks exist only to avoid showing controls the server would reject.

## Verification

A rollback-only test run covering the 20 required cases, including: one person never sees another's time, a manager's My Time shows only their own, week navigation and totals, multi-entry cells, locked entries, manual entry hidden when disabled, copy-previous-week copying rows not hours, and organization/workspace switching clearing old data. Plus a clean typecheck and build, and the page loading in the preview.

## Out of scope

Team timesheets, approvals/submission workflow, attendance/timecards, billing, and integrations.
