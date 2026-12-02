# People progress, monthly hours and the empty "Upcoming deadlines" fix

## 1. Diagnosis: why "Upcoming deadlines" is empty (confirmed)

The dashboard panel (`MyDay` → "Upcoming deadlines") loads tasks with `fetchTasks({ assigneeMembershipId, status: "open", sort: "due", limit: 8 })`.
`fetchTasks` applies `limit` in the database **before** the assignee filter, which runs afterwards in the browser. So it fetches the 8 earliest-due open tasks of the whole workspace and then keeps only the ones assigned to the viewer.

Live data: Alice has 2 open tasks with due dates (30 Oct 2026). Among open tasks in her workspace, ranked by due date, they sit at positions 34 and 35. The first 8 belong to other people, so nothing is left after filtering and the empty state appears. RLS, date handling and the empty-state check are not the cause.

Side issues in the same panel:
- It mixes past-due tasks into "Upcoming" without saying so.
- Its empty state says nothing when the real reason is "your open tasks have no due dates".
- Owners and managers only see their own tasks, never the team's due dates.

Fix:
- `fetchTasks`: when `assigneeMembershipId` is a membership id, filter in the database through an inner join on `task_assignees` (`task_assignees!inner(organization_membership_id)`), so `limit` applies after the filter. Do the same for `"none"` (anti-join) so it can't truncate either. This also fixes every other caller that combines assignee and limit (My Tasks uses limit 500, so large workspaces had the same hidden truncation).
- Panel: split rows into "Overdue" (red label) and "Upcoming" (≥ today, local date via `toISODate`), skip tasks with no due date, add a loading skeleton, and use an empty state that explains why it's empty ("No open tasks with due dates; N open tasks have no due date").
- Owner/Manager: add a "Me / Team" toggle. "Team" shows the next due tasks across the workspace with the assignee's name.
- Add a regression test: an assignee filter combined with a limit still returns the person's tasks when other people's tasks are due earlier.

## 2. Per-person project status (computed, never stored)

New RPC `member_project_status(p_workspace_id, p_membership_id default null)`, security definer with caller checks. It returns one row per (member, project) with status and reason. Rules, checked in this order:
1. **Finished**: the project status is completed, OR the person has assigned tasks on it and all of them are completed or cancelled.
2. **Upcoming**: the project's start date is after today, OR every open assignment the person has (task start date, or a planner assignment start date) is in the future and they have logged no time on it.
3. **In Progress**: the person has at least one open assigned task or logged time on the project, and the project has started (no start date, or start date ≤ today).
4. Anything else is left out (the person has no involvement in the project).

Archived projects are excluded. Each row carries counts (open/completed tasks, hours logged) for the tooltip.

## 3. Monthly hours per member

New RPC `member_monthly_hours(p_workspace_id, p_month date, p_months_back int default 5)`. It returns, per member and month: total, billable and non-billable hours, using the same billable rule as audit Fix 4 (`time_entries.billable` combined with the project's billing method; non_billable projects never count). The current month is month-to-date. The UI has a month picker (prev / next / select) and a small 6-month trend per member.

## 4. Team progress metrics (selected month)

Same RPC family, `team_progress(p_workspace_id, p_month)`, per member plus a team total row:
- **Tracked vs planned hours**: tracked = sum of time entries in the month. Planned = planner assignment hours per day × working days that overlap the month (falling back to "no plan" when there are none). Shown as a % and a bar.
- **Task completion rate**: tasks completed this month ÷ (tasks completed this month + open tasks assigned that were due by the end of the month).
- **On-time completion rate**: tasks completed this month on or before their due date ÷ tasks completed this month that had a due date. Shows "—" with an explanation when there are none.

## 5. UI: new People progress page

- New route `/team/progress`, "People progress", under Team in the sidebar (visible to all; content depends on role).
- Top: month picker, team totals (tracked/planned, completion %, on-time %) for Owner/Manager.
- One card per member: name (`personName`), month-to-date hours with billable/non-billable split, trend, three metrics, and projects grouped in Finished / In Progress / Upcoming columns with counts, each linking to the project.
- Members see only their own card; the page skips the team totals for them.
- Every widget has a skeleton while loading and an explanatory empty state (e.g. "No time logged in March", "No planner hours this month, so tracked-vs-planned can't be calculated", "Not assigned to any projects yet").

## 6. Permissions

- All three RPCs check that the caller is an active member of the workspace's organization with workspace access.
- Owner/Manager: any member in the workspace. Member/Guest: `p_membership_id` is forced to their own membership, and other rows are never returned.
- Raw time-entry RLS stays unchanged, and none of these RPCs writes anything.

## Technical details

- One new migration: three SQL functions (`member_project_status`, `member_monthly_hours`, `team_progress`) and their grants to authenticated. No new tables.
- New `src/lib/people/progress.ts` (API + types) and pure mirrors of the status and rate rules for unit tests (`progress.test.ts`, one test per rule above).
- Edited files: `src/lib/tasks/api.ts` (assignee join), `src/components/app/my-day.tsx` (panel), new `src/routes/team.progress.tsx`, `src/components/app/nav/panel.tsx` (nav link).
- Months use local calendar dates through `toISODate`; the server receives a `YYYY-MM-01` date.
- AGENTS.md: record that per-person status and team metrics are computed by the RPCs only, never stored.

## Manual verification

1. Signed in as Alice: the dashboard "Upcoming deadlines" panel lists her two 30 Oct tasks under Overdue.
2. Team toggle (owner) lists workspace tasks with assignees.
3. People progress as owner: all members are listed, and changing the month updates the hours.
4. As a member: only their own card is shown.
5. A member with no time this month sees the explanatory empty state.
