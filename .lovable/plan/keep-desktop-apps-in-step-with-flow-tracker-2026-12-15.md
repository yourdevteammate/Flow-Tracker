# Keep desktop apps in step with Flow Tracker

## Intended result

- Publishing an ordinary Flow Tracker web update also makes it available to the Mac and Windows apps, without building or downloading new installers.
- Changes to the desktop shell itself are delivered through signed desktop updates.
- Desktop updates download and install in the background, but finish only after the person fully quits and reopens Flow Tracker. The app never restarts itself.

## What exists now

- The release desktop shell loads `https://flowtracker.live/dashboard`; its interface is not bundled into the installer.
- The native updater already checks when the desktop app starts, downloads and installs an available update, and asks the user to quit and reopen.
- After startup, native update checks happen only when the user presses **Check for updates** in Settings.
- The download page and updater read signed files from the private GitHub release through Flow Tracker's public desktop endpoints.
- The desktop build workflow creates a draft GitHub release, which currently requires a manual publishing step before other computers can find it.

## Changes

### 1. Preserve automatic web updates

- Keep the desktop window pointed at the published Flow Tracker site.
- Confirm that a web-only publish appears in the desktop app on its next load or reload, with no desktop version bump or installer build.
- Document that closing the window only hides it to the tray; a full quit and reopen guarantees a fresh load.

### 2. Check for native updates while the app remains open

- Retain the startup check and add a lightweight background check every six hours while Flow Tracker is running.
- Reuse the existing signed updater and private-release download path for both scheduled and manual checks.
- Download and install an available update in the background without restarting, hiding, or interrupting the app.
- If a background check fails because the computer is offline or GitHub is unavailable, leave the app running normally and try again at the next scheduled check.

### 3. Make update status reliable and clear

- Keep the downloaded-update version in native state so the status is not lost if the web page has not yet started listening for events.
- Show **Update downloaded — finish on next full launch** in Settings → Desktop app when applicable.
- Keep **Check for updates** for an immediate check and make its result distinguish between **latest version**, **update downloaded**, and **check failed**.
- When the background update completes, show a notification explaining that it will finish after **Quit Flow Tracker** from the tray/menu bar and reopening the app. Offer no automatic-restart action.

### 4. Publish native releases only after both platforms succeed

- Keep desktop releases separate from ordinary web publishes; they are needed only when native desktop code changes.
- Update the desktop workflow so the Mac and Windows jobs upload to a draft release as they do now, then a final job publishes that release only after both jobs succeed.
- If either platform fails, leave the release unpublished so the updater cannot expose a partial release with only one platform available.
- Preserve the existing universal Mac build, Windows installers, updater signatures, `latest.json`, and choice of Mac runner.
- Document the native release checklist: increment the desktop version, create the matching `desktop-v*` release tag, run the workflow, and verify that the release is published with both platforms' assets.

## Technical details

- `desktop/src-tauri/src/lib.rs`: add the recurring updater task and shared pending-update state; retain the existing no-automatic-restart behavior.
- `src/lib/desktop/bridge.ts`: expose the pending-update version through the existing desktop information/update commands.
- `src/components/app/desktop-shell.tsx` and `desktop-settings-panel.tsx`: display the downloaded-update state and accurate manual-check results.
- `.github/workflows/desktop.yml`: add a final release-publishing job gated on both platform builds.
- `desktop/README.md` and `roadmap.md`: record the web-versus-native update behavior and release checklist.
- No database or schema changes are needed. Updater signature verification and private GitHub credentials remain in place.

## Verification

- Run the existing TypeScript checks and desktop-related regression tests.
- Publish a small web-only change and confirm a fresh desktop launch shows it without a new desktop release.
- On both a real Mac and Windows PC, install the previous desktop version, release a newer test version, and confirm:
  - startup and scheduled checks find it;
  - it downloads without restarting or interrupting a running timer;
  - Settings reports that it is ready for the next full launch;
  - closing only to the tray does not finish it;
  - **Quit Flow Tracker** and reopening finishes it and shows the new version.
- Confirm a failed Mac or Windows build leaves its release unpublished, while two successful builds produce a published release with both installers and the signed updater manifest.
