import { personName } from "@/lib/people/display-name";
import { toISODate } from "@/lib/time/api";
import { supabase } from "@/integrations/supabase/client";

export type InvoiceStatus = "draft" | "sent" | "paid" | "partially_paid" | "void";
export type InvoiceItemKind = "time" | "expense" | "manual";

export interface InvoiceItemRow {
  id: string;
  invoiceId: string;
  description: string;
  quantity: number;
  rate: number;
  kind: InvoiceItemKind;
}

export interface InvoicePaymentRow {
  id: string;
  invoiceId: string;
  date: string;
  amount: number;
  note: string;
}

export interface InvoiceRow {
  id: string;
  organizationId: string;
  workspaceId: string;
  number: string;
  clientId: string;
  clientName: string | null;
  issueDate: string;
  dueDate: string;
  periodStart: string | null;
  periodEnd: string | null;
  currency: string;
  taxRate: number;
  discountRate: number;
  reference: string;
  notes: string;
  status: InvoiceStatus;
  createdAt: string;
}

export interface InvoiceTotals {
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paid: number;
  due: number;
}

export interface InvoiceListRow {
  invoice: InvoiceRow;
  totals: InvoiceTotals;
  displayStatus: InvoiceStatus | "overdue";
}

export interface InvoiceDetail {
  invoice: InvoiceRow;
  projectIds: string[];
  items: InvoiceItemRow[];
  payments: InvoicePaymentRow[];
}

const INVOICE_COLUMNS =
  "id, organization_id, workspace_id, invoice_number, client_id, issue_date, due_date, period_start, period_end, currency, tax_rate, discount_rate, reference, notes, status, created_at, clients(name)";

function mapInvoice(row: {
  id: string;
  organization_id: string;
  workspace_id: string;
  invoice_number: string;
  client_id: string;
  issue_date: string;
  due_date: string;
  period_start: string | null;
  period_end: string | null;
  currency: string;
  tax_rate: number;
  discount_rate: number;
  reference: string;
  notes: string;
  status: string;
  created_at: string;
  clients?: { name: string } | { name: string }[] | null;
}): InvoiceRow {
  const clientRel = Array.isArray(row.clients) ? row.clients[0] : row.clients;
  return {
    id: row.id,
    organizationId: row.organization_id,
    workspaceId: row.workspace_id,
    number: row.invoice_number,
    clientId: row.client_id,
    clientName: clientRel?.name ?? null,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    currency: row.currency,
    taxRate: Number(row.tax_rate),
    discountRate: Number(row.discount_rate),
    reference: row.reference,
    notes: row.notes,
    status: row.status as InvoiceStatus,
    createdAt: row.created_at,
  };
}

function mapItem(row: {
  id: string;
  invoice_id: string;
  description: string;
  quantity: number;
  rate: number;
  kind: string;
}): InvoiceItemRow {
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    description: row.description,
    quantity: Number(row.quantity),
    rate: Number(row.rate),
    kind: row.kind as InvoiceItemKind,
  };
}

function mapPayment(row: {
  id: string;
  invoice_id: string;
  payment_date: string;
  amount: number;
  note: string;
}): InvoicePaymentRow {
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    date: row.payment_date,
    amount: Number(row.amount),
    note: row.note,
  };
}

export function computeInvoiceTotals(
  items: { quantity: number; rate: number }[],
  payments: { amount: number }[],
  taxRate: number,
  discountRate: number,
): InvoiceTotals {
  const subtotal = items.reduce((a, i) => a + i.quantity * i.rate, 0);
  const discount = subtotal * (discountRate / 100);
  const taxed = subtotal - discount;
  const tax = taxed * (taxRate / 100);
  const total = taxed + tax;
  const paid = payments.reduce((a, p) => a + p.amount, 0);
  return { subtotal, discount, tax, total, paid, due: Math.max(0, total - paid) };
}

export function invoiceDisplayStatus(invoice: InvoiceRow, totals: InvoiceTotals): InvoiceStatus | "overdue" {
  if (invoice.status === "draft" || invoice.status === "void" || invoice.status === "paid") {
    return invoice.status;
  }
  if (totals.due <= 0.01) return "paid";
  if (totals.paid > 0) return "partially_paid";
  if (new Date(`${invoice.dueDate}T12:00:00`) < new Date()) return "overdue";
  return "sent";
}

