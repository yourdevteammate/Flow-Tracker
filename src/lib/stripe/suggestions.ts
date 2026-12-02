/**
 * Mirrors project_start_suggestions / accept_start_suggestion rules for tests
 * and UI state only; the database decides.
 */
export interface ChargeLike { paidDate: string; paid: boolean; status: string; refunded: boolean }

export function firstPaymentDate(charges: ChargeLike[]): string | null {
  const ok = charges.filter((c) => c.paid && c.status === "succeeded" && !c.refunded).map((c) => c.paidDate).sort();
  return ok[0] ?? null;
}

export type SuggestionState = "excluded" | "manual" | "no_payment" | "applied" | "suggest";

export function suggestionState(p: { excluded: boolean; source: string | null; suggested: string | null; current: string | null }): SuggestionState {
  if (p.excluded) return "excluded";
  if (p.source === "manual") return "manual";
  if (!p.suggested) return "no_payment";
  if (p.source === "stripe" && p.current === p.suggested) return "applied";
  return "suggest";
}
