# Flow Tracker Desktop (Tauri v2)

A native shell around https://flowtracker.live for macOS and Windows: tray / menu-bar timer,
idle detection, global shortcut, launch at startup, native notifications and auto-updates.
The web app detects the shell (`src/lib/desktop/bridge.ts`) and drives these features.

## Local build (on a Mac or Windows PC)
1. Install Rust (https://rustup.rs) and Node/Bun. Windows needs WebView2 (preinstalled on Windows 11).
2. `cd desktop && bun install && bun run icons`
3. `bun run dev` (loads the preview URL) or `bun run build` (installers in `src-tauri/target/release/bundle`).

## Releases (GitHub Actions: `.github/workflows/desktop.yml`)
Push a tag `desktop-v0.1.0` to build signed installers and a draft GitHub Release with `latest.json`.
Repository secrets:
- `TAURI_SIGNING_PRIVATE_KEY` — updater key from `bunx tauri signer generate`; put the public key in `tauri.conf.json` → `plugins.updater.pubkey`. Add `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` only if the private key has a password; otherwise leave that secret unset.
- macOS (optional until you have an Apple Developer account): `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`.
- Windows (optional): `WINDOWS_CERTIFICATE`, `WINDOWS_CERTIFICATE_PASSWORD`.
Set the web app secret `DESKTOP_RELEASES_REPO` (e.g. `acme/flowtracker`) so `/download` and the updater find releases. Link the GitHub connector as well: private releases are read through it, and `/api/public/desktop/asset/:id` exchanges each installer for GitHub's short-lived download URL without exposing repository credentials.

## Updates
- Ordinary web publishes need no desktop release: the desktop window loads the published site on its next load or reload. Closing the window only hides it to the tray; fully quit and reopen to guarantee a fresh load.
- Native desktop updates are checked at startup and every six hours. They download and install in the background and finish only after **Quit Flow Tracker** and reopening; the app never restarts itself. Settings shows any downloaded update waiting for the next launch.
- The release workflow keeps the GitHub release as a draft while Mac and Windows build, then publishes it only after both jobs succeed.

### Native release checklist
1. Increment `version` in `desktop/src-tauri/tauri.conf.json` and `desktop/src-tauri/Cargo.toml`.
2. Create and push the matching `desktop-v*` tag, or use **Run workflow** with an existing tag and the desired Mac runner.
3. Verify that the workflow publishes the release with the universal Mac installer, Windows installers, signatures and `latest.json`.
4. Confirm a previous desktop version downloads the update and shows the new version after a full quit and reopen.
