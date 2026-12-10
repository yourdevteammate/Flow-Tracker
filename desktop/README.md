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