/** Invoice list for the active organization/workspace, with totals for the summary table. */
export async function fetchInvoices(
  organizationId: string,
  workspaceId?: string | "all",
): Promise<InvoiceListRow[]> {
  let query = supabase
    .from("invoices")
    .select(`${INVOICE_COLUMNS}, invoice_items(quantity, rate), invoice_payments(amount)`)
    .eq("organization_id", organizationId);
  if (workspaceId && workspaceId !== "all") query = query.eq("workspace_id", workspaceId);

  const { data, error } = await query.order("issue_date", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => {
    const invoice = mapInvoice(row);
    const items = (row.invoice_items ?? []) as { quantity: number; rate: number }[];
    const payments = (row.invoice_payments ?? []) as { amount: number }[];
    const totals = computeInvoiceTotals(items, payments, invoice.taxRate, invoice.discountRate);
    return { invoice, totals, displayStatus: invoiceDisplayStatus(invoice, totals) };
  });
}

/** Full detail for one invoice: header, linked projects, line items and payments. */
export async function fetchInvoiceDetail(invoiceId: string): Promise<InvoiceDetail> {
  const [
    { data: invoiceRow, error: invoiceError },
    { data: projectRows, error: projectError },
    { data: itemRows, error: itemError },
    { data: paymentRows, error: paymentError },
  ] = await Promise.all([
    supabase.from("invoices").select(INVOICE_COLUMNS).eq("id", invoiceId).single(),
    supabase.from("invoice_projects").select("project_id").eq("invoice_id", invoiceId),
    supabase
      .from("invoice_items")
      .select("id, invoice_id, description, quantity, rate, kind")
      .eq("invoice_id", invoiceId),
    supabase
      .from("invoice_payments")
      .select("id, invoice_id, payment_date, amount, note")
      .eq("invoice_id", invoiceId)
      .order("payment_date"),
  ]);

  if (invoiceError) throw new Error(invoiceError.message);
  if (projectError) throw new Error(projectError.message);
  if (itemError) throw new Error(itemError.message);
  if (paymentError) throw new Error(paymentError.message);

  return {
    invoice: mapInvoice(invoiceRow),
    projectIds: (projectRows ?? []).map((r) => r.project_id),
    items: (itemRows ?? []).map(mapItem),
    payments: (paymentRows ?? []).map(mapPayment),
  };
}

export interface CreateInvoiceInput {
  organizationId: string;
  workspaceId: string;
  clientId: string;
  projectIds: string[];
  periodStart: string;
  periodEnd: string;
  includeTime: boolean;
  includeExpenses: boolean;
  groupBy: "project" | "member" | "task" | "date" | "category";
  createdByMembershipId: string | null;
  currency: string;
  dueInDays?: number;
}

