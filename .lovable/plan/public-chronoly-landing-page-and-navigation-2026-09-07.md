# Public Chronoly landing page and navigation

## What will change
- Add a public landing page at `/` with clear Chronoly positioning, product highlights, and calls to create an account or sign in.
- Add a responsive public header with links to the landing page sections plus Sign in and Get started actions.
- Move the current signed-in workspace overview from `/` to `/dashboard` without changing its functionality.
- Update app navigation and post-auth redirects so signed-in users land on `/dashboard`.
- Keep authentication, onboarding, permissions, timers, and existing workspace pages unchanged.

## Design direction
- Use Chronoly’s existing compact visual identity, typography, and semantic colors.
- Present the actual product experience through a polished dashboard-style visual rather than generic decoration.
- Make the public navigation usable on desktop and mobile, with accessible controls and no overlap.

## Technical details
- Create a dedicated `/dashboard` route from the current workspace overview.
- Replace the `/` route with the public landing page and route-specific metadata.
- Mark `/` as public in the existing route gate while preserving all current protected routes.
- Update internal links and successful auth/onboarding/invitation redirects from `/` to `/dashboard` where they mean the signed-in workspace.
- Verify `/`, `/login`, and `/dashboard` in the browser at desktop and mobile sizes, then check the latest build result.
