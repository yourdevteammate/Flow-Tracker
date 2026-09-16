# Invitation: workspace choice, link popup, and the company name in Settings

## Where does an invited person go?

Both. An invitation always adds the person to the **company (organization)** with a role
(Manager / Member / Guest), and at the same time grants access to one or more
**workspaces** inside that company. Today the form silently uses the workspace you are
currently in, and only shows a workspace list when the company has more than one — which
is why "More options" showed Teams but no workspace choice.

Change: the invite form always shows **Workspace** first inside "More options" (above
Teams), pre-selected to your current workspace, listing every workspace in the company.
Teams stay below and are filtered to the chosen workspaces. A one-line hint at the top of
the form states plainly: "They'll join <Company> and get access to <Workspace(s)>."

## Why the link popup doesn't appear after "Create invitation"

Confirmed cause: when the invitation is created, the People list also asks the app to
reload your company/workspace data. That reload briefly shows the full-screen
"Loading your workspace…" state, which throws away the People page and, with it, the
freshly created link before the popup can show. "Create new link" on the Invitations tab
does not trigger that reload, which is why only that path shows the link.

Fix:
- Stop reloading company/workspace data after creating an invitation — an invitation
  changes nothing about your own organization or workspaces. Only the People and
  Invitations lists refresh.
- Make background refreshes of company data non-disruptive in general, so a refresh never
  blanks the page you are on.

Result: click Create invitation → the form closes → the "Invitation created" popup opens
right away with the link and Copy link button → click Done and send the link.

## Company name in Settings

Settings → General currently shows only the **Workspace** name, so the owner never sees
the company's own name. Add an **Organization** panel at the top of General: the company
name (editable by Owner/Admin, read-only for everyone else) with a short note that this is
the company everyone is invited into. Saving updates the name everywhere it is shown.

## Technical details

- `src/components/app/invite-member-dialog.tsx`: always render the workspace checkbox
  list inside "More options" (remove the `workspaces.length > 1` condition), default to
  the active workspace, keep team options filtered by selected workspaces, add the
  destination hint line.
- `src/components/app/org-members.tsx`: `onChanged` no longer calls
  `useOrganization().refresh()`; it keeps the list `reloadKey` bump and forwards the
  issued invitation.
- `src/lib/auth/organization-context.tsx`: `resolve()` gains a silent/background mode so
  re-resolving does not set `isLoading` (which unmounts the route through `RouteGate`).
  Initial load keeps the loading state.
- `src/routes/settings.tsx`: new "Organization" panel in the General tab, updating
  `organizations.name` (existing RLS policy already allows owner/admin UPDATE), then
  refreshing the organization context. No migration, no RLS change.

## Verification

- Typecheck and production build pass.
- Invite form shows Workspace with the current one pre-selected; chosen workspaces are
  stored on the invitation.
- Create invitation → popup appears with a non-empty `/invite/<token>` link; the
  Invitations list already contains the new row on close.
- Rename the company in Settings → name persists on reload; a Member sees it read-only.
