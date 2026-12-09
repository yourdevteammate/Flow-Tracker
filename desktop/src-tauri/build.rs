const COMMANDS: &[&str] = &[
    "set_tray_timer",
    "idle_seconds",
    "notify",
    "set_autostart",
    "get_autostart",
    "set_shortcut",
    "desktop_info",
    "check_for_update",
];

fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to run tauri build script");
}
