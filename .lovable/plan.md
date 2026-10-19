# Download timesheet: choose any duration

## What changes in the Download dialog

**Date range** becomes easier to pick:

- **Quick choices:** This week, Last week, Last 7 days, Last 15 days, This month, Last month, Last 30 days, and Custom.
- **Any number of days:** a "Last ___ days" box. Type 10, 45 or 90, and the range fills in, ending today.
- **Custom range on a calendar:** click a start day, then an end day, on a two-month calendar. The From and To boxes stay too, for typing exact dates (for example 1 Oct to 15 Oct).
- A short line under the picker confirms the choice, for example "1 Oct – 15 Oct 2026 · 15 days".
- Changing a date by hand switches the choice to Custom. An end date before the start date is blocked.
- Ranges longer than one year are blocked with a message, so files stay a manageable size.

Everything else (group by, PDF / Excel / CSV / Google Sheets, team person picker) stays the same, in My Time and in Team Time.

## Technical notes

- `src/lib/time/export.ts`: add a pure `rangeFor(preset, today, weekStart, nDays?)` and `daysBetween(from, to)` helper, moving the preset logic out of the dialog.
- `src/components/app/timesheet-export-dialog.tsx`: new presets, a "Last N days" number input, a shadcn `Calendar mode="range"` in a popover (`pointer-events-auto`), a summary line, and a 366-day limit check.
- Tests in `export.test.ts`: Last 15 days ending 19 Oct = 5 Oct to 19 Oct; Last N days with N = 1 is today only; the day count for 1–15 Oct is 15; ranges over 366 days are rejected.
- No database changes.
