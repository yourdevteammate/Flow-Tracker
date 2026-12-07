import { useQuery } from "@tanstack/react-query";
import { fetchReportHours } from "@/lib/reports/hours";
import { fetchProjectCosts } from "@/lib/costs/api";
import { toISODate } from "@/lib/time/api";

/**
 * Read-only per-project totals for project lists and overviews.
 * Hours come from the `report_hours` RPC (all time); costs from the
 * owner-only `project_costs` RPC — never computed or stored here.
 */
const ALL_TIME_FROM = "2000-01-01";

function tomorrow() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return toISODate(d);
}

export function currentMonthKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

export function useProjectHours(workspaceId: string | undefined, projectId?: string) {
  return useQuery({
    queryKey: ["project-total-hours", workspaceId, projectId ?? "all"],
    enabled: Boolean(workspaceId),
    queryFn: () =>
      fetchReportHours({ workspaceId: workspaceId!, from: ALL_TIME_FROM, to: tomorrow(), projectId: projectId ?? "all" }),
  });
}

export function useProjectCosts(workspaceId: string | undefined, enabled: boolean) {
  const year = new Date().getFullYear();
  return useQuery({
    queryKey: ["project-total-costs", workspaceId, year],
    enabled: Boolean(workspaceId) && enabled,
    queryFn: () => fetchProjectCosts(workspaceId!, year),
  });
}

export function formatHours(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

export function formatMoney(amount: number, currency = "USD") {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${Math.round(amount)} ${currency}`;
  }
}
