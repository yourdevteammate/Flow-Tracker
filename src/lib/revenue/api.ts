import { endOfMonth, format, startOfMonth } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { allocateByWeight, equalPercents, allocateByPercent } from "./allocation";

export type PeopleMethod = "none" | "fixed" | "hours";
export type RevenueKind = "manual" | "invoice";

export interface RevenuePersonShare {
  membershipId: string;
  percent: number;
  amount: number;
}

export interface RevenueProjectShare {
  projectId: string | null;
  percent: number;
  amount: number;
  peopleMethod: PeopleMethod;
  periodStart: string | null;
  periodEnd: string | null;
  people: RevenuePersonShare[];
}

export interface RevenueItem {
  id: string;
  kind: RevenueKind;
  name: string;
  description: string;
  date: string;
  amount: number;
  currency: string;
  clientId: string | null;
  source: string;
  invoiceId: string | null;
  projects: RevenueProjectShare[];
}

const monthBounds = (date: string) => {
  const d = new Date(`${date}T00:00:00`);
  return {
    start: format(startOfMonth(d), "yyyy-MM-dd"),
    end: format(endOfMonth(d), "yyyy-MM-dd"),
  };
};

/** All revenue (manual + invoice payments) in a workspace and date range, people shares resolved. */
export async function fetchRevenue(filters: {
  organizationId: string;
  workspaceId: string;
  start: string;
  end: string;
}): Promise<RevenueItem[]> {
  const [manualRes, paymentsRes] = await Promise.all([
    supabase
      .from("revenue_entries")
      .select(
        "id, name, description, amount, currency, revenue_date, client_id, source, revenue_project_shares(id, project_id, percent, amount, people_method, period_start, period_end, revenue_person_shares(organization_membership_id, percent, amount))",
      )
      .eq("organization_id", filters.organizationId)
      .eq("workspace_id", filters.workspaceId)
      .gte("revenue_date", filters.start)
      .lte("revenue_date", filters.end)
      .order("revenue_date", { ascending: false }),
    supabase
      .from("invoice_payments")
      .select(
        "id, payment_date, amount, note, invoices!inner(id, number, workspace_id, organization_id, client_id, currency, period_start, period_end, status, invoice_projects(project_id))",
      )
      .eq("invoices.organization_id", filters.organizationId)
      .eq("invoices.workspace_id", filters.workspaceId)
      .gte("payment_date", filters.start)
      .lte("payment_date", filters.end)
      .order("payment_date", { ascending: false }),
  ]);
  if (manualRes.error) throw new Error(manualRes.error.message);
  if (paymentsRes.error) throw new Error(paymentsRes.error.message);

  const items: RevenueItem[] = [];

  for (const row of manualRes.data ?? []) {
    items.push({
      id: row.id,
      kind: "manual",
      name: row.name,
      description: row.description,
      date: row.revenue_date,
      amount: Number(row.amount),
      currency: row.currency,
      clientId: row.client_id,
      source: row.source,
      invoiceId: null,
      projects: (row.revenue_project_shares ?? []).map((s) => ({
        projectId: s.project_id,
        percent: Number(s.percent),
        amount: Number(s.amount),
        peopleMethod: s.people_method as PeopleMethod,
        periodStart: s.period_start,
        periodEnd: s.period_end,
        people: (s.revenue_person_shares ?? []).map((p) => ({
          membershipId: p.organization_membership_id,
          percent: Number(p.percent),
          amount: Number(p.amount),
        })),
      })),
    });
  }

  type Inv = {
    id: string;
    number: string;
    client_id: string;
    currency: string;
    period_start: string | null;
    period_end: string | null;
    status: string;
    invoice_projects: { project_id: string }[] | null;
  };
  for (const row of paymentsRes.data ?? []) {
    const inv = row.invoices as unknown as Inv;
    if (!inv || inv.status === "void") continue;
    const amount = Number(row.amount);
    const projectIds = (inv.invoice_projects ?? []).map((p) => p.project_id);
    const month = monthBounds(row.payment_date);
    const periodStart = inv.period_start ?? month.start;
    const periodEnd = inv.period_end ?? month.end;
    const percents = projectIds.length ? equalPercents(projectIds.length) : [100];
    const amounts = allocateByPercent(amount, percents);
    items.push({
      id: `payment-${row.id}`,
      kind: "invoice",
      name: `Invoice ${inv.number}`,
      description: row.note ?? "",
      date: row.payment_date,
      amount,
      currency: inv.currency,
      clientId: inv.client_id,
      source: "invoice",
      invoiceId: inv.id,
      projects: (projectIds.length ? projectIds : [null]).map((pid, i) => ({
        projectId: pid,
        percent: percents[i] ?? 0,
        amount: amounts[i] ?? 0,
        peopleMethod: pid ? "hours" : "none",
        periodStart,
        periodEnd,
        people: [],
      })),
    });
  }

  await resolveHoursShares(filters.organizationId, filters.workspaceId, items);
  return items.sort((a, b) => b.date.localeCompare(a.date));
}

