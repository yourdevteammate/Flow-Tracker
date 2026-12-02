import { supabase } from "@/integrations/supabase/client";
import type { Allocation, ColumnMapping, StatementRow } from "./csv";

/**
 * Owner-only card statement import. Staging tables are readable by owners via
 * RLS; every write goes through security-definer RPCs that re-check owner.
 */

export type TxnStatus = "pending" | "assigned" | "non_project" | "ignored";

export interface CardTransaction {
  id: string;
  importId: string;
  date: string;
  description: string;
  vendor: string | null;
  amount: number;
  currency: string | null;
  status: TxnStatus;
  expenseIds: string[];
}

export interface CardRule {
  id: string;
  matchType: "vendor_equals" | "description_contains";
  pattern: string;
  allocations: Allocation[];
  categoryId: string;
  countAsCost: boolean;
  priority: number;
  timesUsed: number;
}

export interface Suggestion {
  transactionId: string;
  ruleId: string;
  pattern: string;
  allocations: Allocation[];
  categoryId: string;
  countAsCost: boolean;
}

export interface Target { id: string; name: string; clientId: string | null }

const toDb = (a: Allocation[]) => a.map((x) => ({ client_id: x.clientId, project_id: x.projectId, percent: x.percent }));
const fromDb = (j: unknown): Allocation[] =>
  Array.isArray(j)
    ? j.map((x: { client_id?: string | null; project_id?: string | null; percent?: number }) => ({
        clientId: x.client_id ?? null,
        projectId: x.project_id ?? null,
        percent: Number(x.percent ?? 0),
      }))
    : [];

export async function importStatement(workspaceId: string, fileName: string, mapping: ColumnMapping, rows: StatementRow[]) {
  const { data, error } = await supabase.rpc("import_card_transactions", {
    p_workspace_id: workspaceId,
    p_file_name: fileName,
    p_mapping: mapping as never,
    p_rows: rows as never,
  });
  if (error) throw new Error(error.message);
  const r = data?.[0];
  return { inserted: r?.inserted ?? 0, duplicates: r?.duplicates ?? 0 };
}

export async function fetchTransactions(workspaceId: string): Promise<CardTransaction[]> {
  const { data, error } = await supabase
    .from("card_statement_transactions")
    .select("id, import_id, txn_date, description, vendor, amount, currency, status, expense_ids")
    .eq("workspace_id", workspaceId)
    .order("txn_date", { ascending: false })
    .limit(2000);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: r.id,
    importId: r.import_id,
    date: r.txn_date,
    description: r.description,
    vendor: r.vendor,
    amount: Number(r.amount),
    currency: r.currency,
    status: r.status as TxnStatus,
    expenseIds: r.expense_ids ?? [],
  }));
}

export async function assignTransaction(input: {
  transactionId: string;
  allocations: Allocation[];
  categoryId: string;
  countAsCost: boolean;
  remember: boolean;
  ruleId?: string;
}) {
  const { error } = await supabase.rpc("assign_card_transaction", {
    p_transaction_id: input.transactionId,
    p_allocations: toDb(input.allocations) as never,
    p_category_id: input.categoryId,
    p_count_as_cost: input.countAsCost,
    p_remember: input.remember,
    ...(input.ruleId ? { p_rule_id: input.ruleId } : {}),
  });
  if (error) throw new Error(error.message);
}

export async function setTransactionStatus(transactionId: string, status: "pending" | "non_project" | "ignored") {
  const { error } = await supabase.rpc("set_card_transaction_status", { p_transaction_id: transactionId, p_status: status });
  if (error) throw new Error(error.message);
}

export async function fetchSuggestions(workspaceId: string): Promise<Suggestion[]> {
  const { data, error } = await supabase.rpc("suggest_card_assignments", { p_workspace_id: workspaceId });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    transactionId: r.transaction_id,
    ruleId: r.rule_id,
    pattern: r.pattern,
    allocations: fromDb(r.allocations),
    categoryId: r.category_id,
    countAsCost: r.count_as_cost,
  }));
}

export async function fetchRules(workspaceId: string): Promise<CardRule[]> {
  const { data, error } = await supabase
    .from("card_assignment_rules")
    .select("id, match_type, pattern, allocations, category_id, count_as_cost, priority, times_used")
    .eq("workspace_id", workspaceId)
    .order("priority", { ascending: false })
    .order("pattern");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: r.id,
    matchType: r.match_type as CardRule["matchType"],
    pattern: r.pattern,
    allocations: fromDb(r.allocations),
    categoryId: r.category_id,
    countAsCost: r.count_as_cost,
    priority: r.priority,
    timesUsed: r.times_used,
  }));
}

export async function saveRule(workspaceId: string, rule: Omit<CardRule, "id" | "timesUsed"> & { id: string | null }) {
  const { error } = await supabase.rpc("save_card_rule", {
    p_workspace_id: workspaceId,
    p_rule_id: rule.id as string,
    p_match_type: rule.matchType,
    p_pattern: rule.pattern,
    p_allocations: toDb(rule.allocations) as never,
    p_category_id: rule.categoryId,
    p_count_as_cost: rule.countAsCost,
    p_priority: rule.priority,
  });
  if (error) throw new Error(error.message);
}

export async function deleteRule(id: string) {
  const { error } = await supabase.from("card_assignment_rules").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function fetchTargets(workspaceId: string): Promise<{ clients: Target[]; projects: Target[] }> {
  const [c, p] = await Promise.all([
    supabase.from("clients").select("id, name").eq("workspace_id", workspaceId).is("deleted_at", null).order("name"),
    supabase.from("projects").select("id, name, client_id").eq("workspace_id", workspaceId).is("deleted_at", null).order("name"),
  ]);
  if (c.error) throw new Error(c.error.message);
  if (p.error) throw new Error(p.error.message);
  return {
    clients: (c.data ?? []).map((x) => ({ id: x.id, name: x.name, clientId: x.id })),
    projects: (p.data ?? []).map((x) => ({ id: x.id, name: x.name, clientId: x.client_id })),
  };
}
