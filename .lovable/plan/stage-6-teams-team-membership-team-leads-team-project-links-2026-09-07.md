# Stage 6 — Teams, team membership, team leads, team–project links

Teams become a real part of Timeflow Pro: an organization can group people into Engineering, Design, Sales and so on, give each team one or more leads, and point a project at the team responsible for it. Team leadership stays strictly separate from organization roles — being a team lead never unlocks other people's time, money data, or organization settings.

## What exists today (checked)

- `teams` already has name, description, color, workspace, soft-delete — but no `status` and no `icon`.
- `team_members` links a team to an organization membership — but has no team role field, so leads cannot be expressed.
- Access rules today let owners, admins and managers manage teams; everyone with workspace access can read them. Team leads have no concept in the database yet.
- `projects.team_id` already exists and is unused in the interface.
- The Members list already shows a Team filter and team names; the filter query is wired to `team_members`.

## Database changes (one new migration)

1. `teams`: add `status` (`active` / `archived`, default active) and `icon`; existing rows become active.
2. `team_members`: add `team_role` (`lead` / `member`, default `member`) and `updated_at` + timestamp trigger; add the unique pair (team, membership) if not already enforced.
3. New authorization helpers: `private.is_team_lead(team)` and `private.can_manage_team(team)` (owner/admin, or manager with workspace access, or lead of that team), both derived from `auth.uid()`, security definer with a locked search path, written to avoid policy recursion.
4. Updated access rules for `teams` and `team_members`: leads may update their own team's name/description/color/icon and add or remove ordinary members of that team; leads may not create teams, archive teams, touch other teams, or add/remove/promote leads. Guests get no team directory. Cross-organization access stays impossible. No existing rule is loosened; nothing is granted to anonymous callers.
5. Secure server routines, all deriving the actor from the session and writing audit events:
   - `create_team(...)` — validates workspace belongs to the organization and the actor may create there; optional initial members/leads.
   - `update_team(...)`, `archive_team(...)`, `restore_team(...)`.
   - `add_team_members(...)` — rejects members from another organization, inactive members, and members without active access to the team's workspace (returns a clear message instead of silently granting access); repeat adds do not duplicate rows.
   - `remove_team_member(...)` — removes only the team link, never organization/workspace/project/task/time records.
   - `change_team_role(...)` — owner/admin/manager only; leads cannot promote or demote anyone. Only `team_members.team_role` ever changes, never the organization role.
   - Suspending/removing a member, or revoking their workspace access, deactivates the matching team links so they stop appearing as active team participants; history is preserved.
6. Audit actions: team created/updated/archived/restored, member added/removed, lead assigned/removed, project assigned to team.

## Permission engine

Add capabilities `teams.view`, `teams.create`, `teams.manage`, `teams.manage_members`, `teams.assign_leads`, `teams.archive`, `teams.view_activity` to the existing matrix, plus context helpers `canManageTeam(team)`, `canManageTeamMembers(team)`, `canAssignTeamLead(team)` that take the person's team role into account. `usePermissions()` gains the current user's team memberships so those helpers work anywhere. No second permission system, no scattered role comparisons.

Unchanged and explicitly re-verified: a team lead who is an ordinary organization member still sees only their own time, no financial data, no organization settings, no invitations, no role management.

## Interface

- New `Teams` tab inside the existing Team section, backed by routes `/teams` (list) and `/teams/$id` (detail). No redesign of any other page.
- **Teams list**: compact table — Team, Description, Workspace, Lead(s) as an avatar stack, Members, Projects, Status, actions. Search by name/description, filter by workspace and status, server-side paging. Empty states differ for people who can create teams and people who cannot.
- **New Team dialog**: name, description, workspace (defaults to the active one), colour, optional leads and members.
- **Team detail**: header with name, workspace, member count, project count, status; tabs Overview, Members, Projects, Activity.
  - Overview: description, leads, counts, projects by status, task counts, upcoming deadlines. No tracked hours or money unless the person's organization role already allows it.
  - Members: avatar, name, email, organization role, employment type, team role, job title, status, actions. Add-members dialog searches active organization members with access to the team's workspace.
  - Projects: projects whose primary team is this one, filtered by existing project visibility — private projects stay hidden.
  - Activity: relevant audit events (actor, action, target, time) without dumping raw before/after values.
- Archive shows a warning when the team has active projects and never touches those projects. Restore is available to owner/admin/manager. No permanent delete in the interface.
- Access to a team page is checked before anything renders, so nothing flashes then disappears.

## Team filters elsewhere

- Members page: make the existing Team filter fully functional, including "Unassigned", working together with search and the other filters.
- Projects list, and Reports/Planner where a filter bar already exists: add a Team filter only, no layout changes.
- Project create/edit: optional Team selector listing active teams in the same workspace, plus "No team". A project already attached to an archived team keeps showing it marked as archived until reassigned.

## Tenant safety

All team queries are keyed by organization and workspace so switching either clears and refetches immediately — teams from the previous organization can never appear.

## Verification

Run the full 30 required checks as a temporary, rolled-back database harness plus interface checks: team creation by each role, cross-organization and no-workspace-access rejections, duplicate adds, lead promotion leaving the organization role untouched, lead limited to their own team, lead still blocked from other people's time and from settings/financials, archive/restore, multiple team membership, removal not cascading, unassigned filter, and the six project-relationship checks including private projects staying hidden. Then a full production build with all type and build errors fixed.

## Out of scope

Stripe, Asana/ClickUp, project system rebuild, advanced task system, team-scoped approvals, team-scoped time visibility, custom roles, manager scope configuration, ownership transfer.
