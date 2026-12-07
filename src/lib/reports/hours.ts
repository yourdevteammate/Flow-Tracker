import { supabase } from "@/integrations/supabase/client";

/**
 * Report hours come only from the `report_hours` RPC: SQL groups time entries
 * by month × client × project × member. Every on-screen table and every CSV
 * regroups these same rows, so screen and export always match.
 */
export interface HoursCell {
  month: string; // YYYY-MM-01
  clientId: string | null;
  clientName: string | null;
  clientDeleted: boolean;
  projectId: string | null;
  projectName: string | null;
  projectType: "client" | "internal" | "radar" | null;
  projectArchived: boolean;
  membershipId: string;
  memberName: string;
  totalSeconds: number;
  billableSeconds: number;
  entryCount: number;
}

export interface ReportHoursFilters {
  workspaceId: string;
  from: string;
  to: string;
  clientId?: string | "all";
  membershipId?: string | "all";
  projectId?: string | "all";
  projectType?: "client" | "internal" | "all";
  approvedOnly?: boolean;
}

const one = (v: string | undefined) => (v && v !== "all" ? [v] : null);

export async function fetchReportHours(f: ReportHoursFilters): Promise<HoursCell[]> {
  const rpc = supabase.rpc.bind(supabase) as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message: string } | null }>;
  const { data, error } = await rpc("report_hours", {
    p_workspace_id: f.workspaceId,
    p_from: f.from,
    p_to: f.to,
    p_client_ids: one(f.clientId),
    p_membership_ids: one(f.membershipId),
    p_project_ids: one(f.projectId),
    p_project_type: f.projectType && f.projectType !== "all" ? f.projectType : null,
    p_approved_only: Boolean(f.approvedOnly),
  });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    month: String(r["month"]),
    clientId: (r["client_id"] as string | null) ?? null,
    clientName: (r["client_name"] as string | null) ?? null,
    clientDeleted: Boolean(r["client_deleted"]),
    projectId: (r["project_id"] as string | null) ?? null,
    projectName: (r["project_name"] as string | null) ?? null,
    projectType: (r["project_type"] as HoursCell["projectType"]) ?? null,
    projectArchived: Boolean(r["project_archived"]),
    membershipId: String(r["membership_id"]),
    memberName: String(r["member_name"] ?? "Unknown"),
    totalSeconds: Number(r["total_seconds"] ?? 0),
    billableSeconds: Number(r["billable_seconds"] ?? 0),
    entryCount: Number(r["entry_count"] ?? 0),
  }));
}

export type GroupKey = "client" | "member" | "project" | "month";

export interface HoursGroup {
  key: string;
  name: string;
  totalSeconds: number;
  billableSeconds: number;
  children: HoursGroup[];
}

const NO_CLIENT = "__none__";

function keyOf(c: HoursCell, by: GroupKey): [string, string] {
  switch (by) {
    case "client":
      return c.clientId
        ? [c.clientId, `${c.clientName ?? "Client"}${c.clientDeleted ? " (deleted)" : ""}`]
        : [NO_CLIENT, "Internal / no client"];
    case "member":
      return [c.membershipId, c.memberName];
    case "project":
      return c.projectId
        ? [c.projectId, `${c.projectName ?? "Project"}${c.projectArchived ? " (archived)" : ""}`]
        : [NO_CLIENT, "No project"];
    case "month":
      return [c.month, c.month];
  }
}

/** Groups cells by `by`, each with a breakdown by `sub`. Totals are preserved exactly. */
export function groupHours(cells: HoursCell[], by: GroupKey, sub?: GroupKey): HoursGroup[] {
  const map = new Map<string, { g: HoursGroup; cells: HoursCell[] }>();
  for (const c of cells) {
    const [k, name] = keyOf(c, by);
    let e = map.get(k);
    if (!e) {
      e = { g: { key: k, name, totalSeconds: 0, billableSeconds: 0, children: [] }, cells: [] };
      map.set(k, e);
    }
    e.g.totalSeconds += c.totalSeconds;
    e.g.billableSeconds += c.billableSeconds;
    e.cells.push(c);
  }
  const out = [...map.values()].map(({ g, cells: cs }) => ({
    ...g,
    children: sub ? groupHours(cs, sub) : [],
  }));
  return out.sort((a, b) => {
    if (a.key === NO_CLIENT) return 1;
    if (b.key === NO_CLIENT) return -1;
    return by === "month" ? a.key.localeCompare(b.key) : a.name.localeCompare(b.name);
  });
}

export function sumHours(cells: { totalSeconds: number; billableSeconds: number }[]) {
  return cells.reduce(
    (a, c) => ({ totalSeconds: a.totalSeconds + c.totalSeconds, billableSeconds: a.billableSeconds + c.billableSeconds }),
    { totalSeconds: 0, billableSeconds: 0 },
  );
}

export function yearMonths(year: number): string[] {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}-01`);
}

export interface MonthRow {
  key: string;
  name: string;
  months: number[]; // seconds per month (12)
  totalSeconds: number;
}

/** Rows (client or member) × 12 month columns for one year. */
export function monthMatrix(cells: HoursCell[], year: number, rowKey: "client" | "member"): MonthRow[] {
  const months = yearMonths(year);
  return groupHours(cells, rowKey, "month").map((g) => {
    const by = new Map(g.children.map((c) => [c.key, c.totalSeconds]));
    return { key: g.key, name: g.name, months: months.map((m) => by.get(m) ?? 0), totalSeconds: g.totalSeconds };
  });
}

/** Hours with 2 decimals — the one rounding used on screen and in CSV. */
export const hours2 = (seconds: number) => (seconds / 3600).toFixed(2);

function csvCell(v: string | number) {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(headers: string[], rows: (string | number)[][]): string {
  return [headers, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
}

/** Group + breakdown CSV: one line per sub-row, then a group total line. */
export function csvGroups(label: string, subLabel: string, groups: HoursGroup[]): string {
  const rows: (string | number)[][] = [];
  for (const g of groups) {
    for (const c of g.children) {
      rows.push([g.name, c.name, hours2(c.totalSeconds), hours2(c.billableSeconds), hours2(c.totalSeconds - c.billableSeconds)]);
    }
    rows.push([g.name, "Total", hours2(g.totalSeconds), hours2(g.billableSeconds), hours2(g.totalSeconds - g.billableSeconds)]);
  }
  const t = sumHours(groups);
  rows.push(["All", "Total", hours2(t.totalSeconds), hours2(t.billableSeconds), hours2(t.totalSeconds - t.billableSeconds)]);
  return toCsv([label, subLabel, "Hours", "Billable hours", "Non-billable hours"], rows);
}

export function csvMonthMatrix(label: string, year: number, rows: MonthRow[]): string {
  const months = yearMonths(year);
  const totals = months.map((_, i) => rows.reduce((a, r) => a + r.months[i]!, 0));
  return toCsv(
    [label, ...months.map((m) => m.slice(0, 7)), "Total"],
    [
      ...rows.map((r) => [r.name, ...r.months.map(hours2), hours2(r.totalSeconds)]),
      ["Total", ...totals.map(hours2), hours2(totals.reduce((a, b) => a + b, 0))],
    ],
  );
}

/** Report total must equal the Team Time total for the same range and filters. */
export function reconcile(cells: HoursCell[], teamTimeSeconds: number): boolean {
  return sumHours(cells).totalSeconds === teamTimeSeconds;
}
