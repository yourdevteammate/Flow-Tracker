# Flow Tracker Desktop App (macOS + Windows, Tauri v2)

## Goal
A desktop app that gives the same experience as the web app, plus things a browser can't do: a menu bar / tray timer, idle detection, global shortcuts, launch at startup, native notifications and auto-updates.

## How it works
The desktop app is a lightweight native window that loads the live Flow Tracker (flowtracker.live). Every page, feature and fix you ship on the web shows up in the desktop app right away, with no separate release. The native features sit around it.

```text
 Desktop app (Tauri v2)
 ├─ Main window ──────────► flowtracker.live (same pages, same sign-in)
 ├─ Menu bar / tray timer ◄─ running timer from the app
 ├─ Idle detection ────────► "You were away 18 min: keep / discard / reassign"
 ├─ Global shortcut ───────► start / stop timer from anywhere
 ├─ Notifications ─────────► new client requirements, draft emails, long timers
 └─ Auto-updater ──────────► checks for new desktop versions
```

## Features (all in the first release)
1. Main window: the full app, sign-in remembered between restarts, window size/position remembered.
2. Menu bar (Mac) / tray (Windows): live timer such as `1:24:12 · Alpine Recruiting`, menu with Stop, Switch to recent task, Open Flow Tracker, Quit.
3. Closing the window keeps the app (and timer) running in the tray.
4. Idle detection: after N minutes away (default 10, set in Settings → Desktop) while a timer runs, on return ask Keep, Discard idle time, or Stop at the moment you left.
5. Global shortcut: Cmd+Shift+T / Ctrl+Shift+T toggles the timer; changeable in Settings → Desktop.
6. Launch at startup: on/off in Settings → Desktop.
7. Native notifications: new client requirements, new status-email drafts, timer running over 8 hours.
8. Gmail connection and other sign-in popups open correctly inside the desktop app.
9. Auto-update: the app checks for new versions on launch and installs them on restart.
10. Download page at flowtracker.live/download with Mac and Windows installers.

## What you'll need to provide
- Apple Developer account ($99/year) for a signed, notarised Mac app (otherwise Mac shows "unidentified developer").
- Windows code-signing certificate (otherwise Windows SmartScreen warns on install).
- A GitHub repository connection: installers are built by GitHub Actions on Mac and Windows machines, since they can't be built here.
These can come after the first unsigned test builds.

## Build order
1. Desktop project folder with Tauri v2 config, app icons and the main window.
2. Web app side: detect "running in desktop", a bridge that reports the running timer and accepts start/stop commands, Settings → Desktop panel (shown only in the desktop app).
3. Tray / menu bar timer and close-to-tray.
4. Idle detection prompt, global shortcut, launch at startup.
5. Native notifications wired to existing requirement / draft counts.
6. Popup sign-in handling (Gmail connect).
7. GitHub Actions workflow producing .dmg (Apple Silicon + Intel) and .msi/.exe, plus updater manifest.
8. Download page.

## Technical details
- `desktop/` folder: `src-tauri/` (Rust, `tauri.conf.json`), window `url` = `https://flowtracker.live`; dev config can point at the preview URL. Not part of the web build.
- Plugins: tray-icon (core), `plugin-global-shortcut`, `plugin-autostart`, `plugin-notification`, `plugin-updater`, `plugin-window-state`, `plugin-single-instance`, `plugin-opener`. Idle time via a small Rust command (`user-idle` crate: macOS `CGEventSourceSecondsSinceLastEventType`, Windows `GetLastInputInfo`).
- Remote content gets Tauri IPC only for the `flowtracker.live` origin through a capability with `remote.urls`; no other site can call native commands.
- Web side: `src/lib/desktop/bridge.ts` guarded for SSR (`window.__TAURI_INTERNALS__`), uses `@tauri-apps/api` dynamically imported on the client only. Timer state flows from the existing timer queries (`TIMER_QUERY_KEYS`); start/stop goes through `switchTimer` / existing stop, so the database stays the single source of truth.
- Idle "discard" / "stop at moment left" use the existing stop path with an explicit end time; needs a check that the current stop RPC accepts an end time, otherwise a small new RPC that respects period locks.
- Desktop preferences (idle minutes, shortcut, autostart) stored in `user_ui_preferences` via `useUiPreference`, not local storage.
- OAuth popups: `on_new_window` handler opens a child webview for allowed sign-in hosts so `window.opener` messaging keeps working; other links open in the default browser.
- Supabase session persists in the webview's storage between launches (same as browser).
- CI: `tauri-apps/tauri-action` matrix (macos-latest universal, windows-latest), signing secrets in GitHub, release assets + `latest.json` for the updater, signed with a Tauri updater key.
- Limitation: Lovable's preview can't run the desktop shell; native parts are verified through CI builds and manual testing on a real Mac/PC. Web-side bridge logic gets unit tests.

## Optional ideas
- Offline mode (bundle the UI, queue timer actions) — much larger job given the server-rendered stack.
- Mac App Store / Microsoft Store listing.
- Linux build (same pipeline, almost free).
