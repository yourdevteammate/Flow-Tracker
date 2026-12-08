export const STATUS_EMAIL_CADENCES = ["daily_ai", "weekly", "twice_weekly", "off"] as const;
export type StatusEmailCadence = (typeof STATUS_EMAIL_CADENCES)[number];
export const CADENCE_LABEL: Record<StatusEmailCadence, string> = {
  daily_ai: "Daily AI check",
  weekly: "Weekly",
  twice_weekly: "Twice a week",
  off: "Off (only on demand)",
};
export const WEEKDAY_LABEL = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export type StatusEmailStatus = "draft" | "sent" | "discarded";
/** How far back a first email looks when nothing has been sent yet. */
export const FIRST_EMAIL_LOOKBACK_DAYS = 14;

export function isCadence(v: unknown): v is StatusEmailCadence {
  return typeof v === "string" && (STATUS_EMAIL_CADENCES as readonly string[]).includes(v);
}

/** Weekdays a cadence uses: weekly keeps one day, twice a week exactly two distinct days. */
export function normalizeWeekdays(cadence: StatusEmailCadence, days: number[]): { days: number[]; error: string | null } {
  const unique = [...new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  if (cadence === "weekly") return unique.length === 1 ? { days: unique, error: null } : { days: unique, error: "Pick one day" };
  if (cadence === "twice_weekly") return unique.length === 2 ? { days: unique, error: null } : { days: unique, error: "Pick two days" };
  return { days: unique.length ? unique : [1], error: null };
}

/** Start of the period an email covers: the last sent email, else a fixed lookback. */
export function periodStart(lastSentAt: Date | null, now: Date): Date {
  return lastSentAt ?? new Date(now.getTime() - FIRST_EMAIL_LOOKBACK_DAYS * 86_400_000);
}

/**
 * Should the hourly run draft an automatic email now?
 * - daily_ai: new activity since the last draft and no AI check yet today (UTC); the AI then decides if it is worth an email.
 * - weekly / twice a week: today (UTC) is a chosen day, nothing was generated today, and there is new activity.
 * - off: never.
 */
export function automaticDraftDue(input: {
  cadence: StatusEmailCadence;
  weekdays: number[];
  now: Date;
  lastGeneratedAt: Date | null;
  latestCompletedAt: Date | null;
  latestActivityAt: Date | null;
  lastAiCheckAt?: Date | null;
}): boolean {
  const { cadence, weekdays, now, lastGeneratedAt, latestActivityAt } = input;
  if (cadence === "off") return false;
  const sameDay = (a: Date) => a.toISOString().slice(0, 10) === now.toISOString().slice(0, 10);
  if (cadence === "daily_ai") {
    if (input.lastAiCheckAt && sameDay(input.lastAiCheckAt)) return false;
    return Boolean(latestActivityAt && (!lastGeneratedAt || latestActivityAt > lastGeneratedAt));
  }
  if (!weekdays.includes(now.getUTCDay())) return false;
  if (lastGeneratedAt && lastGeneratedAt.toISOString().slice(0, 10) === now.toISOString().slice(0, 10)) return false;
  return Boolean(latestActivityAt && (!lastGeneratedAt || latestActivityAt > lastGeneratedAt));
}

const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
export function normalizeRecipients(input: string[]): { emails: string[]; error: string | null } {
  const emails = [...new Set(input.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (!emails.length) return { emails, error: "Add at least one recipient" };
  if (emails.length > 10) return { emails, error: "At most 10 recipients" };
  const bad = emails.find((e) => !EMAIL_RE.test(e));
  return { emails, error: bad ? `Not a valid email: ${bad}` : null };
}
