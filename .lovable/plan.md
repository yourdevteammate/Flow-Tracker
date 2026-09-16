# Invitation link popup, and the company name in Settings

## Where does an invited person go?

Both. An invitation always adds the person to the **company (organization)** with a role
(Manager / Member / Guest), and at the same time grants access to one or more
**workspaces** inside that company. The invite form defaults to the workspace you are
currently in, and "More options" lets you pick other workspaces and teams when you have
more than one. So: the person joins your organization, and can see only the workspaces
selected on the invitation.

The plan adds a short line of text in the invite form saying exactly this, e.g.
"They'll join Zench AI and get access to Main Workspace", so it is obvious at a glance.

## Why the link popup doesn't appear after "Create invitation"

Confirmed cause: when the invitation is created, the People list also asks the app to
reload your company/workspace data. That reload briefly shows the full-screen
"Loading your workspace…" state, which throws away the People page and, with it, the
freshly created link before the popup can show. Using "Create new link" on the
Invitations tab does not trigger that reload, which is why only that path shows the link.

Fix:
- Stop reloading company/workspace data after creating an invitation — an invitation
  changes nothing about your own organization or workspaces. Only the People and
  Invitations lists refresh.
- Make the background refresh of company data non-disruptive in general, so a refresh
  never blanks the page you are on.

Result: click Create invitation → the form closes → the "Invitation created" popup opens
right away with the link and Copy link button → click Done and send the link.

## Company name in Settings

Settings → General currently shows only the **Workspace** name, so the owner never sees
the company's own name. The plan adds an **Organization** panel at the top of General:
the company name (editable by Owner/Admin, read-only for everyone else) with a short
note that this is the company everyone is invited into. Saving updates the name
everywhere it is shown (workspace switcher, invite text) without a page reload.

## Technical details

- `src/components/app/org-members.tsx`: `onChanged` no longer calls
  `useOrganization().refresh()`; it keeps the list `reloadKey` bump and forwards the
  issued invitation.
- `src/lib/auth/organization-context.tsx`: `resolve()` takes a silent/background mode so
  re-resolving does not set `isLoading` (which unmounts the route through `RouteGate`).
  Initial load keeps the loading state.
- `src/components/app/invite-member-dialog.tsx`: add the destination hint line
  ("Joins <Org> · <Workspace(s)>").
- `src/routes/settings.tsx`: new "Organization" panel in the General tab, updating
  `organizations.name` (existing RLS policy already allows owner/admin UPDATE), then
  refreshing the organization context. No migration, no RLS change.

## Verification

- Typecheck and production build pass.
- Create invitation → popup appears with a non-empty `/invite/<token>` link; Invitations
  list already contains the new row on close.
- Rename the company in Settings → name updates in the header/switcher and persists on
  reload; a Member sees it read-only.
