# Ownership transfer and name-everywhere

## What the data shows today (AI Teammates)
- Roles are organization-wide (owner/manager/member/guest); there is no separate workspace owner, so "workspace owner" means organization owner.
- Owners today: Aliyan S (tech@youraiteammates.com) and Rechie G. Rechie G. also has a second, duplicate manager membership.
- Alice Chen (alice@youraiteammates.com) is a manager.
- The tech member's profile has full_name "Aliyan S" but display_name set to his email. Every screen prefers display_name, so his email shows instead of his name. This is the root cause of the email-showing problem.
- The role-change function refuses to change any owner's role, so a transfer needs a new, dedicated function.

## 1. Ownership transfer (safe sequence)
New function `transfer_organization_ownership(target_membership_id)`, owner-only, in one transaction:
1. Lock the organization's memberships.
2. Check the target is an active member of the same organization.
3. Promote the target to owner first (two owners exist for a moment, never zero).
4. Demote the caller to manager in the same transaction.
5. Write an audit log entry.
Database guard trigger: refuse any change or removal that would leave an organization with no active owner.

One-off data step (migration, run once, by email):
- Alice Chen becomes owner.
- Aliyan S (tech@) becomes manager, keeping his workspace access, team memberships, assignments, timers and time history (same membership row, only the role changes, so nothing is lost or locked out).
- Rechie G.: handled as you decide (see question); the duplicate manager membership is merged into the remaining one.
- Settings → People gets a "Transfer ownership" action, owner-only, with a confirmation dialog.

## 2. Owner vs manager permissions
Manager can do everything except:
- change roles or transfer ownership
- delete a workspace
- see or edit member pay rates and costs (Module 6)
- manage finance billing/Stripe and Subscription (Module 7)

Enforcement:
- Database: role-change, ownership-transfer and delete_workspace functions require owner. Pay/cost columns (when Module 6 adds them) live in a separate owner-only table, so managers cannot read them even via direct queries. Subscription/billing tables stay owner-only.
- UI: these controls are hidden (not disabled) for managers using the existing capability checks: role menu, Transfer ownership, Delete workspace, Subscription, and future pay-rate fields.

## 3. One display name everywhere
- Rule: show profile full_name; fall back to email only when full_name is empty.
- One shared helper `personName(profile)` plus `usePersonName` hook; every API mapper and screen uses it instead of its own `display_name || full_name || ...` chain.
- Settings → Profile: a single editable "Full name" field (the separate display-name field is removed from the form so there is one source).
- Migration: clear display_name values that equal the email, and set the tech member's full_name to "Aliyan S" (already present, confirmed).

## 4. Every place a person is rendered, and coverage
Name chains to switch to the helper:
- Member lists / People: `lib/members/api.ts` (list + names map)
- Teams: `lib/teams/api.ts` (members, owners, project member names)
- Projects members: `lib/projects/api.ts`
- Assignee pickers and task rows: `lib/tasks/api.ts`, `task-assignee-picker.tsx`
- Team Time, Dashboard team snapshot, Reports, approvals inbox: `lib/team-time/api.ts`
- Invoices: `lib/invoices/api.ts`
- Splitwise and Revenue people: `routes/splitwise.tsx`, `routes/revenue.tsx`
- Signed-in identity, global timer, rail profile: `components/app/workspace.tsx`, `nav/rail.tsx` (currently shows email as the second line under the name; it stays as secondary text only)
- Task assignment emails sender name: `lib/notifications/task-emails.functions.ts`
- Comments and planner rows: covered via the membership names maps above; will be confirmed during implementation.

Emails shown on purpose (kept, they are contact details, not names): Invitations list and invite link dialog, member detail "Email" row, Org members and project/team member "Email" column, Clients, Settings account email, Platform Admin pages.

## Technical details
- New migration: transfer function, no-owner guard trigger, owner-only checks on role/delete functions, display_name cleanup, AI Teammates role data step.
- New `src/lib/people/display-name.ts` with unit tests (full_name wins; email fallback; whitespace treated as empty).
- Test: transfer leaves exactly one owner and the former owner as manager; no-owner guard rejects demoting the last owner.
