# Back / forward navigation on the sign-in screens

Add simple back-and-forward navigation to the account screens (sign in, create account, forgot password, reset password, invitation) so people can move between them without using the browser buttons.

## What changes

- A small "Back" button with a left arrow appears in the top-left of the white card on every account screen.
- A matching "Forward" button appears next to it, greyed out when there is nothing to go forward to.
- Both buttons use the app's existing history, so pressing Back from "Create account" returns to "Sign in" exactly as expected.
- On the very first screen someone lands on (no earlier page in this tab), the Back button is hidden instead of doing nothing.
- Existing links such as "Forgot password?", "Create account" and "Sign in" stay exactly as they are.
- Nothing outside the account screens changes: the main app pages keep their current sidebar navigation.

## Where it appears

Sign in, Create account, Check your email, Forgot password, Set a new password (and its expired / updated states), Invitation screens, and the first-time organization setup screen.

## Technical notes

- Add an optional back/forward control row to `src/components/auth/auth-shell.tsx` so every screen that uses `AuthShell` picks it up in one place; no per-route duplication.
- Use TanStack Router's `useRouter()` with `history.back()` / `history.forward()`, plus `history.length`/`canGoBack` to decide whether to show or disable each button.
- Styled with existing tokens (ghost icon buttons, `lucide-react` `ArrowLeft` / `ArrowRight`), accessible labels on both buttons.
- Allow individual screens to opt out (for example the setup screen after signup, where going back is not meaningful) via a prop on `AuthShell`.
