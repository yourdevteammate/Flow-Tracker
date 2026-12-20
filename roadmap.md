# End-to-end reliability pass

## Current request: two-way sync with the in-house platform
- [x] Per-project sync switch, change queue, incoming endpoint, signed outgoing webhooks with retries.
- [x] Integrations tab (connect, signing secret, test message, delivery log) and project Settings switch.
- [x] Developer guide for the in-house team (Files: flow-tracker-sync-api.md).
- [ ] First real exchange with the in-house platform — waits on their team building the webhook receiver and sender.
- [ ] Signed-in walkthrough of the new screens — blocked: user-managed Supabase cannot provide an automated preview sign-in session.

## Current request: no filters by default
- [x] Projects list opens unfiltered; the saved health filter is no longer restored.
- [x] Current workspace is the default, not counted as an active filter; Reset returns to it.
- [x] Regression test for the default filter state and the active-filter count.
- [ ] Signed-in confirmation that the list opens with an empty filter count — blocked: user-managed Supabase cannot provide an automated preview sign-in session.

## Current request: deletion controls
- [x] Add permission-checked, confirmed deletion for projects, sections, and tasks.
- [x] Soft-delete project content while preserving tracked time for historical reports.
- [x] Run focused and full regression checks; document signed-in verification limits.
- [ ] Signed-in deletion walkthrough — blocked: user-managed Supabase cannot provide an automated preview sign-in session.

## Current request: fixes 13–18
- [x] Explain platform-independent two-way sync; no platform chosen or implementation requested
- [x] 13. Working integrations only and workspace-scoped integration requests
- [x] 14. Shared task row preserving each page's timer and edit behavior
- [x] 15. Unique assignee selections and keyboard/mouse verification
- [x] 16. Planner date and daily-hours validation
- [x] 17. Vitest-compatible test imports and full suite
- [x] 18. Remove obsolete Apps route and internal references
- [x] Verify changes and deliver changed-file checklist and all-18 status table
- [ ] Signed-in acceptance of requests, task edits, and planner persistence — blocked: user-managed Supabase cannot provide a preview sign-in session; automated component/unit checks and signed-out browser checks completed.

- [x] Make task assignment persistent across project lists, boards, task details, and My Work
- [ ] Repair invitation creation, link retention, list refresh, and signed-out acceptance
- [ ] Move remaining browser-only business records to shared tenant data
- [ ] Verify onboarding, clients, projects, tasks, timers, and timesheets end to end
- [ ] Verify planner, time off, expenses, invoices, reports, settings, and Asana
- [ ] Verify Owner, Manager, Member, Guest, and Platform Admin boundaries
- [ ] Add regression coverage and complete desktop/mobile/runtime/security checks

## Current request: six critical fixes
- [x] 1. Preserve task metadata on rename and retain explicit clearing
- [x] 2. Enforce one company-wide timer and preserve duplicate timer time
- [x] 3. Unify timer switching and cache refresh
- [x] 4. Correct billable member reports and CSV
- [x] 5. Distinguish current navigation from open panel
- [x] 6. Remove legacy mock database and verify clean startup
- [ ] Signed-in manual acceptance checks for the six fixes — blocked: user-managed Supabase cannot supply a preview sign-in session; database rollback tests and signed-out startup verified instead.

## Current request: fixes 7–12
- [x] 7. Read-only dashboard member drilldown
- [x] 8. Loaded, controlled settings fields
- [x] 9. Confirm the six listed destructive actions; inventory others
- [x] 10. All-weeks pending approval inbox
- [x] 11. Local calendar dates and parsing
- [x] 12. Expense validation and disabled invalid saves
- [x] Verify targeted tests, preview, and document manual checks
- [ ] Signed-in acceptance for fixes 7–12 — blocked: user-managed Supabase cannot supply a preview sign-in session; use the manual checklist.

## Current request: dashboard views
- [x] Owner-only overview read function and database access tests.
- [x] Company dashboard, personal-only dashboard and saved owner toggle.
- [x] Verify unit tests and compilation; prepare changes for commit.
- [ ] Signed-in owner/member dashboard walkthrough — blocked: user-managed Supabase cannot provide an automated sign-in session. See .lovable/reviews/dashboard-verification.md.

## Current request: client email feedback intake
- [x] Per-person Gmail connection (full access) in Settings
- [x] Client emails per project, hourly + Check now reading, AI extraction
- [x] Client Requirements tab with Accept / Merge / Dismiss, bell alerts
- [ ] Hourly schedule — waits on the owner setting up an outside scheduler to call the sync address
- [ ] Google sign-in app redirect address and publishing — waits on the workspace admin in Google Cloud
- [ ] Signed-in walkthrough — blocked: user-managed backend gives no preview sign-in

## Current request: desktop update continuity
- [x] Desktop shell, tray/menu bar timer, close-to-tray, idle prompt, shortcut, autostart, notifications, sign-in popups, updater, CI workflow, download page
- [x] Mac and Windows installers built and published in `desktop-v0.1.0`; updater key and release repository configured
- [x] Web publishes reach desktop through the live published-site shell without a new installer
- [x] Native updater checks at startup and every six hours, installs in the background, and finishes only after full quit/relaunch
- [x] Downloaded-update status persists for Settings even if the webview misses the update event
- [x] GitHub releases publish only after both Mac and Windows builds succeed
- [x] Private-repository downloads and updater manifests through the linked GitHub connection
- [x] Fix updater lock lifetime and release publishing repository selection; all eight desktop regression tests pass
- [x] Native compiler verification — isolated cargo check passed with generated icons and Linux support libraries
- [ ] Verify a real native upgrade on Mac and Windows — waits on the owner installing a newer test release on both computers
- [ ] Mac/Windows code signing — waits on Apple Developer account and Windows certificate
