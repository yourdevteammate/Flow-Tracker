# Daily AI check for client status emails

## What changes
- A new default schedule, **Daily AI check**. Once a day the AI looks at each project's finished tasks and posted updates since the last email that was sent. It decides whether there is enough to share with the client, such as a finished feature or a meaningful chunk of work.
  - If yes, it writes a draft and alerts the project owner with the bell and the tab count.
  - If no, nothing happens and it checks again the next day.
- Emails are still never sent automatically. The owner reviews the draft and presses Send.
- Each draft shows a short reason from the AI, such as "Login and dashboard features finished".
- The existing choices (weekly, twice a week, off) and the Generate email button stay as they are. "When work is completed" is replaced by the daily check, and projects using it switch over.

## Flow
```text
once a day, per project (not set to off)
  -> collect finished tasks + updates since the last sent email
  -> nothing new? stop
  -> AI: "worth telling the client?"  no -> stop (check again tomorrow)
                                      yes -> write draft + reason
  -> alert owner (bell + tab badge) -> owner reviews -> Send
```

## Technical details
- Cadence value `daily_ai` replaces `feature` (migration updates the check constraint and existing rows; default becomes `daily_ai`). Add a `reason text` column to `client_status_emails` and a `last_ai_check_at` column to settings.
- `automaticDraftDue` for `daily_ai`: there is new activity since the last draft, and no AI check has run today (UTC). The result of each check is saved in `last_ai_check_at` so the hourly job runs it only once a day.
- The AI decision is one structured call (`openai/gpt-6.1-sol`, strict schema `{ worth_sending, reason }`) run before writing the email. Only a "yes" leads to the existing draft writer, which also stores the reason.
- The run happens inside the existing hourly `/api/public/client-email/sync`, so no new scheduler is needed.
- Tests: once-a-day rule, skipping when there is no new activity, and the migrated cadence label.
