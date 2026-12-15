//! Flow Tracker desktop shell. The window loads the live web app; the web app
//! drives every native feature through the commands below and listens for the
//! `desktop://*` events this shell emits. The database stays the only source of
//! truth for timers: the shell never starts or stops anything itself.

use std::{sync::Mutex, time::Duration};

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as _};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_updater::UpdaterExt;

const APP_URL: &str = "https://flowtracker.live/dashboard";
const DEV_URL: &str = "https://id-preview--e71351a6-713c-4f5f-ae26-0c51115b9309.lovable.app/dashboard";
const TRAY_ID: &str = "main-tray";
const UPDATE_CHECK_INTERVAL: Duration = Duration::from_secs(6 * 60 * 60);

/// Hosts that open as an in-app popup so sign-in popups can message the opener.
const POPUP_HOSTS: &[&str] = &[
    "flowtracker.live",
    "www.flowtracker.live",
    "accounts.google.com",
    "connector-gateway.lovable.dev",
    "time-weave-ops.lovable.app",
];

#[derive(Default)]
struct ShortcutStore(Mutex<Option<String>>);

#[derive(Default)]
struct UpdateStore(Mutex<Option<String>>);

#[derive(Default)]
struct UpdateLock(tokio::sync::Mutex<()>);

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

#[tauri::command]
fn set_tray_timer(app: AppHandle, label: String, running: bool, can_stop: bool) -> Result<(), String> {
    let tray = app.tray_by_id(TRAY_ID).ok_or("tray missing")?;
    #[cfg(target_os = "macos")]
    {
        let _ = tray.set_title(if running { Some(label.as_str()) } else { None::<&str> });
    }
    let tooltip = if running { format!("Flow Tracker · {label}") } else { "Flow Tracker · No timer running".into() };
    tray.set_tooltip(Some(tooltip)).map_err(|e| e.to_string())?;
    if let Some(item) = app.state::<TrayItems>().stop.lock().unwrap().as_ref() {
        let _ = item.set_enabled(can_stop);
        let _ = item.set_text(if running { "Stop timer" } else { "Start timer" });
    }
    Ok(())
}

#[derive(Default)]
struct TrayItems {
    stop: Mutex<Option<MenuItem<tauri::Wry>>>,
}

#[tauri::command]
fn idle_seconds() -> Result<u64, String> {
    user_idle::UserIdle::get_time().map(|t| t.as_seconds()).map_err(|e| e.to_string())
}

