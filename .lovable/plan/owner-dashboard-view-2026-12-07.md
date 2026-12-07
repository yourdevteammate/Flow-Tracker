# Owner dashboard view

## What changes
- **Owners** get a toggle at the top of Home: **Company** | **My work**. It remembers the last choice per person (saved to their account, not the browser). Default for owners: Company.
- **Managers, members and guests** see only **My work**: their own timer, tasks, projects and deadlines (today's view, shown in the screenshot). Company-wide panels (live timers of others, team week grid, time off, metrics, expenses) move off their dashboard into the owner Company view. Their existing Team / Reports pages are unchanged, so managers keep that access there.

## My work view (everyone)
Unchanged from what's on screen now: My timer, My tasks, My projects, Upcoming deadlines (Me/Team switch kept only for owners in Company view).

## Company view (owners only), top to bottom
```text
+--------------------------------------------------------------+
| KPI strip: Tracking now | Hours this week | Hours this month |
|            Open tasks | Overdue tasks | Client projects at risk |
+--------------------------------------------------------------+
| Who's working now (live timers:     | Project health          |
|  person, task, project, elapsed)    |  On track / Approaching |
|  + "Not tracking today" list        |  late / Overdue, click  |
|                                     |  to filter              |
+--------------------------------------------------------------+
| Projects at a glance (table): project, client, lead, health, |
|  progress bar (done/total tasks), hours this month, due date,|
|  last update. Sortable, client/internal grouping.            |
+--------------------------------------------------------------+
| Team this week (existing hours grid, read-only drilldown)    |
|  + per-person: active tasks, overdue, monthly hours          |
+--------------------------------------------------------------+
| Company deadlines: overdue + next 14 days, all assignees     |
| Latest project updates feed | Upcoming time off              |
+--------------------------------------------------------------+
| Finance (owners): project metrics, team metrics, expenses    |
+--------------------------------------------------------------+
```
Every row links to the existing page (project, person drilldown, task).

## Technical details
- `src/routes/dashboard.tsx`: split into `MyWorkDashboard` and `CompanyDashboard`; view chosen by `perms` owner check + `useUiPreference("dashboard.view")`.
- Reuse existing components: `LiveTimers`, `TeamSnapshot`, `UpcomingTimeOff`, `ClientHealthSummary`, `RecentUpdatesFeed`, `ProjectMetrics`, `TeamMetrics`, `ExpensesSection`, `MemberDayBreakdown`.
- Data from existing sources only: `project_health` (named args), `team_progress`, `member_monthly_hours`, `member_project_status`, `report_hours`, `fetchTasks` (no assignee filter, for owners). All are already owner-scoped by RLS / `private.progress_scope`.
- One new owner-only read RPC `company_overview` (security definer, owner check, workspace-scoped) returning per-project task counts (total/done/overdue), hours this month and last update time, to avoid N queries. New forward migration; no table changes, RLS untouched.
- New components in `src/components/app/dashboard/`: `CompanyKpis`, `ProjectsAtAGlance`, `CompanyDeadlines`, `ViewToggle`.
- Tests: owner sees toggle / non-owner never does; non-owner dashboard renders no company panels; `company_overview` rejects non-owners.

## Optional ideas
- Let managers also open Company view (currently excluded per request).
- Weekly email digest of the Company view to owners.
