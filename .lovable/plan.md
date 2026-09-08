# Stage 11 — Team Time + Manager Timesheets

A read-only management view of who tracked what, week by week. No approvals, no editing of other people's time.

## Access

- Owner, Admin: full organization/workspace access.
- Manager: only inside workspaces they can reach.
- Member, Guest, and Team Leads who are only Members: no access at all — the page shows "Access restricted" immediately, never a flash of data.

Guarded by the existing capability `time.view_team` (exposed as `canViewTeamTime`) plus the database rules, which already restrict rows correctly today.

## Route

New page at `/team/time` ("Team Time"), added to the sidebar only for people with the capability. The existing `/team` page keeps its current purpose.

## Header and controls

- Previous week / This week / Next week, plus a custom date range.
- Filters: Member, Team (All / each team / Unassigned), Project, Task (narrowed by the selected project), Status (Draft, Submitted, Approved, Rejected).
- Summary tiles: Total Hours, Active Members, Average Hours per Member. No money anywhere on this page.
- View switch: By Member (default) and By Project.

## By Member (weekly table)

Row per member: avatar, name, organization role, their teams, Mon–Sun daily hours, weekly total, capacity comparison, timesheet status, and a live "Tracking / Not tracking" indicator with the current task and elapsed time.

Highlighting: no time logged, unusually low hours, and over capacity (tracked vs `weekly_capacity_minutes`, shown as a percentage). Totals are always computed from real entries; nothing is invented.

Expanding a member shows their week grouped Project → Task → individual entries (date, duration, description, source, status), with no edit or delete controls.

Clicking a day cell opens a side panel for that person and day: total, then each entry with project, task, duration, start/end when present, description/note, source and status — read-only.

## By Project

Project rows with number of members and tracked hours; expanding shows the member and task breakdown for the same filtered range.

## Team filter and double counting

A person can be in several teams. Team filtering selects which members are included; each member and each time entry is counted exactly once regardless of how many teams they belong to.

## Export

"Export CSV" writes the currently filtered rows only, generated in the browser from the data already fetched, so it can never contain anything the viewer is not allowed to see.

## Data rules

- Queries are always bounded by the selected date range and the active workspace.
- Cache keys include organization, workspace, range and filters, so switching organization or workspace never shows the previous one's data.
- Refetch on date, filter, organization or workspace change, and after a timer stops or an entry is created.
- Filter option lists come from authorized data only, so private projects a viewer cannot see never appear.

## Technical notes

- New file `src/lib/team-time/api.ts`: workspace-scoped fetches for time entries in a range (joined to project, task, member profile), active timers, team memberships, and capacity; plus pure aggregation helpers for daily/weekly/member/project rollups.
- New route `src/routes/team.time.tsx` wrapped in `RequirePermission` with `time.view_team`; components under `src/components/app/team-time/`.
- Existing policies already cover this stage: `time_entries_select_self_or_manager` and `active_timers_select_self_or_management` both use `private.can_view_member_time(...)`, which grants owner/admin org-wide and manager workspace-scoped reads, everyone else self-only. No policy is loosened.
- One new forward migration is required for capacity only: `member_work_settings` is currently readable only by self and owner/admin, and it also holds `billable_rate` and `cost_rate`. Rather than widening that table to managers, add a security-definer function `public.get_team_capacity(p_workspace_id uuid)` returning `(organization_membership_id, weekly_capacity_minutes)` for members of that workspace, callable only by owner/admin/manager with workspace access, granted to `authenticated`. Rates stay unreachable.
- Nothing is selected from rate, cost, budget or subscription columns anywhere in this feature.

## Tests (rollback SQL + browser)

Owner/Admin/Manager can open the page; Member, Guest and Member-Team-Lead cannot and see no data. Manager sees other members' entries but gets no edit/delete path and direct update attempts still fail. Member querying another person's time still returns nothing. Weekly and daily totals, project/task grouping, day drilldown, team filter without double counting, project/task filters, capacity percentages, running-timer indicator, cross-workspace isolation, absence of financial fields, organization/workspace switch clearing data, CSV honouring filters, and a clean typecheck/build.

Stops here — submission, approval and locking come in Stage 12.
