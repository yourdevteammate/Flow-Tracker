import { supabase } from "@/integrations/supabase/client";

/**
 * Monthly project costs. Member rates live in `member_rates` (owner-only RLS);
 * labor costs come only from the owner-only `project_costs` /
 * `project_cost_breakdown` RPCs and are never stored. Tech costs are project
 * expenses with count_as_cost (Owner/Manager via existing expense RLS).
 */

export interface MemberRate {
  id: string;
  membershipId: string;
  monthlyRate: number;
  currency: string;
  effectiveFrom: string;
  effectiveTo: string | null;
}

export async function fetchMemberRates(membershipId: string): Promise<MemberRate[]> {
  const { data, error } = await supabase
    .from("member_rates")
    .select("id, membership_id, monthly_rate, currency, effective_from, effective_to")
    .eq("membership_id", membershipId)
    .order("effective_from", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: r.id,
    membershipId: r.membership_id,
    monthlyRate: Number(r.monthly_rate),
    currency: r.currency,
    effectiveFrom: r.effective_from,
    effectiveTo: r.effective_to,
  }));
}

export async function addMemberRate(input: {
  organizationId: string;
  membershipId: string;
  monthlyRate: number;
  currency: string;
  effectiveFrom: string;
  effectiveTo: string | null;
}): Promise<void> {
  const { error } = await supabase.from("member_rates").insert({
    organization_id: input.organizationId,
    membership_id: input.membershipId,
    monthly_rate: input.monthlyRate,
    currency: input.currency,
    effective_from: input.effectiveFrom,
    effective_to: input.effectiveTo,
  });
  if (error) throw new Error(error.message);
}

export async function setMemberRateEnd(id: string, effectiveTo: string | null): Promise<void> {
  const { error } = await supabase.from("member_rates").update({ effective_to: effectiveTo }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function deleteMemberRate(id: string): Promise<void> {
  const { error } = await supabase.from("member_rates").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export interface ProjectCostCell {
  projectId: string | null;
  projectName: string;
  projectType: "client" | "internal" | "radar" | null;
  projectArchived: boolean;
  clientId: string | null;
  clientName: string | null;
  month: string;
  laborCost: number;
  techCost: number;
  totalCost: number;
  currency: string;
  skippedRateCount: number;
}

export async function fetchProjectCosts(workspaceId: string, year: number): Promise<ProjectCostCell[]> {
  const { data, error } = await supabase.rpc("project_costs", { p_workspace_id: workspaceId, p_year: year });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    projectId: r.project_id,
    projectName: r.project_name,
    projectType: r.project_type,
    projectArchived: r.project_archived,
    clientId: r.client_id,
    clientName: r.client_name,
    month: r.month,
    laborCost: Number(r.labor_cost),
    techCost: Number(r.tech_cost),
    totalCost: Number(r.total_cost),
    currency: r.currency,
    skippedRateCount: r.skipped_rate_count,
  }));
}

export interface LaborLine {
  membershipId: string;
  memberName: string;
  monthlyRate: number | null;
  projectHours: number;
  totalHours: number;
  fraction: number;
  laborCost: number;
}

export async function fetchCostBreakdown(
  workspaceId: string,
  projectId: string,
  month: string,
): Promise<LaborLine[]> {
  const { data, error } = await supabase.rpc("project_cost_breakdown", {
    p_workspace_id: workspaceId,
    p_project_id: projectId,
    p_month: month,
  });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    membershipId: r.membership_id,
    memberName: r.member_name,
    monthlyRate: r.monthly_rate === null ? null : Number(r.monthly_rate),
    projectHours: Number(r.project_hours ?? 0),
    totalHours: Number(r.total_hours ?? 0),
    fraction: Number(r.fraction ?? 0),
    laborCost: Number(r.labor_cost ?? 0),
  }));
}

/* ---------------- Tech costs (project expenses counted as cost) ---------------- */

