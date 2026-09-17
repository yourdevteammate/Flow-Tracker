# Workspaces that are actually separate

Today every workspace shows the same projects, teams and people, because the lists are asked for "all workspaces" instead of the one currently selected. The underlying database already keeps each workspace's access separate — the screens simply ignore it. This plan makes the selected workspace the lens for the whole app, lets the owner choose who joins a workspace when creating it, and makes sure members with access to more than one workspace get the switcher too.

## 1. Choose people while creating a workspace

- The "Add workspace" window gains a **People** section listing everyone in the company with tick boxes; the creator is ticked and locked.
- On create, the chosen people are given access to the new workspace immediately.
- Teams and projects are created inside the workspace afterwards, as normal.

## 2. Each workspace shows only its own content

- **Projects**: defaults to the selected workspace instead of "All workspaces". The all-workspaces option stays available to owners/managers as a filter.
- **Teams**: same change — the list opens on the selected workspace, and new teams are created in it.
- **Clients, Planner, Expenses, Invoices, Reports, Team Time, Approvals, Dashboard**: confirmed workspace-scoped; any screen still reading company-wide gets corrected.
- **People**: keeps listing everyone in the company (your choice), with the workspace filter kept and clearly labelled.
- Switching workspace refreshes all these lists, so nothing from the previous workspace lingers.

## 3. Workspace switcher for every member

- The switcher appears for anyone with access to more than one workspace, not just owners — it is moved next to the company name in the sidebar so it is visible on narrow screens and on mobile, where it is currently hidden.
- A person with access to a single workspace sees no switcher, as today.
- If someone's access to the selected workspace is removed, the app falls back to the first workspace they can still open.

## 4. Managing workspace membership afterwards

- Each workspace row in Settings → Workspaces gets a **People** action to add or remove access later, using the existing access rules.
- The invite window keeps its workspace tick boxes, so new hires land in the right workspaces from day one.

## Technical notes

- No schema rebuild and no change to access rules. `create_workspace` already inserts the creator's `workspace_memberships` row; the new people are applied via the existing `set_member_workspace_access` RPC (or an added optional `p_member_ids` argument to `create_workspace` in a forward-only migration if a single atomic call proves cleaner).
- Workspace visibility already flows from `private.can_access_workspace`, so members only ever receive workspaces they belong to; the switcher just has to render what the context already returns.
- Frontend work: `create-workspace-dialog.tsx`, `shell.tsx` (switcher placement/visibility), `projects.index.tsx` and `teams.index.tsx` (default `workspaceId` to the active workspace), `settings.tsx` (workspace people management), plus React Query keys that must include the active workspace id so switching invalidates cached lists.
- Verification: sign in as owner and as a member in two workspaces, confirm switcher presence, confirm each workspace's projects/teams differ, and confirm a member in one workspace never sees the other's projects. Typecheck and build must pass.
