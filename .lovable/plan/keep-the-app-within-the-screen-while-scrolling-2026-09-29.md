# Keep the app within the screen while scrolling

## Goal
Prevent the interface from shifting, clipping, or extending outside the visible screen when long project/task pages are scrolled, while preserving the current two-sidebar layout and dense task table.

## Changes
- Make the signed-in shell use the usable browser height and keep the navigation rail, secondary navigation, top timer bar, and mobile navigation within that height.
- Establish one clear vertical scroll owner for page content instead of competing page and task-list scroll areas.
- Keep wide task rows inside their content region: allow horizontal scrolling only within the task table, preserve the sticky task-name column and header, and prevent the table from widening the whole application.
- Add missing `min-width: 0`, shrink, and overflow constraints to the shell/header/content chain so long project names, controls, and task values cannot push the layout past the viewport.
- Ensure the secondary navigation remains usable on shorter screens without moving the rest of the application out of bounds.
- Apply the same containment rules to other dense list/table pages that use the shared shell, without changing their data or behavior.

## Verification
- Test a long project task list while scrolling vertically and horizontally at desktop width.
- Check the sidebar open and closed, light and dark themes, and browser zoom/short-height cases.
- Check phone and tablet widths for horizontal page overflow, clipped controls, overlapping navigation, and unreachable content.
- Confirm task editing, dropdowns, calendars, timers, and the task side panel remain usable after scrolling.
- Confirm the preview builds without errors.

## Technical details
- Prefer dynamic viewport height (`100dvh`) with a safe fallback over a rigid `100vh` shell.
- Remove the project list's nested vertical `max-height` scroller; retain a bounded horizontal overflow wrapper around the fixed-column grid.
- Keep sticky elements scoped to their intended scrolling container and use semantic theme tokens throughout.
