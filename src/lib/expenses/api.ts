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
  description?: string;
  amount: number;
  quantity?: number | null;
  unitRate?: number | null;
  billable?: boolean;
  countAsCost?: boolean;
  receiptName?: string | null;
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
      expense_date: input.date,
      category_id: input.categoryId,
      project_id: input.projectId ?? null,
      organization_membership_id: input.memberId ?? null,
      description: input.description?.trim() ?? "",
      amount: input.amount,
      quantity: input.quantity ?? null,
      unit_rate: input.unitRate ?? null,
      billable: input.billable ?? true,
      count_as_cost: input.countAsCost ?? true,
      receipt_name: input.receiptName ?? null,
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
    .update({
      expense_date: input.date,
      category_id: input.categoryId,
      project_id: input.projectId ?? null,
      organization_membership_id: input.memberId ?? null,
      description: input.description?.trim() ?? "",
      amount: input.amount,
      quantity: input.quantity ?? null,
      unit_rate: input.unitRate ?? null,
      billable: input.billable ?? true,
      count_as_cost: input.countAsCost ?? true,
      receipt_name: input.receiptName ?? null,
    })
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
