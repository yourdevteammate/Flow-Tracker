/** Pure rules for client email intake; shared by the sync job, the UI and tests. */

export const MAX_CLIENT_EMAILS = 3;
export const REQUIREMENT_KINDS = ["feature", "bug", "feedback", "change", "question"] as const;
export type RequirementKind = (typeof REQUIREMENT_KINDS)[number];
export const REQUIREMENT_KIND_LABEL: Record<RequirementKind, string> = {
  feature: "Feature request",
  bug: "Bug",
  feedback: "Feedback",
  change: "Change request",
  question: "Question",
};
export type RequirementStatus = "new" | "accepted" | "merged" | "dismissed";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Lowercase, trim, drop blanks and duplicates; returns an error when invalid or over the limit. */
export function normalizeClientEmails(input: string[]): { emails: string[]; error: string | null } {
  const emails = [...new Set(input.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  const bad = emails.find((e) => !EMAIL_RE.test(e));
  if (bad) return { emails, error: `"${bad}" is not a valid email address` };
  if (emails.length > MAX_CLIENT_EMAILS) return { emails, error: `A project can have at most ${MAX_CLIENT_EMAILS} client emails` };
  return { emails, error: null };
}

/** Extracts the bare address from a From header such as `Jane <Jane@Acme.com>`. */
export function senderAddress(fromHeader: string): string {
  const angle = /<([^>]+)>/.exec(fromHeader);
  return (angle?.[1] ?? fromHeader).trim().toLowerCase();
}

/** Gmail search for new mail from the given senders since a moment (first run: last 14 days). */
export function buildGmailQuery(senders: string[], since: Date | null): string {
  const from = `from:(${senders.join(" OR ")})`;
  if (!since) return `${from} newer_than:14d`;
  return `${from} after:${Math.floor(since.getTime() / 1000)}`;
}

/**
 * Which projects receive an email's items. One candidate: that one. Several: the one the AI
 * picked, or all of them flagged "needs sorting" when the AI could not tell.
 */
export function pickTargets(candidates: string[], aiPick: number | null): { projectIds: string[]; needsSorting: boolean } {
  if (candidates.length <= 1) return { projectIds: candidates, needsSorting: false };
  const picked = aiPick !== null ? candidates[aiPick] : undefined;
  if (picked) return { projectIds: [picked], needsSorting: false };
  return { projectIds: candidates, needsSorting: true };
}
