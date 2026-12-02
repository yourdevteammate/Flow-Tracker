# Client project health: On track / Approaching late / Overdue

## Current state (confirmed)
- Projects have `project_type`, `due_date` (the end date), `status`, `lead_membership_id`; tasks have `due_date` and `status`.
- `workspace_settings` holds per-workspace JSON groups (`apps`, `tracking`, `team`, `billing`); no health thresholds exist.
- Surfaces to update: `src/routes/projects.index.tsx`, `src/components/app/nav/panel.tsx`, `src/routes/projects.$id.tsx`, `src/routes/dashboard.tsx`.

## Rules (computed, never stored)
Evaluated in this order, using the workspace's local "today":
1. Internal, completed or archived project → no indicator.
2. Manual override set → that status, marked "Overridden".
3. No end date → neutral "No due date".
4. End date before today → Overdue (red).
5. End date within N days (default 14) OR overdue open tasks ÷ open tasks ≥ P% (default 20%, only when there are open tasks) → Approaching late (yellow).
6. Otherwise → On track (green).
Each result carries a reason, e.g. "Ended 3 days ago", "Due in 9 days", "3 of 10 open tasks overdue", "Overridden by Alice Chen: client paused delivery".

## 1. Database (one new migration)
- Enum `project_health` ('on_track','approaching_late','overdue','no_due_date').
- New table `project_health_overrides` (project_id unique, organization_id, workspace_id, status, reason text 1–200 chars, set_by_membership_id, timestamps). GRANTs to authenticated/service_role; RLS: readable by anyone who can read the project; writes only via RPC.
- Workspace thresholds: new `health` JSON group on `workspace_settings` (`approaching_days` 1–90, `overdue_task_percent` 1–100), defaults when unset. Validated in an owner-only RPC `set_workspace_health_thresholds`.
- Security-invoker RPC `project_health(p_workspace_id uuid, p_project_ids uuid[] default null)` returning project_id, health, overridden, reason, open_tasks, overdue_open_tasks, days_to_due, override_reason, override_by. It runs as the caller, so RLS keeps it within the projects they can see.
- RPCs `set_project_health_override(project_id, status, reason)` and `clear_project_health_override(project_id)`: allowed for the project lead or org Owner/Manager; client projects only; reason required; audit-logged.

## 2. Data layer
- `src/lib/projects/health.ts`: `fetchProjectHealth`, override and threshold mutations, plus the label/icon/tone map (On track → check icon, success; Approaching late → clock icon, warning; Overdue → alert icon, destructive; No due date → minus icon, neutral).
- Shared `ProjectHealthBadge` component: icon + text label + tooltip with the reason; shows an "Overridden" marker. Compact variant (icon + short label) for the sidebar.

## 3. UI
- Projects list: Health column on client rows; filter "Health: All / On track / Approaching late / Overdue / No due date" (choice saved per user like sort; it hides internal projects while active).
- Sidebar: compact badge beside each client project; tooltip gives the reason.
- Project header: badge next to the type badge. Lead/Owner/Manager see "Set health" opening a small dialog (status + reason, or "Remove override").
- Dashboard: "Client project health" panel with four counts (each linking to the list filtered by that state) and the list of Overdue and Approaching-late projects with reasons.
- Settings → workspace (Owner only): two number fields, "Warn when due within (days)" and "Warn when open tasks overdue (%)", using the existing controlled-settings guard.

## 4. Caching
- Health query keyed by workspace; invalidated after project edits, task status/due-date changes, overrides and threshold changes.

## Technical details
- Tests (Vitest) on a pure `computeHealth()` mirror used only for testing the rules: internal/completed/archived → none; override wins; no end date → neutral; past end date → overdue; within 14 days → yellow; exactly 20% overdue tasks → yellow; 19% → green; zero open tasks → not yellow from tasks.
- Live DB checks: member who is not lead cannot override; manager can; non-owner cannot change thresholds; threshold out of range rejected.
- "Today" uses the workspace timezone if one is set in settings, otherwise the server date; the UI never computes health itself.
- AGENTS.md: health is computed by the `project_health` RPC only; overrides live in their own table.
