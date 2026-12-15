/**
 * Bridge to the Flow Tracker desktop shell (Tauri v2, see /desktop).
 * Every function is a no-op in a normal browser, and the Tauri API is only
 * imported on the client after detection, so SSR never touches it.
 */

export const DESKTOP_EVENTS = {
  toggleTimer: "desktop://toggle-timer",
  navigate: "desktop://navigate",
  updateReady: "desktop://update-ready",
} as const;

export function isDesktopApp(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function core() {
  return import("@tauri-apps/api/core");
}

export async function desktopInvoke<T = unknown>(cmd: string, args?: Record<string, unknown>): Promise<T | null> {
  if (!isDesktopApp()) return null;
  const { invoke } = await core();
  return invoke<T>(cmd, args);
}

export async function desktopListen<T>(event: string, handler: (payload: T) => void): Promise<() => void> {
  if (!isDesktopApp()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen<T>(event, (e) => handler(e.payload));
}

export const setTrayTimer = (label: string, running: boolean, canStop: boolean) =>
  desktopInvoke("set_tray_timer", { label, running, canStop });
export const getIdleSeconds = () => desktopInvoke<number>("idle_seconds");
export const desktopNotify = (title: string, body: string) => desktopInvoke("notify", { title, body });
export const setAutostart = (enabled: boolean) => desktopInvoke<boolean>("set_autostart", { enabled });
export const getAutostart = () => desktopInvoke<boolean>("get_autostart");
export const setGlobalShortcut = (accelerator: string) => desktopInvoke("set_shortcut", { accelerator });
export const desktopInfo = () => desktopInvoke<{ version: string; os: string; updateReady: string | null }>("desktop_info");
export const checkForDesktopUpdate = () => desktopInvoke<string | null>("check_for_update");