export interface TechCost {
  id: string;
  month: string;
  amount: number;
  categoryId: string;
  vendor: string | null;
  notes: string;
  invoiced: boolean;
}

export async function fetchTechCosts(projectId: string): Promise<TechCost[]> {
  const { data, error } = await supabase
    .from("expenses")
    .select("id, expense_date, amount, category_id, vendor, description, invoice_id")
    .eq("project_id", projectId)
    .eq("count_as_cost", true)
    .order("expense_date", { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: r.id,
    month: r.expense_date.slice(0, 7) + "-01",
    amount: Number(r.amount),
    categoryId: r.category_id,
    vendor: r.vendor,
    notes: r.description,
    invoiced: r.invoice_id !== null,
  }));
}

export interface TechCostInput {
  month: string; // YYYY-MM-01
  amount: number;
  categoryId: string;
  vendor: string;
  notes: string;
}

export async function saveTechCost(
  ctx: { organizationId: string; workspaceId: string; projectId: string },
  input: TechCostInput,
  id?: string,
): Promise<void> {
  const payload = {
    expense_date: input.month,
    amount: input.amount,
    category_id: input.categoryId,
    vendor: input.vendor.trim() || null,
    description: input.notes.trim(),
    name: input.vendor.trim() || "Tech cost",
    project_id: ctx.projectId,
    count_as_cost: true,
    billable: false,
  };
  const { error } = id
    ? await supabase.from("expenses").update(payload).eq("id", id)
    : await supabase
        .from("expenses")
        .insert({ ...payload, organization_id: ctx.organizationId, workspace_id: ctx.workspaceId });
  if (error) throw new Error(error.message);
}

export async function deleteTechCost(id: string): Promise<void> {
  const { error } = await supabase.from("expenses").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/* ---------------- Formula mirror (tests only; the RPC is the source of truth) ---------------- */

export interface AllocationInput {
  rates: { membershipId: string; monthlyRate: number; currency: string; effectiveFrom: string; effectiveTo: string | null }[];
  hours: { membershipId: string; projectId: string | null; month: string; hours: number }[];
  tech: { projectId: string; month: string; amount: number }[];
  currency: string;
}

function monthEnd(month: string) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y!, m!, 0);
  return `${y}-${String(m).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function rateFor(rates: AllocationInput["rates"], membershipId: string, month: string, currency: string) {
  const end = monthEnd(month);
  const r = rates
    .filter(
      (x) =>
        x.membershipId === membershipId &&
        x.currency === currency &&
        x.effectiveFrom <= month &&
        (x.effectiveTo === null || x.effectiveTo >= end),
    )
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
  return r?.monthlyRate ?? 0;
}

/** labor(P,M) = Σ rate(m,M) × hours(m,P,M) / hours(m,all,M); cost = labor + tech. Key: `${projectId ?? "none"}|${month}`. */
export function allocateLabor(input: AllocationInput): Map<string, { labor: number; tech: number; total: number }> {
  const totals = new Map<string, number>();
  for (const h of input.hours) {
    const k = `${h.membershipId}|${h.month}`;
    totals.set(k, (totals.get(k) ?? 0) + h.hours);
  }
  const out = new Map<string, { labor: number; tech: number; total: number }>();
  const get = (k: string) => out.get(k) ?? out.set(k, { labor: 0, tech: 0, total: 0 }).get(k)!;
  for (const h of input.hours) {
    const tot = totals.get(`${h.membershipId}|${h.month}`) ?? 0;
    if (!tot) continue;
    const labor = (rateFor(input.rates, h.membershipId, h.month, input.currency) * h.hours) / tot;
    const c = get(`${h.projectId ?? "none"}|${h.month}`);
    c.labor += labor;
    c.total += labor;
  }
  for (const t of input.tech) {
    const c = get(`${t.projectId}|${t.month}`);
    c.tech += t.amount;
    c.total += t.amount;
  }
  return out;
}
