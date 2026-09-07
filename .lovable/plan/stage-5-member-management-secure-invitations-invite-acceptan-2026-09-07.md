# Stage 5 — Member management, secure invitations, invite acceptance

Owners and admins can invite people by email, manage everyone in the organization, and invited people can join by opening a secure link. No emails are sent yet: after creating an invitation, the admin copies the link and shares it. Everything security-critical is enforced in the database, not the screen.

## What you'll be able to do

**Team > Members (production screen)**
- Real list of everyone in the organization: avatar, name, email, role, employment type, job title, teams, workspace access, status, joined date.
- Search by name/email; filter by role, employment type, status, team, workspace; paged loading so it stays fast with hundreds of members.
- Rates and any login/account data are never shown here.
- Member details panel with actions, each shown only when allowed: edit role / employment type / job title, manage workspace access, manage teams, suspend, reactivate, remove.
- The owner can never be demoted, suspended or removed. Admins can't touch the owner or other admins. Everyone can see their own membership but not edit their own role.

**Invitations**
- "+ Invite Member" (owners and admins only): email, role, employment type, workspace access (active workspace preselected, multiple allowed), optional job title, optional teams from the chosen workspaces.
- Owner may invite Admin/Manager/Member/Guest; Admin may invite Manager/Member/Guest. Never Owner.
- Pending invitations list: email, role, employment type, workspaces, invited by, sent at, expires at, status, plus Resend and Revoke.
- After creating or resending, a one-time "Invitation link" appears with a copy button. It is shown once and never logged.
- Invitations expire after 7 days. Resending issues a brand-new link and kills the old one. Revoking keeps the record but disables the link.
- Inviting someone who is already an active member is refused with "This person is already a member of this organization." A second invite to a pending address updates the existing one instead of piling up duplicates.

**Accepting an invitation (`/invite/$token`)**
- Works signed in or signed out. Shows organization name, role and inviter only after the link is validated server-side.
- Signed out: Create Account or Sign In, with the invitation remembered across the whole flow and the email prefilled and locked.
- Signed in with the wrong account: clear message naming the invited address plus "Sign out and use another account". Forwarded links can't be used by anyone else.
- Accepting joins the organization, workspaces and teams in one all-or-nothing step, then switches to the new organization, picks a workspace and lands on the dashboard. Double-clicking Accept cannot create duplicates.
- People who already have an account never get a second account, and joining a second organization leaves their first one untouched.
- Clear states for invalid, expired, revoked, already accepted, wrong account, and network/acceptance failure — no raw database errors.

## Technical plan

**Migrations**
1. `profiles.email` (citext-style normalized text, unique-insensitive index); update `handle_new_user()` to populate it and backfill existing rows from `auth.users`.
2. `organization_invitations`: add `job_title`, make `token_hash`/`expires_at` effectively required for new rows, partial unique index on (organization_id, lower(email)) where status = 'pending'.
3. New `organization_invitation_workspaces` and `organization_invitation_teams` (id, invitation_id, workspace_id/team_id, created_at, unique pair) + GRANTs to authenticated/service_role + RLS restricting reads/writes to owner/admin of the invitation's organization; SECURITY DEFINER functions do the writes.
4. SECURITY DEFINER RPCs (all derive the actor from `auth.uid()`, validate role rules, cross-tenant ownership of workspaces/teams, and write audit rows):
   - `create_organization_invitation(email, role, employment_type, job_title, workspace_ids[], team_ids[])` → returns invitation id + raw token once. Token = `gen_random_bytes(32)` hex, stored only as `encode(digest(token,'sha256'),'hex')` via pgcrypto.
   - `resend_organization_invitation(invitation_id)` → rotates token, extends expiry 7 days, audit `invitation_resent`.
   - `revoke_organization_invitation(invitation_id)` → status `revoked`, audit.
   - `get_invitation_preview(raw_token)` — the only function callable by `anon`; returns organization name/logo, role, inviter display name, invited email, expiry, and a status string. Nothing else. Marks pending-but-past-expiry as expired.
   - `accept_organization_invitation(raw_token)` — authenticated; matches `auth.jwt() ->> 'email'` case-insensitively to the invitation, creates/activates the membership, workspace memberships, team members, `member_work_settings`, marks invitation accepted, audits `invitation_accepted`, returns `already_accepted` safely on repeat. Row locks on the invitation prevent double-accept races.
   - `set_member_status(membership_id, status)` for suspend/reactivate/remove, `update_member_details(...)`, `set_member_workspace_access(...)`, `set_member_teams(...)`, all with owner/admin protection and audit events (`member_suspended`, `member_reactivated`, `member_removed`, `workspace_access_added/removed`, `team_membership_added/removed`).
   - Suspend/remove stops any `active_timers` row for that membership, converting it into a `time_entries` row with source `admin_adjustment` and audit metadata; historical time/comments/assignments are never deleted.
   - `active_member_count(organization_id)` helper counting only active memberships.
5. No RLS is loosened; no `anon` SELECT is added to `organization_invitations`.

**Frontend**
- `src/lib/members/*.ts` — typed wrappers around the RPCs and a paged members query (memberships + profiles + team/workspace joins only).
- `src/components/app/org-members.tsx` rewritten into the full members table with filters, search, pagination, detail drawer, and action dialogs; existing `usePermissions` capabilities gate every control.
- New `invite-member-dialog.tsx`, `pending-invitations.tsx`, one-time link display component.
- New public route `src/routes/invite.$token.tsx` (SSR-safe, calls the preview RPC via a public server function) with all the states above; `login.tsx`/`signup.tsx` accept an `invite` search param, prefill/lock the email, and return to the invite page afterwards.
- Invitation URLs are built from a single `appUrl()` helper (origin-based, override via env) — no hardcoded preview domain.
- After acceptance, `OrganizationProvider.refresh()` runs, the new organization becomes active with a valid workspace, and cached tenant queries are cleared.

**Verification**
- SQL harness in a rolled-back transaction covering all 30 required tests (invite role rules, cross-tenant workspace/team rejection, hash-only storage, preview surface, anon SELECT denial, email mismatch, expiry, revoke, token rotation, double-accept, multi-org membership, suspend/reactivate/remove access + history, workspace/team changes), plus typecheck and a production build; results reported per test.

## Not in this stage
Stripe/seats, custom roles, ownership transfer, Asana/ClickUp, notification center, manager editing others' time, real email delivery (link copy only for now).
