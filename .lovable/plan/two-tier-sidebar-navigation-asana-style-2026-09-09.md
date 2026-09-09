# Two-tier sidebar navigation (Asana-style)

Replace the single sidebar with a slim icon rail plus an expandable panel. Every page stays exactly where it is — only the way people reach it changes. No permission, data, or backend changes.

## Rail sections and where today's pages land


| Rail icon | Panel contents (existing pages)                                                                   |
| --------- | ------------------------------------------------------------------------------------------------- |
| Home      | Dashboard, Favorites, recent projects                                                             |
| Time      | My Tasks, My Time (List / Weekly timesheet), running-timer indicator                              |
| Team      | Team Time, Timesheet Approvals (Team Time's approvals tab), Reports shortcut                      |
| Work      | Project list grouped by team with search, Teams, Clients, "+ New project"                         |
| Analyze   | Reports, plus Expenses and Invoices where the plan/role allows them                               |
| Workspace | Connected providers with sync status, Manage integrations                                         |
| People    | Members, Invitations, Teams management                                                            |
| More      | Organization settings, workspace switcher, Planner, Apps, Billing (placeholder), Profile, Log out |


Pages not named in the brief (Clients, Planner, Apps, Expenses, Invoices) are folded in above so nothing becomes unreachable.

## Visibility rules

Each rail icon and each panel row reuses the same capability checks the current sidebar already uses — nothing new is invented:

- Time rail: only when the person can see team time; Approvals row only when they can approve.
- People rail: only for owners/admins.
- Reports rail: only when reports are permitted for that role.
- Integrations rail: only for those who can manage integrations.
- A rail icon disappears entirely when none of its panel rows are permitted.
- Guests/Members see Home, My Work, Projects and More only.

## Behaviour

- Rail always visible; panel can be pinned open or set to auto-hide, and the choice is remembered across page loads and reloads (stored in the browser alongside existing preferences).
- Opening any page directly by URL highlights the matching rail icon and panel row.
- No organization or workspace selected: rail shows Home and More, panel shows a short "choose a workspace" message instead of an error.
- Narrow screens: rail collapses to icons, the panel opens as an overlay, and the existing bottom bar stays for phones.
- Active states use the theme's existing accent; no new colours, fonts or icon sets.

## Technical notes

- New `src/components/app/nav/` holding `rail.tsx`, `panel.tsx`, and a `nav-config.ts` describing rail sections, their rows, capabilities, and route-prefix matching for active state.
- `src/components/app/shell.tsx` swaps its single `Sidebar` for rail + panel; the header, global timer, and mobile nav stay as they are.
- The organization/workspace switcher component moves unchanged into the More panel; its logic is untouched.
- Project list in the Projects panel reads through the existing projects API hook already used by `/projects`; no new queries.
- Collapse/pin preference persisted under a new local-storage key, same pattern as the existing workspace preference.

## Verification

- Walk every existing route through the new nav and confirm each still loads.
- Check rail/panel contents for owner, manager, and member roles.
- Reload after collapsing and pinning to confirm the state sticks.
- Confirm no console errors on each page after the restructure.