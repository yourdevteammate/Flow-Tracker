/** Pure rules for the desktop shell features (tested in logic.test.ts). */

export interface DesktopPrefs {
  idleMinutes: number; // 0 = idle detection off
  shortcut: string; // Tauri accelerator, "" = none
  notifyRequirements: boolean;
  notifyDrafts: boolean;
  notifyLongTimer: boolean;
}

export const DEFAULT_SHORTCUT = "CommandOrControl+Shift+T";
export const DEFAULT_DESKTOP_PREFS: DesktopPrefs = {
  idleMinutes: 10,
  shortcut: DEFAULT_SHORTCUT,
  notifyRequirements: true,
  notifyDrafts: true,
  notifyLongTimer: true,
};
export const IDLE_MINUTE_CHOICES = [0, 5, 10, 15, 30] as const;

export function isDesktopPrefs(v: unknown): v is DesktopPrefs {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return typeof o["idleMinutes"] === "number" && typeof o["shortcut"] === "string"
    && typeof o["notifyRequirements"] === "boolean" && typeof o["notifyDrafts"] === "boolean"
    && typeof o["notifyLongTimer"] === "boolean";
}

/** Timers stop at 6 hours; warn this many seconds before. */
export const LONG_TIMER_WARN_SECONDS = 5.5 * 3600;

/** Text for the menu bar / tray: "1:24:12 · Alpine Recruiting". */
export function trayLabel(elapsedSeconds: number, name: string | null): string {
  const s = Math.max(0, Math.floor(elapsedSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const clock = `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  const trimmed = name?.trim();
  if (!trimmed) return clock;
  return `${clock} · ${trimmed.length > 24 ? `${trimmed.slice(0, 23)}…` : trimmed}`;
}

/**
 * Whether the person was away long enough to ask about it.
 * Only counts time after the timer started.
 */
export function idleAwayStart(input: {
  nowMs: number;
  idleSeconds: number;
  idleMinutes: number;
  timerStartedAtMs: number | null;
}): number | null {
  const { nowMs, idleSeconds, idleMinutes, timerStartedAtMs } = input;
  if (!idleMinutes || timerStartedAtMs == null) return null;
  if (idleSeconds < idleMinutes * 60) return null;
  const leftAt = Math.max(timerStartedAtMs, nowMs - idleSeconds * 1000);
  return leftAt - timerStartedAtMs >= 1000 ? leftAt : null;
}

/** Duration to keep when trimming idle time from a stopped timer entry. */
export function trimmedDurationSeconds(startedAtMs: number, leftAtMs: number): number {
  return Math.max(1, Math.min(21600, Math.floor((leftAtMs - startedAtMs) / 1000)));
}

/** Total new items since last check, for notifications (never negative). */
export function newItemsSince(previous: number | null, current: number): number {
  if (previous == null) return 0;
  return Math.max(0, current - previous);
}
