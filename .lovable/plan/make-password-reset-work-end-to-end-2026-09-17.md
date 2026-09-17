# Make password reset work end to end

Right now the reset email link lands on a page that never opens. Two things cause this: the reset page only looks for an already-established session (so it shows nothing useful when the link carries a code, a one-time token, or an error), and the allowed return addresses in Supabase need to list this app's real web addresses. There is also no way for a signed-in person to change their own password.

## What will change

**1. The "Set a new password" page actually handles the link**

The page will read whatever the email link gives it and turn it into a valid session before showing the form:

- a returned sign-in code (exchanged for a session)
- a one-time recovery token (verified as a recovery token)
- the older style access/refresh pair in the address
- an already-active recovery session (current behaviour)

While that happens the page shows a short "Checking your link" state instead of a blank screen.

**2. Honest messages instead of a dead end**

If the link is expired, already used, or was rejected, the page shows the actual reason and a "Send me a new link" button that takes the person straight back to the request form. A successful update shows a confirmation and a button into the app.

**3. Change password while signed in**

Settings → General gets a "Password" panel: current password, new password, confirm. This gives everyone a way to change their password without email at all.

**4. Return addresses in Supabase**

The reset link only works if the address it returns to is on Supabase's allow list. I'll confirm the exact list to add — the published site, the custom domain, the preview address — and give you the one place in the Supabase dashboard to paste them. This is a settings change on your side; I can't make it for you.

## Getting you back in now

Since you can't sign in at all, I can set a temporary password directly on your account so you're not locked out while the flow is being fixed. You'd change it from Settings afterwards. Tell me if you want that.

## Technical notes

- `src/routes/reset-password.tsx`: add link handling for `code` (`exchangeCodeForSession`), `token_hash` + `type=recovery` (`verifyOtp`), hash `access_token`/`refresh_token` (`setSession`), and surface `error`/`error_description` from both query and hash. Keep the recovery route exempt from `RouteGate` redirects (already the case).
- `src/lib/auth/auth-context.tsx`: `updatePassword` gains an optional current-password check path for signed-in changes; recovery path unchanged.
- `src/routes/settings.tsx`: new Password panel calling that.
- No database, RLS, or schema changes.
