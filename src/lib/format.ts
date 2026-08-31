import { format, startOfWeek } from "date-fns";

export const WEEK_OPTS = { weekStartsOn: 1 as const };

export function weekStartOf(date: Date | string) {
  const d = typeof date === "string" ? new Date(`${date}T12:00:00`) : date;
  return startOfWeek(d, WEEK_OPTS);
}

export const isoDate = (d: Date) => format(d, "yyyy-MM-dd");

export function parseDate(value: string) {
  return new Date(`${value}T12:00:00`);
}

/** 9045 -> "2h 30m" */
export function formatDuration(seconds: number, style: "hm" | "clock" | "decimal" = "hm") {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.round((total % 3600) / 60);
  if (style === "clock") return `${h}:${String(m).padStart(2, "0")}`;
  if (style === "decimal") return `${(total / 3600).toFixed(2)}h`;
  if (!h) return `${m}m`;
  if (!m) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatDurationEmpty(seconds: number, style: "hm" | "clock" | "decimal" = "hm") {
  return seconds > 0 ? formatDuration(seconds, style) : "—";
}

/** 3725 -> "01:02:05" */
export function formatStopwatch(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

export function formatMoney(amount: number, currency = "USD", compact = false) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: compact ? 0 : 2,
    minimumFractionDigits: compact ? 0 : 2,
    notation: compact && Math.abs(amount) >= 10000 ? "compact" : "standard",
  }).format(amount || 0);
}

export function formatHours(hours: number) {
  return formatDuration(hours * 3600);
}

/** Parses "2h 30m", "2.5", "1:30", "90m" into seconds. */
export function parseDurationInput(value: string): number | null {
  const v = value.trim().toLowerCase();
  if (!v) return null;
  const clock = v.match(/^(\d{1,3}):(\d{1,2})$/);
  if (clock) return Number(clock[1]) * 3600 + Number(clock[2]) * 60;
  const hm = v.match(/^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m)?$/);
  if (hm && (hm[1] || hm[2])) {
    return Math.round(Number(hm[1] ?? 0) * 3600 + Number(hm[2] ?? 0) * 60);
  }
  const num = Number(v);
  if (!Number.isNaN(num)) return Math.round(num * 3600);
  return null;
}

/** "9:15 AM" / "09:15" -> seconds from midnight */
export function parseClockInput(value: string): number | null {
  const v = value.trim().toLowerCase().replace(/\s+/g, "");
  const m = v.match(/^(\d{1,2})(?::(\d{2}))?(am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const mer = m[3];
  if (mer === "pm" && h < 12) h += 12;
  if (mer === "am" && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return h * 3600 + min * 60;
}

export function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]!.toUpperCase())
    .join("");
}

export function roundSeconds(seconds: number, minutes: 0 | 5 | 10 | 15 | 30) {
  if (!minutes) return seconds;
  const step = minutes * 60;
  return Math.round(seconds / step) * step;
}
