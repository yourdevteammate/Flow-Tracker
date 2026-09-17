import { supabase } from "@/integrations/supabase/client";

export interface ExpenseCategoryRow {
  id: string;
  organizationId: string;
  workspaceId: string;
  name: string;
  unitRate: number | null;
  unitLabel: string | null;
}

function mapCategory(row: {
  id: string;
  organization_id: string;
  workspace_id: string;
  name: string;
  unit_rate: number | null;
  unit_label: string | null;
}): ExpenseCategoryRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    workspaceId: row.workspace_id,
    name: row.name,
    unitRate: row.unit_rate,
    unitLabel: row.unit_label,
  };
}

const CATEGORY_COLUMNS = "id, organization_id, workspace_id, name, unit_rate, unit_label";

/** Expense categories for the active organization/workspace. */
export async function fetchExpenseCategories(filters: {
  organizationId: string;
  workspaceId?: string | "all";
}): Promise<ExpenseCategoryRow[]> {
  let query = supabase
    .from("expense_categories")
    .select(CATEGORY_COLUMNS)
    .eq("organization_id", filters.organizationId);

  if (filters.workspaceId && filters.workspaceId !== "all")
    query = query.eq("workspace_id", filters.workspaceId);

  const { data, error } = await query.order("name");
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapCategory);
}

export interface ExpenseCategoryInput {
  name: string;
  unitRate?: number | null;
  unitLabel?: string | null;
}

export async function createExpenseCategory(
  organizationId: string,
  workspaceId: string,
  input: ExpenseCategoryInput,
): Promise<ExpenseCategoryRow> {
  const { data, error } = await supabase
    .from("expense_categories")
    .insert({
      organization_id: organizationId,
      workspace_id: workspaceId,
      name: input.name.trim(),
      unit_rate: input.unitRate ?? null,
      unit_label: input.unitLabel?.trim() || null,
    })
    .select(CATEGORY_COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return mapCategory(data);
}

export interface ExpenseRow {
  id: string;
  organizationId: string;
  workspaceId: string;
  date: string;
  categoryId: string;
  projectId: string | null;
  memberId: string | null;
  name: string;
  description: string;
  amount: number;
  quantity: number | null;
  unitRate: number | null;
  billable: boolean;
  countAsCost: boolean;
  invoiced: boolean;
  invoiceId: string | null;
  receiptName: string | null;
  splitGroupId: string | null;
  splitPercent: number | null;
  createdAt: string;
}

function mapExpense(row: {
  id: string;
  organization_id: string;
  workspace_id: string;
  expense_date: string;
  category_id: string;
  project_id: string | null;
  organization_membership_id: string | null;
  name: string | null;
  description: string;
  amount: number;
  quantity: number | null;
  unit_rate: number | null;
  billable: boolean;
  count_as_cost: boolean;
  invoice_id: string | null;
  receipt_name: string | null;
  split_group_id: string | null;
  split_percent: number | null;
  created_at: string;
}): ExpenseRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    workspaceId: row.workspace_id,
    date: row.expense_date,
    categoryId: row.category_id,
    projectId: row.project_id,
    memberId: row.organization_membership_id,
    name: row.name ?? "",
    description: row.description,
    amount: Number(row.amount),
    quantity: row.quantity === null ? null : Number(row.quantity),
    unitRate: row.unit_rate === null ? null : Number(row.unit_rate),
    billable: row.billable,
    countAsCost: row.count_as_cost,
    invoiced: row.invoice_id !== null,
    invoiceId: row.invoice_id,
    receiptName: row.receipt_name,
    splitGroupId: row.split_group_id,
    splitPercent: row.split_percent === null ? null : Number(row.split_percent),
    createdAt: row.created_at,
  };
}

const EXPENSE_COLUMNS =
  "id, organization_id, workspace_id, expense_date, category_id, project_id, organization_membership_id, name, description, amount, quantity, unit_rate, billable, count_as_cost, invoice_id, receipt_name, split_group_id, split_percent, created_at";

export interface ExpenseFilters {
  organizationId: string;
  workspaceId?: string | "all";
  projectId?: string | "all" | "none";
  categoryId?: string | "all";
  billable?: "all" | "billable" | "non_billable";
  startDate?: string;
  endDate?: string;
}

/** Expense list for the active organization — already filtered by RLS to owner/admin. */
export async function fetchExpenses(filters: ExpenseFilters): Promise<ExpenseRow[]> {
  let query = supabase
    .from("expenses")
    .select(EXPENSE_COLUMNS)
    .eq("organization_id", filters.organizationId);

  if (filters.workspaceId && filters.workspaceId !== "all")
    query = query.eq("workspace_id", filters.workspaceId);
  if (filters.projectId === "none") query = query.is("project_id", null);
  else if (filters.projectId && filters.projectId !== "all")
    query = query.eq("project_id", filters.projectId);
  if (filters.categoryId && filters.categoryId !== "all")
    query = query.eq("category_id", filters.categoryId);
  if (filters.billable === "billable") query = query.eq("billable", true);
  else if (filters.billable === "non_billable") query = query.eq("billable", false);
  if (filters.startDate) query = query.gte("expense_date", filters.startDate);
  if (filters.endDate) query = query.lte("expense_date", filters.endDate);

  const { data, error } = await query.order("expense_date", { ascending: false }).limit(1000);
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapExpense);
}

export interface ExpenseInput {
  date: string;
  categoryId: string;
  projectId?: string | null;
  memberId?: string | null;
  name?: string;
  description?: string;
  amount: number;
  quantity?: number | null;
  unitRate?: number | null;
  billable?: boolean;
  countAsCost?: boolean;
  receiptName?: string | null;
  splitGroupId?: string | null;
  splitPercent?: number | null;
}

