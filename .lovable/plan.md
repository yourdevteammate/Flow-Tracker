# Stage 4 — Production Role + Permission Engine

Roles from `organization_memberships.role` (owner/admin/manager/member/guest) become the single source of truth for what each person sees and can do. Supabase stays the real security boundary; the frontend only hides, disables, and avoids pointless requests.

## Important context about today's app

Pages (dashboard, projects, team, planner, reports, expenses, invoices, clients) still read the local seeded demo dataset from Stage 1–3; only auth, organizations, workspaces and profiles come from the database. So Stage 4 delivers:

- a real, capability-driven permission engine wired to the active membership,
- real database work for the one area that must be real to be secure: **member listing and role changes**,
- permission-correct UI everywhere else on top of the existing local data (no team-wide time shown to members, no financial figures to managers, etc.).

Full migration of every page to live Supabase queries is not part of this stage; where a page still reads local data, the permission gates are applied at the data-selection level (we don't compute or render other people's time for a member) rather than by hiding numbers with styling.

## 1. Capability model and permission engine

New `src/lib/permissions/` module (replacing the old prototype `src/lib/permissions.ts` role helper):

- `types.ts` — `OrganizationRole`, `ProjectRole`, and a `Capability` string union: `organization.manage`, `organization.settings.manage`, `organization.billing.manage`, `workspace.manage`, `members.view`, `members.manage`, `members.roles.manage`, `teams.manage`, `projects.create`, `projects.manage`, `projects.view_private`, `tasks.create`, `tasks.manage`, `time.view_own`, `time.view_team`, `time.edit_own`, `time.edit_others`, `timesheets.approve`, `financials.view`, `financials.manage`, `clients.manage`, `planner.view`, `planner.manage`, `reports.view`, `expenses.view`, `invoices.view`, `integrations.manage`, `apps.manage`, `audit.view`.
- `matrix.ts` — pure `ROLE_CAPABILITIES: Record<OrganizationRole, Capability[]>` following the stage brief: owner full; admin everything operational except ownership/billing-owner actions; manager operational + `time.view_team` but no `financials.view`, no role management, no `time.edit_others`; member own-time + collaboration only; guest own-time + explicitly shared projects only.
- `checks.ts` — pure typed functions taking explicit context, e.g. `canCreateProject({ role, allowMemberProjectCreation })`, `canManageProject({ role, projectRole, visibility, isProjectMember })`, `canCollaborateOnProject(...)`, `canViewTeamTime`, `canEditOtherUsersTime`, `canViewFinancialData`, `canChangeMemberRole({ actorRole, targetRole })`, plus the rest of the list in the brief. No globals, unit-testable.

`usePermissions()` hook resolves the role from `activeOrganizationMembership` (via the existing organization context) plus organization settings, and returns capability booleans and the contextual functions. Because it derives from the active membership, switching organizations recalculates everything automatically.

## 2. Removing demo/hardcoded role logic

- Delete the old `permissionsFor(member)` local-role path and the `owner/admin/supervisor/member/limited` prototype vocabulary; components consume `usePermissions()` instead.
- Local seeded members remain as content, but the acting user's role always comes from the session membership. No role override via localStorage, query params, or UI.

## 3. Organization settings

Load `organization_settings` for the active organization into the organization context (RLS-scoped) so `allow_member_project_creation`, `allow_manual_time`, and `allow_member_time_editing` drive real UI behaviour, refetched on org switch.

## 4. Guards

- `<Can capability="projects.create">…</Can>` component and `<RequirePermission>` route wrapper.
- Every gated route (`/team`, `/clients`, `/planner`, `/reports`, `/expenses`, `/invoices`, `/apps`, `/settings`) wraps its content in the guard and renders a friendly "You don't have permission to access this area" page with a link back to the dashboard — never a sign-out, never a redirect loop.
- Sidebar and mobile nav build their item list from capabilities plus enabled app modules.
- Nothing privileged renders before permissions resolve: the existing route gate already blocks until session + membership load; the permission hook reuses that gate.

## 5. Page behaviour

- **Dashboard** — member/guest see only own timer, own tracked time, own assigned work; team/live-timer/financial sections computed and rendered only for `time.view_team` / `financials.view`.
- **Projects** — New Project only with `projects.create`; project settings/members/archive only with project-level management rights (org role OR `project_members.project_role`); money columns behind `financials.view`; guests see only explicitly shared projects.
- **Team** — members/guests have no access; managers get the directory + Team Time (read-only, no edit/delete of others' entries); owner/admin get approvals and rates.
- **My Time** — always the current membership's own entries; no "view someone else's time" selector for member/guest.
- **Clients / Planner / Reports** — manager gets operational views without cost/billable/profit fields; member/guest have no page access.
- **Expenses / Invoices / Apps** — owner/admin only.
- Permission-aware empty states ("No projects are available yet." instead of "Create your first project" when the user can't create).
- Hide when the user fundamentally lacks permission; disable with a reason when it is a temporary state.

## 6. Members management + secure role change

- Team → Members reads real rows from Supabase (`organization_memberships` joined to `profiles`, plus `member_work_settings` rates only when `financials.view`), showing avatar, name, email, role badge, employment type, job title, teams, status.
- New migration adding `public.change_organization_member_role(membership_id uuid, new_role app-role)`: SECURITY DEFINER, derives the actor from `auth.uid()`, resolves the actor's active membership in the target's organization, enforces transitions (owner may set admin/manager/member/guest; admin may set manager/member/guest only, and may not touch owner or other admins; everyone else rejected), blocks self-escalation and any change to the last/active owner, applies the update, and writes an `audit_logs` row (`member_role_changed`, old/new role, real actor membership). Frontend never updates `organization_memberships.role` directly.
- A companion database guard (trigger) rejects direct role updates that would demote/remove an owner or escalate a role outside the RPC, so a crafted request cannot bypass the rules.
- Supabase permission errors are translated to "You don't have permission to perform this action."; raw Postgres text is logged for developers only.

## 7. RLS review and tests

Re-review Stage 2 policies against the finalized role behaviour. Any needed adjustment ships as a new forward migration — no disabling RLS, no `USING (true)`, no anonymous grants.

Verification: SQL harness (fixtures created and rolled back) plus a browser pass covering the 15 required tests — owner/admin/manager/member/guest access, private project access before and after `project_members`, org member + project owner, `allow_member_project_creation` on/off, time privacy between two members, manager read-only team time, the three escalation attempts (all must fail), cross-tenant isolation, manual route bypass, organization switching recalculation, and financial privacy. Finish with a typecheck, production build, and a console-error check.

## Not in this stage

Invitations and invite emails, Stripe/subscriptions, Asana/ClickUp, Google OAuth, custom roles, manager time editing, advanced approvals.