async function nextInvoiceNumber(organizationId: string): Promise<string> {
  const { data, error } = await supabase
    .from("invoices")
    .select("invoice_number")
    .eq("organization_id", organizationId);
  if (error) throw new Error(error.message);
  let max = 1000;
  for (const row of data ?? []) {
    const match = /INV-(\d+)$/.exec(row.invoice_number);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `INV-${max + 1}`;
}

/**
 * Creates a draft invoice, generating line items from billable time entries
 * and unbilled expenses on the selected projects within the period. Time
 * entries have no invoice link in the schema, so they are summarized into
 * items but not locked; matched expenses are stamped with the new invoice id
 * so they aren't billed twice.
 */
export async function createInvoice(input: CreateInvoiceInput): Promise<string> {
  const items: { description: string; quantity: number; rate: number; kind: InvoiceItemKind }[] = [];
  let matchedExpenseIds: string[] = [];

  if (input.includeTime && input.projectIds.length > 0) {
    const { data: entries, error } = await supabase
      .from("time_entries")
      .select(
        "id, organization_membership_id, project_id, task_id, entry_date, duration_seconds, billable, projects(name), tasks(title)",
      )
      .eq("workspace_id", input.workspaceId)
      .eq("billable", true)
      .in("project_id", input.projectIds)
      .gte("entry_date", input.periodStart)
      .lte("entry_date", input.periodEnd)
      .is("deleted_at", null);
    if (error) throw new Error(error.message);

    const membershipIds = [...new Set((entries ?? []).map((e) => e.organization_membership_id))];
    const ratesById = new Map<string, number>();
    const namesById = new Map<string, string>();
    if (membershipIds.length > 0) {
      const [{ data: rateRows }, { data: memberRows }] = await Promise.all([
        supabase
          .from("member_work_settings")
          .select("organization_membership_id, billable_rate")
          .in("organization_membership_id", membershipIds),
        supabase
          .from("organization_memberships")
          .select("id, profiles(display_name, full_name, email)")
          .in("id", membershipIds),
      ]);
      for (const r of rateRows ?? []) ratesById.set(r.organization_membership_id, Number(r.billable_rate ?? 0));
      for (const m of (memberRows ?? []) as {
        id: string;
        profiles: { display_name: string | null; full_name: string } | null;
      }[]) {
        namesById.set(m.id, personName(m.profiles, "Member"));
      }
    }

    const groups = new Map<string, { label: string; seconds: number; amount: number }>();
    for (const e of entries ?? []) {
      const rate = ratesById.get(e.organization_membership_id) ?? 0;
      const projectName = (e.projects as { name: string } | null)?.name ?? "Project";
      const taskTitle = (e.tasks as { title: string } | null)?.title ?? "Unassigned time";
      const key =
        input.groupBy === "member"
          ? e.organization_membership_id
          : input.groupBy === "task"
            ? (e.task_id ?? "none")
            : input.groupBy === "date"
              ? e.entry_date
              : (e.project_id ?? "none");
      const label =
        input.groupBy === "member"
          ? (namesById.get(e.organization_membership_id) ?? "Member")
          : input.groupBy === "task"
            ? taskTitle
            : input.groupBy === "date"
              ? e.entry_date
              : projectName;
      const bucket = groups.get(key) ?? { label, seconds: 0, amount: 0 };
      bucket.seconds += e.duration_seconds;
      bucket.amount += (e.duration_seconds / 3600) * rate;
      groups.set(key, bucket);
    }
    groups.forEach((g) => {
      const hours = Math.round((g.seconds / 3600) * 100) / 100;
      items.push({
        description: `${g.label} — tracked time`,
        quantity: hours,
        rate: hours ? Math.round((g.amount / hours) * 100) / 100 : 0,
        kind: "time",
      });
    });
  }

  if (input.includeExpenses && input.projectIds.length > 0) {
    const { data: expenses, error } = await supabase
      .from("expenses")
      .select("id, description, amount, expense_categories(name)")
      .eq("workspace_id", input.workspaceId)
      .eq("billable", true)
      .is("invoice_id", null)
      .in("project_id", input.projectIds)
      .gte("expense_date", input.periodStart)
      .lte("expense_date", input.periodEnd);
    if (error) throw new Error(error.message);

    matchedExpenseIds = (expenses ?? []).map((e) => e.id);
    for (const e of expenses ?? []) {
      const categoryName = (e.expense_categories as { name: string } | null)?.name ?? "Expense";
      items.push({
        description: `${categoryName} — ${e.description || "Expense"}`,
        quantity: 1,
        rate: Number(e.amount),
        kind: "expense",
      });
    }
  }

  const number = await nextInvoiceNumber(input.organizationId);
  const issueDate = new Date();
  const dueDate = new Date(issueDate);
  dueDate.setDate(dueDate.getDate() + (input.dueInDays ?? 30));

  const { data: invoiceData, error: invoiceError } = await supabase
    .from("invoices")
    .insert({
      organization_id: input.organizationId,
      workspace_id: input.workspaceId,
      invoice_number: number,
      client_id: input.clientId,
      issue_date: toISODate(issueDate),
      due_date: toISODate(dueDate),
      period_start: input.periodStart,
      period_end: input.periodEnd,
      currency: input.currency,
      tax_rate: 0,
      discount_rate: 0,
      reference: "",
      notes: `Payment due within ${input.dueInDays ?? 30} days.`,
      status: "draft",
      created_by_membership_id: input.createdByMembershipId,
    })
    .select("id")
    .single();
  if (invoiceError) throw new Error(invoiceError.message);
  const invoiceId = invoiceData.id as string;

  if (input.projectIds.length > 0) {
    const { error } = await supabase
      .from("invoice_projects")
      .insert(input.projectIds.map((projectId) => ({ invoice_id: invoiceId, project_id: projectId })));
    if (error) throw new Error(error.message);
  }

  if (items.length > 0) {
    const { error } = await supabase.from("invoice_items").insert(
      items.map((i) => ({
        invoice_id: invoiceId,
        description: i.description,
        quantity: i.quantity,
        rate: i.rate,
        kind: i.kind,
      })),
    );
    if (error) throw new Error(error.message);
  }

  if (matchedExpenseIds.length > 0) {
    const { error } = await supabase.from("expenses").update({ invoice_id: invoiceId }).in("id", matchedExpenseIds);
    if (error) throw new Error(error.message);
  }

  return invoiceId;
}

export interface UpdateInvoiceInput {
  taxRate?: number;
  discountRate?: number;
  notes?: string;
  reference?: string;
}

export async function updateInvoice(invoiceId: string, patch: UpdateInvoiceInput): Promise<void> {
  const payload: {
    tax_rate?: number;
    discount_rate?: number;
    notes?: string;
    reference?: string;
  } = {};
  if (patch.taxRate !== undefined) payload.tax_rate = patch.taxRate;
  if (patch.discountRate !== undefined) payload.discount_rate = patch.discountRate;
  if (patch.notes !== undefined) payload.notes = patch.notes;
  if (patch.reference !== undefined) payload.reference = patch.reference;
  if (Object.keys(payload).length === 0) return;
  const { error } = await supabase.from("invoices").update(payload).eq("id", invoiceId);
  if (error) throw new Error(error.message);
}

/** Sets invoice status; voiding unlocks any expenses billed to it. */
export async function setInvoiceStatus(invoiceId: string, status: InvoiceStatus): Promise<void> {
  const { error } = await supabase.from("invoices").update({ status }).eq("id", invoiceId);
  if (error) throw new Error(error.message);
  if (status === "void") {
    const { error: expenseError } = await supabase
      .from("expenses")
      .update({ invoice_id: null })
      .eq("invoice_id", invoiceId);
    if (expenseError) throw new Error(expenseError.message);
  }
}

/** Drafts only — matches the invoices_delete RLS policy. Expenses are unlinked automatically. */
export async function deleteInvoice(invoiceId: string): Promise<void> {
  const { error } = await supabase.from("invoices").delete().eq("id", invoiceId);
  if (error) throw new Error(error.message);
}

export async function duplicateInvoice(invoiceId: string, createdByMembershipId: string | null): Promise<string> {
  const detail = await fetchInvoiceDetail(invoiceId);
  const number = await nextInvoiceNumber(detail.invoice.organizationId);
  const issueDate = toISODate(new Date());

  const { data, error } = await supabase
    .from("invoices")
    .insert({
      organization_id: detail.invoice.organizationId,
      workspace_id: detail.invoice.workspaceId,
      invoice_number: number,
      client_id: detail.invoice.clientId,
      issue_date: issueDate,
      due_date: detail.invoice.dueDate > issueDate ? detail.invoice.dueDate : issueDate,
      period_start: detail.invoice.periodStart,
      period_end: detail.invoice.periodEnd,
      currency: detail.invoice.currency,
      tax_rate: detail.invoice.taxRate,
      discount_rate: detail.invoice.discountRate,
      reference: detail.invoice.reference,
      notes: detail.invoice.notes,
      status: "draft",
      created_by_membership_id: createdByMembershipId,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const newId = data.id as string;

  if (detail.projectIds.length > 0) {
    const { error: projectError } = await supabase
      .from("invoice_projects")
      .insert(detail.projectIds.map((projectId) => ({ invoice_id: newId, project_id: projectId })));
    if (projectError) throw new Error(projectError.message);
  }
  if (detail.items.length > 0) {
    const { error: itemError } = await supabase.from("invoice_items").insert(
      detail.items.map((i) => ({
        invoice_id: newId,
        description: i.description,
        quantity: i.quantity,
        rate: i.rate,
        kind: i.kind,
      })),
    );
    if (itemError) throw new Error(itemError.message);
  }
  return newId;
}

export interface InvoiceItemInput {
  id?: string;
  description: string;
  quantity: number;
  rate: number;
}

export async function upsertInvoiceItem(invoiceId: string, item: InvoiceItemInput): Promise<void> {
  if (item.id) {
    const { error } = await supabase
      .from("invoice_items")
      .update({ description: item.description, quantity: item.quantity, rate: item.rate })
      .eq("id", item.id);
    if (error) throw new Error(error.message);
    return;
  }
  const { error } = await supabase.from("invoice_items").insert({
    invoice_id: invoiceId,
    description: item.description,
    quantity: item.quantity,
    rate: item.rate,
    kind: "manual",
  });
  if (error) throw new Error(error.message);
}

export async function deleteInvoiceItem(itemId: string): Promise<void> {
  const { error } = await supabase.from("invoice_items").delete().eq("id", itemId);
  if (error) throw new Error(error.message);
}

/** Recording a payment marks a draft invoice as sent, matching prior behaviour. */
export async function addInvoicePayment(
  invoiceId: string,
  payment: { amount: number; date: string; note: string },
  currentStatus: InvoiceStatus,
): Promise<void> {
  const { error } = await supabase.from("invoice_payments").insert({
    invoice_id: invoiceId,
    amount: payment.amount,
    payment_date: payment.date,
    note: payment.note,
  });
  if (error) throw new Error(error.message);
  if (currentStatus === "draft") {
    const { error: statusError } = await supabase.from("invoices").update({ status: "sent" }).eq("id", invoiceId);
    if (statusError) throw new Error(statusError.message);
  }
}

export async function deleteInvoicePayment(paymentId: string): Promise<void> {
  const { error } = await supabase.from("invoice_payments").delete().eq("id", paymentId);
  if (error) throw new Error(error.message);
}
