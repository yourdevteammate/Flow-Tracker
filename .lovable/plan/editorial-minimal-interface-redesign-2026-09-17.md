# Editorial Minimal interface redesign

## Design direction

Refresh the entire client portal with a restrained editorial workspace aesthetic:

- **Typography:** Instrument Serif for page titles and key numeric moments; Work Sans for navigation, tables, forms, and body text.
- **Readability:** raise the base size from the current 13.5px to a comfortable 14–15px range, enlarge small labels selectively, and preserve compact task/data rows.
- **Palette:** warm porcelain and white surfaces with ink text and a muted green accent in light mode; true inverse charcoal surfaces, soft-white text, and a brighter related green in dark mode.
- **Glass:** use subtle translucency and backdrop blur only on the primary rail, secondary navigation, top timer bar, dialogs, menus, and sticky controls. Tables and working content remain solid and crisp.
- **Shape and depth:** quiet borders, low-radius controls, softer layered shadows, clearer focus rings, and no decorative gradients or floating ornaments.
- **Motion:** short fades and small positional transitions for navigation, menus, dialogs, and row actions, with reduced-motion support.

## Navigation and shell

- Keep the existing two-left-sidebar architecture and all role-aware destinations.
- Fix the secondary sidebar close behavior by clearing both its pinned and selected/open state through one authoritative close action.
- Replace the confusing pin/unpin treatment with a familiar close control in the secondary sidebar and a single reopen control in the top bar.
- Restyle the primary rail with clearer active states, refined icon containers, consistent tooltips, and improved spacing.
- Give the workspace switcher, timer, theme control, and account menu deliberate positions and consistent alignment.
- Keep the workspace switcher visible only when useful and retain the existing permission-based navigation.
- Update mobile navigation to match the new hierarchy and improve label legibility without changing destinations.

## Global design system

- Define paired semantic light/dark tokens for canvas, elevated glass, solid surfaces, borders, overlays, accent states, status colors, and shadows.
- Update shared buttons, inputs, selects, dropdowns, popovers, tabs, dialogs, badges, tooltips, tables, and loading/empty states once so every page inherits the redesign.
- Replace generic visual treatment with a curated icon language using the existing icon library: consistent stroke weight, selective filled active states, and meaningful section icon containers.
- Increase tap targets and standardize control heights while preserving information density.
- Remove remaining hardcoded visual colors in shared app surfaces where semantic tokens can represent the role.

## Page hierarchy and content cleanup

- Remove explanatory subtitles beneath ordinary signed-in page titles across Dashboard, My Work, Projects, Team, Reports, Finance, Integrations, and Settings.
- Keep text that prevents mistakes or explains exceptional states: authentication, invitations, destructive confirmations, validation, permissions, onboarding, errors, and genuinely helpful empty states.
- Increase page-title prominence and simplify headers to title, relevant tabs, and one primary action.
- Audit duplicate or low-value buttons page by page. Keep primary workflow actions visible; move infrequent secondary actions into compact overflow menus rather than removing functionality.
- Consolidate filters into tidy toolbars with clearer grouping, aligned dropdowns, and icon-only view controls with tooltips.
- Refresh data panels, task rows, finance summaries, settings sections, side drawers, and forms to use the same spacing and hierarchy.
- Preserve every route, feature, permission check, data query, and business rule.

## Representative rollout

1. Implement the new tokens, fonts, typography scale, elevations, and shared interactive components.
2. Rebuild the app shell and both navigation bars, including the working close/reopen behavior.
3. Apply the new page-header and content rules across every signed-in route.
4. Refine high-density surfaces: project/task lists, My Tasks, My Time, Team Time, Reports, Expenses, Invoices, and Splitwise.
5. Refine settings, dialogs, drawers, dropdowns, toggles, calendars, and destructive flows without changing behavior.
6. Align authentication and onboarding visually while retaining their necessary instructional copy.

## Verification

- Check representative owner, manager, member, and guest navigation visibility in source/tests without changing permissions.
- Verify light and dark themes use paired semantic roles with readable contrast.
- Verify the secondary sidebar closes, reopens, pins, and changes sections reliably.
- Verify menus, dropdowns, dialogs, drawers, calendars, toggles, and timer controls remain usable.
- Check desktop and mobile layouts for clipping, overflow, and readable text.
- Run the existing tests and confirm the preview build has no errors.

## Scope boundaries

- UI and presentation only, except for the minimal state fix required for the broken secondary navigation close control.
- No database, RLS, permission, route, integration, or business-logic changes.
- No removal of working functionality; “extra” actions are consolidated or moved, not deleted when they serve a real workflow.
