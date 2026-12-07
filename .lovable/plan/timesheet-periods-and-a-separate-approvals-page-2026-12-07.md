# Timesheet periods and a separate Approvals page

## How it works in production tools (Harvest, Everhour, Clockify)
1. Workspace sets one pay period: weekly, half-month (1st–15th, 16th–end) or monthly.
2. Members track time as usual. When the period ends, they open My Time, review, and press Submit. Submitting locks those days.
3. Owners review in an Approvals inbox: see total hours, per-day/per-project breakdown, then Approve or Reject with a reason.
4. Rejected: days unlock, the member fixes and resubmits. Approved: stays locked; only an owner can reopen it.
5. Reminders: a nudge on the last day of the period and for overdue submissions. Approved hours feed payroll/invoices and reports.

## What changes
- Workspace setting "Timesheet period": Weekly / Half-month / Monthly (owner only, in Settings).
- My Time: submit card shows the current period (e.g. "Dec 1 – Dec 15"), total hours and Submit; history of past periods with status.
- Only owners approve or reject; managers and members do not see the Approvals page.
- New page Team → Timesheet Approvals (its own address), removed as a tab from Team Time. List of pending submissions across all periods, filters by person and status (Pending / Approved / Rejected), expand a row to see daily and per-project hours, Approve / Reject with reason, bulk approve.
- Approved/Rejected history kept visible on the same page.
- Existing 11 weekly submissions stay valid and appear in the inbox.

## Technical details
- Migration: add `timesheet_period` ('weekly'|'semi_monthly'|'monthly', default 'weekly') to `workspace_settings`, owner-only setter RPC.
- New `submit_timesheet_period(p_workspace_id, p_period_start, p_period_end)` validating the range matches the workspace period; keep old `submit_timesheet` for compatibility. Lock check on time entries already uses period_start/period_end.
- `can_approve_timesheet` narrowed to active owners only (managers lose approve/reject; new migration, RLS unchanged otherwise); extend list RPC with status filter (`list_timesheet_approvals`).
- `src/lib/timesheets/period.ts`: `periodFor(date, kind)` using `toISODate`, with Vitest tests (half-month boundaries, February, month end).
- New route `src/routes/team.approvals.tsx`; nav row points there instead of `/team/time#approvals`; `/team/time#approvals` redirects.
