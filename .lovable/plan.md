# Auto-stop timers after 6 hours

Any running timer stops on its own after 6 hours. People can still stop it themselves before then.

## What people see

- A timer still counts normally. When it reaches 6:00:00, it stops and saves exactly 6 hours of time, not the extra time.
- If the app is open, the timer stops right away and shows a note: "Timer stopped automatically after 6 hours".
- If the app is closed or the person has signed out, the timer still stops in the background and saves 6 hours. When they come back, no timer is running and the 6-hour entry appears in My Time.
- The saved entry gets a short note ("Auto-stopped after 6 hours") so the person can find it and correct it if they need to.
- Stopping a timer yourself before 6 hours works the same as it does now.

## How it works

1. **Database cap:** stopping a timer never saves more than 6 hours. Even a late stop only records the first 6 hours.
2. **Background sweep:** a scheduled job runs every 5 minutes and stops any timer that has run for 6 hours or more. It saves each one as a 6-hour entry and writes an activity record. This runs on the server, so it works when nobody has the app open.
3. **In-app check:** the timer at the top of the page and the timer buttons on task rows notice when 6 hours is up. They trigger the stop, refresh the running-timer display, My Time and task totals, and show the note.

## Technical details

- One new migration, adding changes only:
  - Update `stop_timer` so the saved duration is at most `21600` seconds and `ended_at` is at most `started_at + 6h`.
  - Add a `SECURITY DEFINER` function `auto_stop_expired_timers()`. For each `active_timers` row older than 6h, it inserts the `time_entries` row (source `timer`, 6h, auto-stop note), deletes the timer and writes `audit_logs`. Only `service_role` and the scheduler can run it; normal users cannot.
  - Schedule it every 5 minutes with pg_cron, turning pg_cron on first if it is not already enabled.
- `src/components/app/global-timer.tsx` and `task-timer-button.tsx`: once elapsed reaches 21600 seconds, call `stopTimer` one time, invalidate the `active-timer`, `my-time` and `task-time-totals` caches, and show a toast. The live counter also stops at 6:00:00.
- Add a shared constant `MAX_TIMER_SECONDS = 21600` in `src/lib/time/api.ts`.
- Access rules stay the same, and the existing approval and locking rules still apply.

## Verification

Typecheck and build. In the database, backdate a test timer by 7 hours, run the sweep and confirm: one 6-hour entry, no running timer and an activity record. Then confirm a normal stop under 6 hours is unchanged.
