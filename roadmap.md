# End-to-end reliability pass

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