#[tauri::command]
fn notify(app: AppHandle, title: String, body: String) -> Result<(), String> {
    app.notification().builder().title(title).body(body).show().map_err(|e| e.to_string())
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let launcher = app.autolaunch();
    if enabled { launcher.enable() } else { launcher.disable() }.map_err(|e| e.to_string())?;
    launcher.is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> Result<bool, String> {
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

/// Registers the toggle-timer shortcut, replacing the previous one. Empty = none.
#[tauri::command]
fn set_shortcut(app: AppHandle, accelerator: String) -> Result<(), String> {
    let gs = app.global_shortcut();
    let store = app.state::<ShortcutStore>();
    let mut current = store.0.lock().unwrap();
    if let Some(prev) = current.take() {
        let _ = gs.unregister(prev.as_str());
    }
    if accelerator.trim().is_empty() {
        return Ok(());
    }
    gs.on_shortcut(accelerator.as_str(), |app, _sc, event| {
        if event.state == ShortcutState::Pressed {
            let _ = app.emit("desktop://toggle-timer", ());
        }
    })
    .map_err(|e| e.to_string())?;
    *current = Some(accelerator);
    Ok(())
}

#[tauri::command]
fn desktop_info(app: AppHandle) -> serde_json::Value {
    let update_ready = app.state::<UpdateStore>().0.lock().unwrap().clone();
    serde_json::json!({
        "version": app.package_info().version.to_string(),
        "os": std::env::consts::OS,
        "updateReady": update_ready,
    })
}

#[tauri::command]
async fn check_for_update(app: AppHandle) -> Result<Option<String>, String> {
    install_update(&app).await
}

async fn install_update(app: &AppHandle) -> Result<Option<String>, String> {
    // Scheduled and manual checks share one download and remember it until relaunch.
    let update_lock = app.state::<UpdateLock>();
    let _guard = update_lock.0.lock().await;
    if let Some(version) = app.state::<UpdateStore>().0.lock().unwrap().clone() {
        return Ok(Some(version));
    }
    let updater = app.updater().map_err(|e| e.to_string())?;
    match updater.check().await.map_err(|e| e.to_string())? {
        Some(update) => {
            let version = update.version.clone();
            update.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
            *app.state::<UpdateStore>().0.lock().unwrap() = Some(version.clone());
            let _ = app.emit("desktop://update-ready", version.clone());
            Ok(Some(version))
        }
        None => Ok(None),
    }
}

fn start_url() -> url::Url {
    let raw = if cfg!(debug_assertions) { DEV_URL } else { APP_URL };
    raw.parse().expect("valid app url")
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--hidden"])))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .manage(ShortcutStore::default())
        .manage(UpdateStore::default())
        .manage(UpdateLock::default())
        .manage(TrayItems::default())
        .invoke_handler(tauri::generate_handler![
            set_tray_timer,
            idle_seconds,
            notify,
            set_autostart,
            get_autostart,
            set_shortcut,
            desktop_info,
            check_for_update
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            let opener = app.handle().clone();
            let started_hidden = std::env::args().any(|a| a == "--hidden");

            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(start_url()))
                .title("Flow Tracker")
                .inner_size(1280.0, 840.0)
                .min_inner_size(900.0, 600.0)
                .visible(!started_hidden)
                .on_new_window(move |url, _features| {
                    let host = url.host_str().unwrap_or_default();
                    if POPUP_HOSTS.iter().any(|h| *h == host) {
                        tauri::webview::NewWindowResponse::Allow
                    } else {
                        let _ = opener.opener().open_url(url.as_str(), None::<&str>);
                        tauri::webview::NewWindowResponse::Deny
                    }
                })
                .build()?;

            // Closing hides to the tray; the timer keeps running in the database.
            let w = window.clone();
            window.on_window_event(move |event| {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = w.hide();
                }
            });

            let toggle = MenuItem::with_id(app, "toggle", "Start timer", true, None::<&str>)?;
            let open = MenuItem::with_id(app, "open", "Open Flow Tracker", true, None::<&str>)?;
            let time = MenuItem::with_id(app, "my-time", "My time", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit Flow Tracker", true, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let menu = Menu::with_items(app, &[&toggle, &sep, &open, &time, &sep, &quit])?;
            *app.state::<TrayItems>().stop.lock().unwrap() = Some(toggle.clone());

            TrayIconBuilder::with_id(TRAY_ID)
                .icon(app.default_window_icon().cloned().expect("icon"))
                .icon_as_template(false)
                .tooltip("Flow Tracker")
                .menu(&menu)
                .show_menu_on_left_click(cfg!(target_os = "macos"))
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "toggle" => {
                        let _ = app.emit("desktop://toggle-timer", ());
                    }
                    "open" => show_main(app),
                    "my-time" => {
                        show_main(app);
                        let _ = app.emit("desktop://navigate", "/time");
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                        if !cfg!(target_os = "macos") {
                            show_main(tray.app_handle());
                        }
                    }
                })
                .build(app)?;

            tauri::async_runtime::spawn(async move {
                loop {
                    if let Err(error) = install_update(&handle).await {
                        eprintln!("Desktop update check failed: {error}");
                    }
                    tokio::time::sleep(UPDATE_CHECK_INTERVAL).await;
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Flow Tracker")
        .run(|app, event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                show_main(app);
            }
            let _ = (app, event);
        });
}
