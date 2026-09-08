# Stage 12 — Timesheet Approval + Locking

Employees submit a week of time, managers approve or reject it, and submitted/approved weeks become locked so hours cannot change quietly. Time entries stay the single source of truth; timesheet totals are always calculated from them.

## 1. Timesheet records (new migration)

New `timesheets` table: organization, workspace, member, `period_start`, `period_end`, status (`draft` / `submitted` / `approved` / `rejected`), submitted/approved/rejected timestamps + actor, rejection reason, timestamps + update trigger.

- Unique per workspace + member + period.
- Weekly periods derived server-side from the workspace `week_start`; a submitted period must be a real 7-day week.
- Grants for `authenticated` and `service_role`, RLS on, policies: a member reads their own timesheets; owners/admins read the whole organization; managers read timesheets of members in their permitted workspaces. No direct insert/update/delete from the browser at all — every state change goes through a security-definer function, so approver and submitter identity can never be forged.

## 2. Submission

`submit_timesheet(period_start)` derives the user from the signed-in session and validates: active membership, workspace access, valid week boundary, no running timer inside that week (blocked with "Stop your active timer before submitting this timesheet."), period not already approved, and at least one time entry in the week.

Atomically: create or reuse the timesheet row, set status `submitted` + server timestamp + submitter, and mark every entry in the period `submitted` with `locked_at = now()` and `lock_reason = 'timesheet_submitted'`. Writes a `timesheet_submitted` (or `timesheet_resubmitted` when reusing a rejected record) audit event.

## 3. Locking existing time actions

`create_time_entry`, `update_time_entry`, `delete_time_entry`, `start_timer`, `stop_timer` and `update_active_timer` get a shared guard: if the target date falls inside a submitted or approved period for that member and workspace, the action is refused with a clear message. This is enforced in the database, not just by hiding buttons.

## 4. Approval, rejection, reopen

- `approve_timesheet(id)` — sets approved status/timestamp/actor and marks period entries `approved`, keeping them locked with `lock_reason = 'timesheet_approved'`.
- `reject_timesheet(id, reason)` — reason required; sets rejected status/timestamp/actor/reason, sets period entries to `rejected` and clears `locked_at` / `lock_reason` so the member can fix and resubmit.
- `reopen_timesheet(id, reason)` — owner/admin only, reason required; returns the timesheet to draft, clears approval state and unlocks entries back to draft.

Role hierarchy enforced inside these functions:

- Owner: any timesheet in the organization, including their own.
- Admin: manager / member / guest timesheets in permitted workspaces; never owner or another admin.
- Manager: member / guest timesheets in permitted workspaces; never their own, and never manager/admin/owner.
- Member, guest, and team-lead-only users: no approval rights.

Every action writes an audit event (`timesheet_submitted`, `timesheet_resubmitted`, `timesheet_approved`, `timesheet_rejected`, `timesheet_reopened`) with actor, target member, period and reason. History is never deleted — these events are also the foundation for future notifications.

## 5. My Time (`/time`)

For the selected week the header shows the weekly total plus the timesheet state:

- Draft or rejected: a "Submit timesheet" button (rejected also shows a banner with the rejection reason).
- Submitted: "Awaiting approval" with a lock indicator.
- Approved: approved badge with lock indicator.

While submitted or approved, add / edit / delete controls and timer start for that week are hidden or disabled, and locked rows show a lock icon. Rejected weeks return to normal editing, then can be resubmitted.

## 6. Team Time approval (`/team/time`)

Adds an approvals table for authorized roles: member, weekly total, status, submitted at, actions. Status filter: all / draft / submitted / approved / rejected. Approve, Reject and Reopen buttons appear only where the signed-in role is actually allowed to use them.

"Review" opens a read-only drawer: member, week, total hours, capacity, daily totals, and a Project → Task → Entry breakdown showing date, duration, description, note and source. Approve / Reject (with required reason) act from the drawer footer; the reviewer cannot edit entries there.

Switching organization or workspace clears cached approval data.

## 7. Verification

Rollback-only database tests covering all 23 listed checks: submission and locking, blocked edits in a locked week, active-timer block, manager/admin/owner approval boundaries, self-approval refusal, cross-tenant refusal, rejection requiring a reason and unlocking, resubmission, reopen rules, audit retention, and totals matching raw time entries. Plus a TypeScript check, a build, and route checks for `/time` and `/team/time`.

Work stops after Stage 12 — no reports or dashboard analytics.
