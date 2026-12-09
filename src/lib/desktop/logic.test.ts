import { describe, expect, it } from "vitest";
import { idleAwayStart, newItemsSince, trayLabel, trimmedDurationSeconds } from "./logic";

describe("desktop logic", () => {
  it("formats the tray label with a trimmed name", () => {
    expect(trayLabel(5052, "Alpine Recruiting")).toBe("1:24:12 · Alpine Recruiting");
    expect(trayLabel(59, null)).toBe("0:00:59");
    expect(trayLabel(0, "A very long project name that overflows")).toBe("0:00:00 · A very long project nam…");
  });

  it("asks about idle time only past the chosen minutes", () => {
    const start = 0;
    const now = 60 * 60 * 1000;
    expect(idleAwayStart({ nowMs: now, idleSeconds: 9 * 60, idleMinutes: 10, timerStartedAtMs: start })).toBeNull();
    expect(idleAwayStart({ nowMs: now, idleSeconds: 18 * 60, idleMinutes: 10, timerStartedAtMs: start })).toBe(now - 18 * 60 * 1000);
    expect(idleAwayStart({ nowMs: now, idleSeconds: 18 * 60, idleMinutes: 0, timerStartedAtMs: start })).toBeNull();
    expect(idleAwayStart({ nowMs: now, idleSeconds: 18 * 60, idleMinutes: 10, timerStartedAtMs: null })).toBeNull();
  });

  it("never counts idle time from before the timer started", () => {
    const now = 10 * 60 * 1000;
    expect(idleAwayStart({ nowMs: now, idleSeconds: 30 * 60, idleMinutes: 10, timerStartedAtMs: now - 5 * 60 * 1000 })).toBeNull();
  });

  it("keeps only the time before leaving, capped at 6 hours", () => {
    expect(trimmedDurationSeconds(0, 25 * 60 * 1000)).toBe(1500);
    expect(trimmedDurationSeconds(0, 10 * 3600 * 1000)).toBe(21600);
  });

  it("notifies only about increases after the first check", () => {
    expect(newItemsSince(null, 5)).toBe(0);
    expect(newItemsSince(3, 5)).toBe(2);
    expect(newItemsSince(5, 2)).toBe(0);
  });
});
