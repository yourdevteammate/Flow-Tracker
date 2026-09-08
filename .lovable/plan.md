# Stage 13 — Production Reports + Management Analytics

Replace the current Reports page, which still reads the old local demo dataset, with a real read-only analytics module built on the live time, task, project and member data. Nothing new is stored: every number is calculated from the existing time records at the moment you open the report.

## What you'll get at /reports

A single Reports page, scoped to the active organization + workspace, with a shared filter bar and six tabs:

1. **Time by project** — hours per project for the chosen dates, expandable into tasks. Archived projects are included and marked "Archived".
2. **Time by member** — hours per person per day/total for the chosen dates.
3. **Time by team / client** — the same hours rolled up by team and by the project's client.
4. **Task status overview** — counts of tasks by status and priority per project. No time data, so it follows normal project visibility.
5. **Utilization** — tracked hours vs. weekly capacity per person per week, reusing the exact capacity source already used by Team Time.
6. **Export** — every tab has its own CSV export, generated from the same rows on screen.

Shared filters: date range (defaults to the current month), workspace (the active one), project, team, and member. Empty ranges show a friendly empty state, never an error.

Running timers are never counted into totals. Where a person has a timer going, the report shows a small "in progress" marker beside their row instead.

## Who sees what

- **Owner / Admin** — all reports across the workspaces they belong to, all members' time.
- **Manager** — reports for the workspaces they can reach; member time only for people in scope, identical to Team Time today.
- **Member / Guest** — the page opens in "My reports" mode: the same layouts, but only their own hours. Time by member, team/client and utilization show only themselves. Task status overview works normally.
- **Team lead with no elevated organization role** — treated exactly as their organization role; being a lead grants no access to other people's time.

These rules are enforced in the database, not the screen. The page only hides what the person cannot use.

## Technical approach

**Data access.** All time aggregation is done client-side over rows fetched from `time_entries` through the existing RLS-protected queries — the same path Team Time already uses (`src/lib/team-time/api.ts`). RLS already returns exactly the rows the viewer may see (own-only for member/guest, workspace scope for manager, org scope for owner/admin), so no new permission path is created and tampering with a workspace/org id in the client simply returns nothing.

**New file `src/lib/reports/api.ts`** — report-specific fetchers and pure aggregators:
- `fetchReportEntries(filters)` — thin wrapper over the existing entry query, always `deleted_at is null`, date-bounded, with `limit` guard and pagination if the range exceeds the cap.
- `fetchProjectMeta(workspaceId)` — id, name, color, `deleted_at`/status (for the Archived badge), `client_id`, `team_id`.
- `fetchTaskStatusCounts(workspaceId, projectId?)` — `tasks` grouped client-side by `status` and `priority`; RLS/project visibility applies.
- `fetchWorkspaceClients(workspaceId)` — id/name for the client rollup.
- Aggregators: `byProject`, `byMember`, `byTeam`, `byClient`, `utilizationByWeek` (tracked seconds vs. `weekly_capacity_minutes` from the existing `get_team_capacity` RPC), plus `csvFor*` helpers following the Stage 11 `csvForEntries` pattern.

**New route composition** — `src/routes/reports.tsx` rewritten as a Supabase-backed page guarded by `RequirePermission` on `time.view_own` (everyone signed in qualifies), with tab-level gating on `time.view_team` for the cross-member tabs; without it the tabs render the personal-only variant. Report tab bodies live in `src/components/app/reports/*.tsx` (`filters-bar`, `time-by-project`, `time-by-member`, `time-by-team-client`, `task-status`, `utilization`).

**Permissions.** Add `reports.view` to `member` and `guest` in `src/lib/permissions/matrix.ts` so the nav item appears, and add a new capability `reports.view_team` granted to owner/admin/manager to switch between the full and personal variants. Team Time's rules are unchanged.

**Database.** No migration is expected: every read is already permitted by existing RLS and the existing `get_team_capacity` RPC. If a query turns out to need server-side aggregation for performance, it will be added as a new forward migration creating a `SECURITY DEFINER` RPC that re-checks `auth.uid()` via the existing `private.can_view_member_time` helper — no views bypassing RLS, no materialized totals. No new table, column or cached hour total is introduced anywhere.

**Verification.** Typecheck/build, plus a rollback-style SQL harness (as in Stages 11–12) covering: owner/admin full scope, manager in-scope only, member/guest own-only, team-lead-without-elevation denied, cross-tenant id tampering returns nothing, soft-deleted entries excluded, running timers excluded from totals, and CSV rows matching the on-screen rows. Ends with the written report you asked for.
