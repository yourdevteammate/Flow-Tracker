# Fix: everyone is being treated as the same person

## What is going wrong

Both screenshots show the same three tasks because the app is currently
identifying *every* signed-in person as the **first member of the company**
(the owner, Aliyan Shah). It is not a task-filtering problem — the filter is
working correctly, it is just being handed the wrong person.

Confirmed cause: when the app loads the list of company members, it asks the
database for "members" without saying "only mine". The database rule
deliberately lets any member of a company see the other members (needed for
People, assigning tasks, teams), so the list comes back with everyone, and the
app then picks the first row as "me". For the invited member, that first row is
the owner — so she sees the owner's assigned tasks, the owner's time, and would
act under the owner's identity anywhere personal data is involved.

Nothing is wrong with the database, the security rules, or the stored data.

## The fix

1. **Identify the signed-in person correctly.** When loading the company
   membership that represents "me", match it to the signed-in account instead of
   taking the first row returned. If no membership matches the signed-in
   account, treat it as "no membership" rather than silently falling back to
   someone else.

2. **Fail safe on personal pages.** My Tasks, My Time, timesheets, the timer and
   personal dashboard widgets should show an empty/"loading" state when the
   personal identity is unknown, never an unfiltered list.

3. **Audit every page that shows "my" data.** Walk through Home, My Work (My
   Tasks, My Time), the running timer, Timesheets, Planner ("me" rows), Team
   Time, Expenses and Invoices, and confirm each one derives the person from the
   corrected identity rather than from the first member in the company list.
   Company-wide lists (People, Teams, assignee pickers, seat counts) stay as they
   are — those are supposed to show everyone.

4. **Clear stale cached data on account switch.** Ensure signing out and signing
   in as another person in the same browser discards the previous person's
   cached lists so nothing from the previous session bleeds through.

5. **Add a regression test** covering "the active membership is the signed-in
   user's membership, not the first one returned", so this cannot silently come
   back.

## Technical detail

- `src/lib/auth/organization-context.tsx` → `loadMemberships()` selects from
  `organization_memberships` with no `user_id` predicate; the SELECT policy is
  `private.is_org_member(organization_id)`, so it returns all org members.
  `activeMembership` is then `memberships.find(m => m.organization_id === activeOrgId)`
  — the first matching row. Fix: constrain the query to `auth` user id
  (`.eq("user_id", user.id)`) and match `activeMembership` on `user_id` too.
- `useIdentity()` in `src/components/app/workspace.tsx` feeds
  `membershipId` into `fetchTasks({ assigneeMembershipId })`,
  `fetchMyTaskTotalsForTasks`, time entries and timesheets — all become correct
  once identity is correct.
- No database migration, no RLS change, no schema change.

## Verification

- Query the database to confirm each account maps to its own membership id.
- Type check, unit tests, and build.
- Note: signed-in browser testing is not available on this project, so
  verification is code/data-level plus the new regression test.
