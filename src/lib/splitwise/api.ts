import { supabase } from "@/integrations/supabase/client";

export type SplitMethod = "equal" | "amount" | "percent";

export interface SharedExpenseShare {
  id: string;
  membershipId: string;
  amount: number;
  percent: number | null;
}

export interface SharedExpenseRow {
  id: string;
  organizationId: string;
  workspaceId: string;
  title: string;
  note: string | null;
  amount: number;
  currency: string;
  date: string;
  paidByMembershipId: string;
  createdByMembershipId: string;
  splitMethod: SplitMethod;
  createdAt: string;
  shares: SharedExpenseShare[];
}

export interface SettlementRow {
  id: string;
  organizationId: string;
  workspaceId: string;
  fromMembershipId: string;
  toMembershipId: string;
  amount: number;
  date: string;
  note: string | null;
  createdByMembershipId: string;
}

const EXPENSE_COLUMNS =
  "id, organization_id, workspace_id, title, note, amount, currency, spent_on, paid_by_membership_id, created_by_membership_id, split_method, created_at, shared_expense_shares(id, organization_membership_id, share_amount, share_percent)";

interface RawShare {
  id: string;
  organization_membership_id: string;
  share_amount: number | string;
  share_percent: number | string | null;
}

interface RawExpense {
  id: string;
  organization_id: string;
  workspace_id: string;
  title: string;
  note: string | null;
  amount: number | string;
  currency: string;
  spent_on: string;
  paid_by_membership_id: string;
  created_by_membership_id: string;
  split_method: string;
  created_at: string;
  shared_expense_shares: RawShare[] | null;
}

const num = (value: number | string | null | undefined) => Number(value ?? 0);

function mapExpense(row: RawExpense): SharedExpenseRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    workspaceId: row.workspace_id,
    title: row.title,
    note: row.note,
    amount: num(row.amount),
    currency: row.currency,
    date: row.spent_on,
    paidByMembershipId: row.paid_by_membership_id,
    createdByMembershipId: row.created_by_membership_id,
    splitMethod: (row.split_method as SplitMethod) ?? "equal",
    createdAt: row.created_at,
    shares: (row.shared_expense_shares ?? []).map((s) => ({
      id: s.id,
      membershipId: s.organization_membership_id,
      amount: num(s.share_amount),
      percent: s.share_percent === null ? null : num(s.share_percent),
    })),
  };
}

/** Shared expenses for one workspace, newest first. */
export async function fetchSharedExpenses(filters: {
  organizationId: string;
  workspaceId: string;
}): Promise<SharedExpenseRow[]> {
  const { data, error } = await supabase
    .from("shared_expenses")
    .select(EXPENSE_COLUMNS)
    .eq("organization_id", filters.organizationId)
    .eq("workspace_id", filters.workspaceId)
    .order("spent_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as RawExpense[]).map(mapExpense);
}

export async function fetchSettlements(filters: {
  organizationId: string;
  workspaceId: string;
}): Promise<SettlementRow[]> {
  const { data, error } = await supabase
    .from("shared_settlements")
    .select(
      "id, organization_id, workspace_id, from_membership_id, to_membership_id, amount, settled_on, note, created_by_membership_id",
    )
    .eq("organization_id", filters.organizationId)
    .eq("workspace_id", filters.workspaceId)
    .order("settled_on", { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: r.id,
    organizationId: r.organization_id,
    workspaceId: r.workspace_id,
    fromMembershipId: r.from_membership_id,
    toMembershipId: r.to_membership_id,
    amount: num(r.amount),
    date: r.settled_on,
    note: r.note,
    createdByMembershipId: r.created_by_membership_id,
  }));
}

export interface SharedExpenseInput {
  id?: string | null;
  organizationId: string;
  workspaceId: string;
  title: string;
  note?: string | null;
  amount: number;
  currency: string;
  date: string;
  paidByMembershipId: string;
  splitMethod: SplitMethod;
  shares: { membershipId: string; amount: number; percent?: number | null }[];
}

/** Creates or updates an expense together with its shares, in one transaction. */
export async function saveSharedExpense(input: SharedExpenseInput): Promise<string> {
  const { data, error } = await supabase.rpc("save_shared_expense", {
    p_expense: {
      id: input.id ?? null,
      organization_id: input.organizationId,
      workspace_id: input.workspaceId,
      title: input.title,
      note: input.note ?? null,
      amount: input.amount,
      currency: input.currency,
      spent_on: input.date,
      paid_by_membership_id: input.paidByMembershipId,
      split_method: input.splitMethod,
    },
    p_shares: input.shares.map((s) => ({
      organization_membership_id: s.membershipId,
      share_amount: s.amount,
      share_percent: s.percent ?? null,
    })),
  });
  if (error) throw new Error(error.message);
  return data as unknown as string;
}