/** Fills people shares for project shares that credit people by hours worked. */
async function resolveHoursShares(organizationId: string, workspaceId: string, items: RevenueItem[]) {
  const shares = items.flatMap((i) =>
    i.projects
      .filter((s) => s.peopleMethod === "hours" && s.projectId)
      .map((s) => {
        if (!s.periodStart || !s.periodEnd) {
          const m = monthBounds(i.date);
          s.periodStart = s.periodStart ?? m.start;
          s.periodEnd = s.periodEnd ?? m.end;
        }
        return s;
      }),
  );
  if (!shares.length) return;
  const projectIds = [...new Set(shares.map((s) => s.projectId!))];
  const minStart = shares.reduce((a, s) => (s.periodStart! < a ? s.periodStart! : a), shares[0]!.periodStart!);
  const maxEnd = shares.reduce((a, s) => (s.periodEnd! > a ? s.periodEnd! : a), shares[0]!.periodEnd!);

  const { data, error } = await supabase
    .from("time_entries")
    .select("project_id, organization_membership_id, duration_seconds, entry_date")
    .eq("organization_id", organizationId)
    .eq("workspace_id", workspaceId)
    .in("project_id", projectIds)
    .is("deleted_at", null)
    .gte("entry_date", minStart)
    .lte("entry_date", maxEnd)
    .limit(10000);
  if (error) throw new Error(error.message);
  const entries = data ?? [];

  for (const s of shares) {
    const weights = new Map<string, number>();
    for (const e of entries) {
      if (e.project_id !== s.projectId || e.entry_date < s.periodStart! || e.entry_date > s.periodEnd!) continue;
      weights.set(e.organization_membership_id, (weights.get(e.organization_membership_id) ?? 0) + e.duration_seconds);
    }
    s.people = allocateByWeight(s.amount, weights).map((r) => ({
      membershipId: r.key,
      percent: r.percent,
      amount: r.amount,
    }));
  }
}

export interface RevenueInput {
  id?: string | null;
  organizationId: string;
  workspaceId: string;
  name: string;
  description: string;
  amount: number;
  currency: string;
  date: string;
  clientId: string | null;
  source: string;
  projects: {
    projectId: string;
    percent: number;
    peopleMethod: PeopleMethod;
    periodStart: string | null;
    periodEnd: string | null;
    people: { membershipId: string; percent: number }[];
  }[];
}

export async function saveRevenue(input: RevenueInput): Promise<string> {
  const { data, error } = await supabase.rpc("save_revenue_entry", {
    payload: {
      id: input.id ?? null,
      organization_id: input.organizationId,
      workspace_id: input.workspaceId,
      name: input.name,
      description: input.description,
      amount: input.amount,
      currency: input.currency,
      revenue_date: input.date,
      client_id: input.clientId,
      source: input.source,
      projects: input.projects.map((p) => ({
        project_id: p.projectId,
        percent: p.percent,
        people_method: p.peopleMethod,
        period_start: p.periodStart,
        period_end: p.periodEnd,
        people: p.people.map((x) => ({ membership_id: x.membershipId, percent: x.percent })),
      })),
    },
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function deleteRevenue(id: string): Promise<void> {
  const { error } = await supabase.rpc("delete_revenue_entry", { p_id: id });
  if (error) throw new Error(error.message);
}
