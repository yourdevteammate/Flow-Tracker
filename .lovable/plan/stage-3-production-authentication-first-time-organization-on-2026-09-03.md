# Stage 3 — Production Authentication + First-Time Organization Onboarding

Adds real Supabase Auth, a secure atomic onboarding transaction, and organization/workspace context on top of the Stage 1 schema and Stage 2 RLS. No RLS is weakened, no service-role key reaches the browser, no Stripe/invitations/OAuth/integrations.

Confirmed decisions: email auto-confirm is enabled (signup goes straight to onboarding, with a "Check your email" screen still implemented as a fallback path), the dashboard stays at `/`, and page content keeps using the existing local dataset while the acting identity is rewired to the real session.

## 1. Database work (one new forward migration)

- `handle_new_user()` trigger on `auth.users` (SECURITY DEFINER, `search_path = ''`, `ON CONFLICT DO NOTHING`) inserting into `public.profiles` with `id = new.id`, `full_name` from auth metadata (fallback: email local part), timezone/locale when supplied. Backfills profiles for any existing auth users.
- `public.create_initial_organization(org_name, workspace_name, timezone, currency, week_start)` — SECURITY DEFINER, `search_path = ''`, fully qualified, `EXECUTE` granted to `authenticated` only. It:
  1. Requires `auth.uid()` and an existing profile (creates it if the trigger missed it).
  2. Validates and trims the organization/workspace names, validates the timezone against `pg_timezone_names`, currency (3-letter), week start (0/1).
  3. Creates the organization with a unique slug (`acme-technologies`, `-2`, `-3`, … on collision).
  4. Creates the owner `organization_memberships` row (`role = owner`, `employment_type = employee`, `status = active`, `joined_at = now()`), the first workspace, the owner `workspace_memberships` row, `organization_settings` with the defaults listed below, and `member_work_settings` (`weekly_capacity_minutes = 2400`, onboarding timezone, `billable_rate`/`cost_rate` NULL).
  5. Writes an `audit_logs` row: `organization_created`, actor = the new owner membership, metadata `{workspace_id}`.
  6. Returns `organization_id`, `workspace_id`, `organization_membership_id`.
  All in one function body, so any failure rolls the whole thing back. No `owner_user_id` parameter exists — the caller cannot act for anyone else.
- Org settings defaults: member project creation on, manual time on, tracking without task off, member time editing on, timesheet approval off, capacity 2400.
- Auth config: enable auto-confirm email; set the recovery redirect to the app's `/reset-password` using the project's origin (no hardcoded preview URL in code — redirects are built from `window.location.origin`).

No policy is relaxed. Onboarding works because the RPC runs as definer for the bootstrap step only; every later read/write still goes through Stage 2 policies.

## 2. Auth routes and screens

Public: `/login`, `/signup`, `/forgot-password`, `/reset-password`. Authenticated-but-org-less: `/onboarding`. Everything else (`/`, `/time`, `/projects`, `/clients`, `/team`, `/planner`, `/reports`, `/expenses`, `/invoices`, `/apps`, `/settings`) stays where it is and becomes protected.

- Signup: full name, work email, password, confirm password; trimming, email/password/match validation, friendly errors, loading button, "Check your email" state when confirmation is ever required.
- Login: email + password, human-readable errors ("Incorrect email or password", "Please verify your email"), links to signup and forgot password.
- Forgot password: always shows the same generic confirmation message.
- Reset password: handles the Supabase recovery session, new + confirm password, then continues into the app.
- Onboarding: single polished step — organization name, workspace name (default "Main Workspace"), timezone prefilled from `Intl.DateTimeFormat().resolvedOptions().timeZone`, currency (USD), week start (Monday). Submit button disables while in flight to prevent double organizations.

Screens are centered card forms styled with the existing Timeflow/Chronoly tokens — no marketing landing page.

## 3. Auth and organization context

- `AuthProvider` / `useAuth()`: `user`, `session`, `profile`, `isLoading`, `isAuthenticated`, `signIn`, `signUp`, `signOut`, `resetPassword`, `updatePassword`. One `onAuthStateChange` subscriber handling `SIGNED_IN` / `SIGNED_OUT` / `TOKEN_REFRESHED` / `PASSWORD_RECOVERY`.
- `OrganizationProvider` / `useOrganization()`: `organizations`, `activeOrganization`, `activeOrganizationMembership`, `activeRole`, `workspaces`, `activeWorkspace`, `switchOrganization`, `switchWorkspace`, `isLoading`, `error`, `retry`. Memberships and workspaces are loaded from Supabase under RLS.
- Resolution: 0 orgs → `/onboarding`; 1 org → auto-select; many → restore the stored preference if it is still in the fetched (RLS-validated) list, otherwise show a selector. Stored preference is only non-secret IDs in localStorage and is always re-validated against server data.
- Switching organizations clears cached queries, re-resolves workspaces, and picks a valid workspace.

## 4. Routing behavior

A protected layout resolves the session client-side, shows a polished loading state (never a flash of protected content), and redirects:

```text
not authenticated            → /login (with return path)
authenticated, no org        → /onboarding
authenticated + org on /login|/signup|/onboarding → /
```

Guards are computed in one place to avoid redirect loops. Errors (expired session, bad refresh token, network, profile/membership/workspace load failure) render an error card with Retry and Sign out instead of an endless spinner.

## 5. Shell, identity, and demo-data cleanup

- Sidebar gains an organization/workspace switcher near the workspace name (plain label when there is only one of each).
- User menu shows avatar, full name, email, with Profile, Account settings, and Log out. Log out cancels and clears the query cache, clears org/workspace context and stored preferences, signs out, and replaces history with `/login`.
- Basic profile settings section: full name, display name, timezone, avatar URL, saved to `profiles` under RLS.
- The "act as demo member" switcher in the sidebar and settings page is removed. `useWorkspace()` now derives the acting identity from the authenticated session and the active `organization_memberships` row (its id is the membership id used by the timer and time entries); role-based UI reads `activeRole` mapped onto the existing permission helper. Page content still comes from the existing local dataset in this stage, but no page reads a hardcoded demo user, member id, or role.

## 6. Verification

Run tests 1–15 from the request: profile row on signup, onboarding redirect, atomic organization creation (all six rows present), owner role, entry to `/`, logout guarding `/projects`, returning login skipping onboarding, second user isolated from the first organization, cross-tenant reads blocked, RPC input cannot create a membership for another user or another organization, refresh restores context, password recovery, expired session shows nothing protected, no service-role key in the browser bundle, and RLS still enabled with no new anonymous policies. Browser flows are exercised with Playwright against the running app; database-level checks run as SQL in a rolled-back transaction. Then the build and Supabase linter must be clean.

## Technical notes

- New files: auth context, organization context, route files for the five auth/onboarding routes, a protected layout, and small form components; edits to the shell, workspace hook, settings page, and root route.
- The RPC is called via `supabase.rpc(...)` from the browser with the user's own session — no service-role usage anywhere client-side.
- Out of scope, as instructed: Stripe, invitations, social login, Asana/ClickUp, and moving page queries onto Supabase.