export async function deleteSharedExpense(id: string): Promise<void> {
  const { error } = await supabase.from("shared_expenses").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export interface SettlementInput {
  organizationId: string;
  workspaceId: string;
  fromMembershipId: string;
  toMembershipId: string;
  amount: number;
  date: string;
  note?: string | null;
  createdByMembershipId: string;
}

export async function createSettlement(input: SettlementInput): Promise<void> {
  const { error } = await supabase.from("shared_settlements").insert({
    organization_id: input.organizationId,
    workspace_id: input.workspaceId,
    from_membership_id: input.fromMembershipId,
    to_membership_id: input.toMembershipId,
    amount: input.amount,
    settled_on: input.date,
    note: input.note ?? null,
    created_by_membership_id: input.createdByMembershipId,
  });
  if (error) throw new Error(error.message);
}

export async function deleteSettlement(id: string): Promise<void> {
  const { error } = await supabase.from("shared_settlements").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/* ---------------------------------------------------------------- maths --- */

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Splits `amount` between `count` people as evenly as money allows.
 * Leftover cents go to the first people in the list, so the parts always
 * add up to exactly the total.
 */
export function equalShares(amount: number, count: number): number[] {
  if (count <= 0) return [];
  const cents = Math.round(amount * 100);
  const base = Math.floor(cents / count);
  const extra = cents - base * count;
  return Array.from({ length: count }, (_, i) => (base + (i < extra ? 1 : 0)) / 100);
}

export function percentShares(amount: number, percents: number[]): number[] {
  const raw = percents.map((p) => round2((amount * p) / 100));
  const diff = round2(amount - raw.reduce((a, b) => a + b, 0));
  if (raw.length && Math.abs(diff) >= 0.01) raw[0] = round2((raw[0] ?? 0) + diff);
  return raw;
}

export interface PairBalance {
  membershipId: string;
  /** Positive: they owe me. Negative: I owe them. */
  amount: number;
}

export interface BalanceResult {
  /** Net position per person, keyed by membership id, from `meId`'s view. */
  pairs: PairBalance[];
  owedToMe: PairBalance[];
  owedByMe: PairBalance[];
  totalOwedToMe: number;
  totalOwedByMe: number;
  net: number;
}

/** Net amount every person owes every other person, keyed "a|b". */
export function netMatrix(
  expenses: SharedExpenseRow[],
  settlements: SettlementRow[],
): Map<string, number> {
  // ledger[debtor][creditor] = amount owed
  const ledger = new Map<string, number>();
  const add = (debtor: string, creditor: string, amount: number) => {
    if (debtor === creditor || amount === 0) return;
    const key = `${debtor}|${creditor}`;
    ledger.set(key, round2((ledger.get(key) ?? 0) + amount));
  };

  for (const e of expenses) {
    for (const share of e.shares) add(share.membershipId, e.paidByMembershipId, share.amount);
  }
  // A payment from X to Y cancels what X owes Y.
  for (const s of settlements) add(s.toMembershipId, s.fromMembershipId, s.amount);

  return ledger;
}

/** Everything one person needs to see: who owes them, and who they owe. */
export function computeBalances(
  meId: string,
  expenses: SharedExpenseRow[],
  settlements: SettlementRow[],
): BalanceResult {
  const ledger = netMatrix(expenses, settlements);
  const perPerson = new Map<string, number>();

  for (const [key, amount] of ledger) {
    const [debtor, creditor] = key.split("|") as [string, string];
    if (creditor === meId) perPerson.set(debtor, round2((perPerson.get(debtor) ?? 0) + amount));
    else if (debtor === meId)
      perPerson.set(creditor, round2((perPerson.get(creditor) ?? 0) - amount));
  }

  const pairs = [...perPerson.entries()]
    .map(([membershipId, amount]) => ({ membershipId, amount: round2(amount) }))
    .filter((p) => Math.abs(p.amount) >= 0.01)
    .sort((a, b) => b.amount - a.amount);

  const owedToMe = pairs.filter((p) => p.amount > 0);
  const owedByMe = pairs.filter((p) => p.amount < 0).map((p) => ({ ...p, amount: -p.amount }));

  const totalOwedToMe = round2(owedToMe.reduce((a, p) => a + p.amount, 0));
  const totalOwedByMe = round2(owedByMe.reduce((a, p) => a + p.amount, 0));

  return {
    pairs,
    owedToMe,
    owedByMe,
    totalOwedToMe,
    totalOwedByMe,
    net: round2(totalOwedToMe - totalOwedByMe),
  };
}

/** Net position of every person in the workspace (positive = is owed money). */
export function overallBalances(
  expenses: SharedExpenseRow[],
  settlements: SettlementRow[],
): Map<string, number> {
  const totals = new Map<string, number>();
  const bump = (id: string, delta: number) =>
    totals.set(id, round2((totals.get(id) ?? 0) + delta));

  for (const e of expenses) {
    bump(e.paidByMembershipId, e.amount);
    for (const share of e.shares) bump(share.membershipId, -share.amount);
  }
  for (const s of settlements) {
    bump(s.fromMembershipId, s.amount);
    bump(s.toMembershipId, -s.amount);
  }
  return totals;
}
