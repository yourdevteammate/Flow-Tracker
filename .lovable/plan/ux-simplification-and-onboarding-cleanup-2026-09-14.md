# UX simplification and onboarding cleanup

Frontend/presentation phase only. No database rebuild, no RLS or permission changes, no removed backend capability. Wording stays "Organization". Invitations stay copy-link (no email sending in this phase).

## 1. Signup and company setup

- Signup keeps Full Name, Work Email, Password.
- Company setup (currently `/onboarding`) is trimmed to Organization name, Timezone, Currency. Workspace name is no longer asked — the setup always creates "Main Workspace" behind the scenes (the existing creation call already accepts a workspace name, so we just stop showing the field).
- Week-start moves out of first-run setup into organization settings, where it already exists.
- After setup: optional "Invite your teammates" step, then the dashboard.

## 2. Optional invite step during onboarding

- New step after company setup: several email boxes plus "Add another" and a "Skip for now" link.
- Each invite uses fixed simple defaults: role Member, employment type Employee, Main Workspace, no team.
- Each created invitation shows its copy link so the owner can send it directly.

## 3. Single-workspace organizations hide workspace UI

- When an organization has exactly one workspace, the workspace switcher, "Add workspace" action, and workspace labels are hidden from the sidebar and header.
- The moment a second workspace exists (created from Settings), the switcher reappears. Multi-workspace support is untouched underneath.
- Workspace creation moves out of the everyday switcher into organization settings.

## 4. Simpler invite dialog

- Default dialog: Email + Role only, with plain-language role descriptions (Member, Manager, Admin, Guest). Owner is never offered.
- Employment type, job title, workspace access, and teams move behind a collapsed "More options" section, pre-filled with the simple defaults so nothing is mandatory.
- On success the copy link is shown as it is today, with clearer wording that the link should be sent to the person.

## 5. Invited-user flow

- Invitation page leads with "You've been invited to join {Organization}" plus inviter, role, and expiry.
- No account: "Create account" with the invited email pre-filled and locked; only Full Name and Password are asked. After signup the invitation is accepted automatically, the organization becomes active, and the person lands on the dashboard.
- Existing account: "Sign in to join {Organization}". After sign-in, the invitation is accepted, the organization is added, made active, and the person lands on the dashboard.
- Invited people never pass through company-creation setup. They see a short "Welcome to {Organization}" state before the dashboard.
- No organization ID, workspace ID, or invitation code is ever typed by the user.

## 6. People page and teams

- Main table columns: Name, Email, Role, Team(s), Status, Actions. Technical fields drop out of the main view.
- Member detail keeps Role, Team, Employment type, Workspace access, Status, with the advanced parts in a secondary block.
- Team membership stays optional everywhere; nothing blocks a person with no team from projects, tasks, or time.

## 7. Role-aware navigation

Sidebar contents by role (built from existing capability checks, no new permissions):

- Member: Home, My Tasks, Projects, My Time
- Guest: Home, Projects, My Time
- Manager: the Member set plus Team Time, Reports, People, Teams
- Owner/Admin: the Manager set plus Integrations, Settings, Billing

Sections and rows a role cannot use are hidden rather than shown disabled.

## 8. Role-aware home

- Member/Guest home: active timer, my time today, my tasks, my projects, upcoming deadlines. No other people's time.
- Manager home adds team-currently-working, team time summary, timesheet status, workload.
- Owner/Admin home adds the organization-level summaries already on the page.
- This is a visibility split over the existing dashboard panels, not a new dashboard.

## 9. Complexity removed from normal use

Duplicate organization/workspace selectors, workspace pickers for single-workspace companies, membership terminology, internal IDs in UI copy, mandatory team selection, and mandatory advanced invite fields. All backend capability remains.

## Technical notes

- Touched files: `src/routes/onboarding.tsx`, `src/routes/signup.tsx`, `src/routes/invite.$token.tsx`, `src/routes/login.tsx`, `src/routes/dashboard.tsx`, `src/routes/team.index.tsx`, `src/components/app/invite-member-dialog.tsx`, `src/components/app/member-detail.tsx`, `src/components/app/shell.tsx`, `src/components/app/nav/nav-config.ts`, `src/components/app/nav/panel.tsx`, `src/components/app/create-workspace-dialog.tsx` usage, `src/routes/settings.tsx`.
- No migrations, no RPC changes, no RLS or grant changes. Existing `create_initial_organization`, `create_workspace`, invitation preview/accept, and member RPCs are reused as-is.
- Navigation gating extends the existing `NAV_SECTIONS` capability filter with role-level visibility; page-level guards stay in place.
- Verification: typecheck and build, plus browser checks of `/`, `/login`, `/signup`, `/onboarding`, `/invite/:token`, `/dashboard`, `/team` where a session allows. Authenticated end-to-end checks are limited because Supabase here is externally managed; anything unverifiable will be reported as such.

## Out of scope

Invitation emails (copy-link only, by your decision), billing/plan screens beyond the existing nav entry, and any backend rework.
