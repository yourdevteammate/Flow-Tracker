<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
- Revenue: manual entries live in revenue_* tables written only via save_revenue_entry/delete_revenue_entry RPCs; invoice-payment revenue and hours-based people shares are computed at read time in src/lib/revenue/api.ts — never stored, so they always match their source data.
- Task updates merge database values with partial edits and use update_task_patch for explicit null clearing; the legacy update_task signature preserves omitted/null values for compatibility.
- Timer controls use switchTimer and TIMER_QUERY_KEYS; start_timer performs the stop/start transaction under an organization-membership lock so UI cache state cannot permit duplicate timers.
- Workspace UI reads authenticated organization identity and shared workspace settings only; do not restore a browser mock database as a fallback.

- Dashboard and Team Time share the read-only MemberDayBreakdown; member drilldowns never write time records.
- Settings text/number fields keep controlled drafts synchronized to server values and workspace identity; the shared settings/form guard prevents unloaded, unchanged, or stale-workspace blur writes.
- Pending approvals use a caller-RLS, security-invoker RPC with existing approval eligibility checks and live entry totals; the persisted pending status is `submitted`.
- Expense dialog uses shared validation for disabled saves and submit guards, aligned to existing split-total tolerance; no new UI library is required.
- Project and My Tasks lists use the shared TaskRowLine with explicit per-page timer policy; rename stays on the metadata-preserving task API.
- The production integration registry contains only working providers; mock providers are imported by tests only and requests use workspace-scoped RLS.
- Planner dialog and create API share calendar-date and daily-hours validation matching existing database constraints.
- All regression tests use Vitest with a standalone configuration so app server plugins do not run during unit tests.
- People are named only via `personName()` in src/lib/people/display-name.ts (profile full_name, email fallback); display_name is legacy and never read, so one name shows everywhere.
- Ownership changes only through `transfer_organization_ownership` (promote then demote in one transaction); a deferred trigger forbids any organization without an active owner.
- Projects: `project_type` is the category (client/internal/radar), enforced by `projects_validate_fields` (client needs client_id, internal has none, radar optional); list/client-page category edits go through `set_project_category`. Legacy inserts with a client derive 'client'.
- Project GitHub links are validated and parsed into github_owner/github_repo by the same trigger; `src/lib/projects/github.ts` mirrors the rule for form feedback only.
- Project lead and GitHub link are editable only by org owners/managers (checked in create/update_project RPCs); other edits keep can_manage_project.
- Per-user UI choices (sort, collapsed sections) persist in `user_ui_preferences` via `useUiPreference`, never browser storage.
- Client project health is computed only by the `project_health` RPC (definer, filtered by `private.can_view_project` so task counts are complete); never stored, and the UI never recomputes it. `computeHealth()` in src/lib/projects/health.ts mirrors the rules for tests only.
- Health overrides live in `project_health_overrides`, written only via set/clear RPCs (project lead or org owner/manager); thresholds live in `workspace_settings.health`, owner-only via `set_workspace_health_thresholds`.
- Call `project_health` with named arguments: its name matches the `project_health` enum, so a positional call is parsed as a cast.
- Per-person project status (Finished/In progress/Upcoming), monthly hours and team progress metrics are computed only by the `member_project_status`, `member_monthly_hours` and `team_progress` RPCs (definer, scoped by `private.progress_scope`: owners/managers see the workspace, others only themselves); never stored. `personProjectStatus()` in src/lib/people/progress.ts mirrors the rules for tests only.
- `fetchTasks` filters a specific assignee in the database (inner join) so `limit` applies after the filter; filtering in the browser after a limit silently hid tasks.
- Report hours (by client, member, monthly, billable) come only from the `report_hours` RPC grid (month × client × project × member, SQL-aggregated, archived/deleted projects and clients included, running timers excluded); on-screen tables and CSVs regroup the same rows via src/lib/reports/hours.ts so they always match.
- Monthly rates live only in `member_rates` (owner-only RLS); project costs (labor = rate × member hours on project ÷ member total org hours that month, + tech costs) come only from the owner-only `project_costs` / `project_cost_breakdown` RPCs and are never stored. No other RPC, export or API may read `member_rates` (guarded by src/lib/costs/api.test.ts). Tech costs are project expenses with count_as_cost (+ vendor).
- Card statements: staging tables and rules are owner-only (RLS select); every write goes through owner-checked RPCs (`import_card_transactions`, `assign_card_transaction`, `set_card_transaction_status`, `save_card_rule`). Dedupe = sha256(date|amount|normalized description) per organization. Assignments create ordinary expenses (with optional `client_id`), so tech costs flow into `project_costs` unchanged. Rules only suggest; a human confirms each assignment.
- Project updates: read via `can_view_project` RLS; written only through RPCs (post/edit/delete; members + owner/manager post, authors edit own manual updates). External updates arrive only at `/api/public/project-updates` (per-workspace `ftk_` keys stored as sha256 in `workspace_api_keys`, ingest via service-only `service_ingest_project_update`, idempotent on external_id across `project_updates` and `project_update_inbox`). Unmatched payloads go to the inbox, never dropped. Contract lives in src/lib/project-updates/payload.ts; adapters should map into it, not change the schema.
- Mimas IDs on clients/projects are written only via `set_mimas_id` and shown in settings only.
- Dashboard Company view is owner-only regardless of saved UI preference; `company_overview` checks active ownership and workspace access before aggregating read-only project/task/time summaries, while My work stays personal for every role.
- Leads removed: no project lead or team lead in the UI; existing leads were cleared to members by migration. Columns/enum values remain only for compatibility — do not reintroduce lead UI.
- Timesheet period (weekly/semi_monthly/monthly) lives in `workspace_settings.timesheet_period`, owner-only via `set_workspace_timesheet_period`; members submit via `submit_timesheet_period` (bounds from `private.timesheet_period_bounds`, mirrored by `periodFor()` in src/lib/timesheets/period.ts for UI/tests). Only owners approve/reject (`private.can_approve_timesheet`). Approvals live at `/team/approvals` (inbox RPC `list_timesheet_approvals`); `/team/time#approvals` redirects there.
- Client email intake: each user's Gmail key lives encrypted in `app_user_connections` (service-only); only the project owner's inbox is read, only for senders in `project_client_emails` (max 3). AI-extracted items go to `client_requirements` (service writes only) and become tasks only via `resolve_client_requirement` after a human accepts/merges. Shared-sender routing rules live in src/lib/client-requirements/logic.ts. Hourly sync is POST /api/public/client-email/sync with x-cron-secret = CRON_SECRET from an external scheduler (no managed cron on this backend).
- Gmail is connected with full scopes (read, compose, send, modify, labels) in src/lib/gmail/constants.ts so later draft/send features need no reconnect; reads pass only the read scope as requiredScopes.
- Client status emails: drafts live in `client_status_emails`, cadence in `client_status_email_settings` (reviewer-read RLS; writes only from server functions after `can_review_client_requirements`). Generation reads completed tasks and project updates since the last sent email (src/lib/status-emails); the hourly `/api/public/client-email/sync` run only creates/refreshes drafts — sending happens solely when a reviewer presses Send, via their own Gmail. Cadence rules live in src/lib/status-emails/logic.ts.