function expensePayload(input: ExpenseInput) {
  return {
    expense_date: input.date,
    category_id: input.categoryId,
    project_id: input.projectId ?? null,
    organization_membership_id: input.memberId ?? null,
    name: input.name?.trim() ?? "",
    description: input.description?.trim() ?? "",
    amount: input.amount,
    quantity: input.quantity ?? null,
    unit_rate: input.unitRate ?? null,
    billable: input.billable ?? true,
    count_as_cost: input.countAsCost ?? true,
    receipt_name: input.receiptName ?? null,
    split_group_id: input.splitGroupId ?? null,
    split_percent: input.splitPercent ?? null,
  };
}

export async function createExpense(
  organizationId: string,
  workspaceId: string,
  input: ExpenseInput,
): Promise<ExpenseRow> {
  const { data, error } = await supabase
    .from("expenses")
    .insert({
      organization_id: organizationId,
      workspace_id: workspaceId,
      ...expensePayload(input),
    })
    .select(EXPENSE_COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return mapExpense(data);
}

export async function updateExpense(
  expenseId: string,
  input: ExpenseInput,
): Promise<ExpenseRow> {
  const { data, error } = await supabase
    .from("expenses")
    .update(expensePayload(input))
    .eq("id", expenseId)
    .select(EXPENSE_COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return mapExpense(data);
}

export async function deleteExpense(expenseId: string): Promise<void> {
  const { error } = await supabase.from("expenses").delete().eq("id", expenseId);
  if (error) throw new Error(error.message);
}

/** One project's share of a split expense. */
export interface ExpenseShareInput {
  projectId: string | null;
  percent: number;
}

export interface ExpenseSplitInput extends Omit<ExpenseInput, "projectId" | "splitPercent"> {
  shares: ExpenseShareInput[];
}

/** Rounds shares so the parts always add back up to the full amount. */
export function shareAmounts(total: number, percents: number[]): number[] {
  const cents = Math.round(total * 100);
  const raw = percents.map((p) => (cents * p) / 100);
  const parts = raw.map((v) => Math.floor(v));
  let left = cents - parts.reduce((a, b) => a + b, 0);
  const order = raw
    .map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac);
  for (const { i } of order) {
    if (left <= 0) break;
    parts[i] = (parts[i] ?? 0) + 1;
    left -= 1;
  }
  return parts.map((c) => (c ?? 0) / 100);
}

function assertShares(shares: ExpenseShareInput[]) {
  if (shares.length === 0) throw new Error("Pick at least one project");
  const sum = shares.reduce((a, s) => a + s.percent, 0);
  if (Math.abs(sum - 100) > 0.01) throw new Error("Percentages must add up to 100%");
}

/** Creates one row per project, all sharing a split group when there is more than one. */
export async function createExpenseSplit(
  organizationId: string,
  workspaceId: string,
  input: ExpenseSplitInput,
): Promise<ExpenseRow[]> {
  assertShares(input.shares);
  const amounts = shareAmounts(input.amount, input.shares.map((s) => s.percent));
  const groupId = input.shares.length > 1 ? crypto.randomUUID() : null;

  const rows = input.shares.map((share, i) => ({
    organization_id: organizationId,
    workspace_id: workspaceId,
    ...expensePayload({
      ...input,
      amount: amounts[i] ?? 0,
      projectId: share.projectId,
      splitGroupId: groupId,
      splitPercent: groupId ? share.percent : null,
    }),
  }));

  const { data, error } = await supabase.from("expenses").insert(rows).select(EXPENSE_COLUMNS);
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapExpense);
}

/** Loads every row that belongs with this expense (itself when it is not split). */
export async function fetchExpenseSplit(expense: ExpenseRow): Promise<ExpenseRow[]> {
  if (!expense.splitGroupId) return [expense];
  const { data, error } = await supabase
    .from("expenses")
    .select(EXPENSE_COLUMNS)
    .eq("split_group_id", expense.splitGroupId);
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapExpense);
}

/**
 * Rewrites a whole split: keeps rows already billed to an invoice untouched and
 * replaces the rest with the new set of project shares.
 */
export async function updateExpenseSplit(
  existing: ExpenseRow[],
  organizationId: string,
  workspaceId: string,
  input: ExpenseSplitInput,
): Promise<ExpenseRow[]> {
  assertShares(input.shares);
  const locked = existing.filter((e) => e.invoiceId !== null);
  const editable = existing.filter((e) => e.invoiceId === null);

  const amounts = shareAmounts(input.amount, input.shares.map((s) => s.percent));
  const groupId =
    input.shares.length > 1 ? (existing[0]?.splitGroupId ?? crypto.randomUUID()) : null;

  const saved: ExpenseRow[] = [];
  for (let i = 0; i < input.shares.length; i += 1) {
    const share = input.shares[i]!;
    const payload: ExpenseInput = {
      ...input,
      amount: amounts[i] ?? 0,
      projectId: share.projectId,
      splitGroupId: groupId,
      splitPercent: groupId ? share.percent : null,
    };
    const reuse = editable[i];
    if (reuse) saved.push(await updateExpense(reuse.id, payload));
    else saved.push(await createExpense(organizationId, workspaceId, payload));
  }

  const leftover = editable.slice(input.shares.length);
  for (const row of leftover) await deleteExpense(row.id);

  return [...locked, ...saved];
}

/** Deletes every un-invoiced row of a split. */
export async function deleteExpenseSplit(rows: ExpenseRow[]): Promise<void> {
  const ids = rows.filter((r) => r.invoiceId === null).map((r) => r.id);
  if (ids.length === 0) throw new Error("This expense is already invoiced");
  const { error } = await supabase.from("expenses").delete().in("id", ids);
  if (error) throw new Error(error.message);
}

