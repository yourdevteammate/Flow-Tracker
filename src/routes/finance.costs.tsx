import { Fragment, useMemo, useState } from "react";
import { FiltersMenu } from "@/components/app/filters-menu";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { EmptyState, PageHeader, Panel, StatusBadge } from "@/components/app/common";
import { useOrganization } from "@/lib/auth/organization-context";
import { usePermissions } from "@/lib/permissions";
import { toCsv } from "@/lib/reports/hours";
import { downloadCsv } from "@/lib/reports/api";
import { fetchCostBreakdown, fetchProjectCosts, fetchTechCosts, type ProjectCostCell } from "@/lib/costs/api";

export const Route = createFileRoute("/finance/costs")({
  head: () => ({ meta: [{ title: "Project costs · Flowtracker" }] }),
  component: CostsRoute,
});

function CostsRoute() {
  const perms = usePermissions();
  if (perms.role !== "owner") {
    return (
      <div className="p-6">
        <Panel>
          <EmptyState title="Only owners can view project costs" description="Project costs include monthly rates, which are visible to the organization owner only." />
        </Panel>
      </div>
    );
  }
  return <CostsPage />;
}

type Measure = "total" | "labor" | "tech";
const MONTHS = (year: number) => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}-01`);
const pick = (c: ProjectCostCell, m: Measure) => (m === "labor" ? c.laborCost : m === "tech" ? c.techCost : c.totalCost);
const money = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface Row {
  key: string;
  name: string;
  projectId: string | null;
  archived: boolean;
  type: "client" | "internal" | "radar" | null;
  months: number[];
  total: number;
}

function buildRows(cells: ProjectCostCell[], year: number, measure: Measure, by: "project" | "client"): Row[] {
  const months = MONTHS(year);
  const map = new Map<string, Row>();
  for (const c of cells) {
    const key = by === "project" ? (c.projectId ?? "none") : c.clientId ?? (c.projectId ? "internal" : "none");
    const name =
      by === "project"
        ? c.projectName
        : c.clientId
          ? (c.clientName ?? "Client")
          : c.projectId
            ? "Internal"
            : "Unallocated (no project)";
    let r = map.get(key);
    if (!r) {
      r = { key, name, projectId: by === "project" ? c.projectId : null, archived: by === "project" && c.projectArchived, type: c.projectType, months: months.map(() => 0), total: 0 };
      map.set(key, r);
    }
    const i = months.indexOf(c.month);
    if (i >= 0) {
      r.months[i]! += pick(c, measure);
      r.total += pick(c, measure);
    }
  }
  return [...map.values()].filter((r) => r.total !== 0).sort((a, b) => {
    const last = (r: Row) => (r.key === "none" ? 2 : r.key === "internal" ? 1 : 0);
    return last(a) - last(b) || a.name.localeCompare(b.name);
  });
}

function CostsPage() {
  const { activeWorkspace } = useOrganization();
  const workspaceId = activeWorkspace?.id ?? null;
  const [year, setYear] = useState(2026);
  const [measure, setMeasure] = useState<Measure>("total");
  const [by, setBy] = useState<"project" | "client">("project");
  const [cell, setCell] = useState<{ projectId: string; name: string; month: string } | null>(null);

  const q = useQuery({
    queryKey: ["project-costs", workspaceId, year],
    queryFn: () => fetchProjectCosts(workspaceId!, year),
    enabled: Boolean(workspaceId),
  });
  const cells = q.data ?? [];
  const currency = cells[0]?.currency ?? (activeWorkspace as { currency?: string | null } | null)?.currency ?? "USD";
  const skipped = cells[0]?.skippedRateCount ?? 0;
  const rows = useMemo(() => buildRows(cells, year, measure, by), [cells, year, measure, by]);
  const months = MONTHS(year);
  const colTotals = months.map((_, i) => rows.reduce((a, r) => a + r.months[i]!, 0));
  const grand = colTotals.reduce((a, b) => a + b, 0);
  const labor = cells.reduce((a, c) => a + c.laborCost, 0);
  const tech = cells.reduce((a, c) => a + c.techCost, 0);

  const exportCsv = () =>
    downloadCsv(
      `project-costs-${by}-${measure}-${year}.csv`,
      toCsv(
        [by === "project" ? "Project" : "Client", ...months.map((m) => m.slice(0, 7)), `Total (${currency})`],
        [
          ...rows.map((r) => [r.name, ...r.months.map((v) => v.toFixed(2)), r.total.toFixed(2)]),
          ["Total", ...colTotals.map((v) => v.toFixed(2)), grand.toFixed(2)],
        ],
      ),
    );

  return (
    <div>
      <PageHeader
        title="Project costs"
        subtitle="Labor (each person's monthly rate split by their share of tracked hours) plus tech costs, per project and month."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <FiltersMenu>
            <Select value={by} onValueChange={(v) => setBy(v as "project" | "client")}>
              <SelectTrigger className="h-8 w-[130px] text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="project">By project</SelectItem>
                <SelectItem value="client">By client</SelectItem>
              </SelectContent>
            </Select>
            <Select value={measure} onValueChange={(v) => setMeasure(v as Measure)}>
              <SelectTrigger className="h-8 w-[110px] text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="total">Total</SelectItem>
                <SelectItem value="labor">Labor</SelectItem>
                <SelectItem value="tech">Tech</SelectItem>
              </SelectContent>
            </Select>
            <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
              <SelectTrigger className="h-8 w-[90px] text-xs" aria-label="Year"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Array.from({ length: 5 }, (_, i) => Math.max(2026, new Date().getFullYear()) - i).map((y) => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            </FiltersMenu>
            <Button size="sm" variant="outline" className="h-8 text-xs" disabled={!rows.length} onClick={exportCsv}>
              <Download className="mr-1 h-3.5 w-3.5" /> CSV
            </Button>
          </div>
        }
      />
      <div className="space-y-3 p-4">
        {skipped > 0 ? (
          <Panel bodyClassName="p-3 text-[12px] text-warning-foreground">
            {skipped} rate{skipped === 1 ? "" : "s"} not in {currency} {skipped === 1 ? "was" : "were"} skipped. Re-enter them in {currency} to include that labor.
          </Panel>
        ) : null}
        <Panel bodyClassName="flex flex-wrap gap-6 p-3 text-[13px]">
          <div><div className="text-[11px] text-muted-foreground">Total {year}</div><div className="num font-semibold">{money(labor + tech)} {currency}</div></div>
          <div><div className="text-[11px] text-muted-foreground">Labor</div><div className="num font-semibold">{money(labor)}</div></div>
          <div><div className="text-[11px] text-muted-foreground">Tech</div><div className="num font-semibold">{money(tech)}</div></div>
        </Panel>
        <Panel title={`${by === "project" ? "Projects" : "Clients"} × months · ${measure === "total" ? "total cost" : measure} (${currency})`} bodyClassName="p-0">
          {q.isLoading ? (
            <div className="space-y-2 p-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-7 w-full" />)}</div>
          ) : q.isError ? (
            <EmptyState title="Couldn't load project costs" description={q.error instanceof Error ? q.error.message : "Refresh the page to try again."} />
          ) : rows.length === 0 ? (
            <EmptyState
              title={`No costs in ${year}`}
              description="Add monthly rates in Team → People (open a person, Monthly rate) and tech costs on a project's Costs tab. Labor only appears for months with tracked time."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                    <th className="data-cell text-left font-medium">{by === "project" ? "Project" : "Client"}</th>
                    {months.map((m) => (
                      <th key={m} className="data-cell text-right font-medium">
                        {new Date(year, Number(m.slice(5, 7)) - 1, 1).toLocaleDateString(undefined, { month: "short" })}
                      </th>
                    ))}
                    <th className="data-cell text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <Fragment key={r.key}>
                      <tr className="border-b border-border">
                        <td className="data-cell whitespace-nowrap">
                          {r.name}
                          {r.archived ? <span className="ml-2"><StatusBadge tone="neutral">Archived</StatusBadge></span> : null}
                          {by === "project" && r.type === "internal" ? <span className="ml-2 text-[11px] text-muted-foreground">Internal</span> : null}
                        </td>
                        {r.months.map((v, i) => (
                          <td key={i} className="data-cell num text-right">
                            {v && r.projectId ? (
                              <button type="button" className="hover:underline" onClick={() => setCell({ projectId: r.projectId!, name: r.name, month: months[i]! })}>
                                {money(v)}
                              </button>
                            ) : v ? money(v) : <span className="text-muted-foreground">—</span>}
                          </td>
                        ))}
                        <td className="data-cell num text-right font-medium">{money(r.total)}</td>
                      </tr>
                    </Fragment>
                  ))}
                  <tr className="font-medium">
                    <td className="data-cell">Total</td>
                    {colTotals.map((v, i) => <td key={i} className="data-cell num text-right">{money(v)}</td>)}
                    <td className="data-cell num text-right">{money(grand)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
      <BreakdownSheet workspaceId={workspaceId} cell={cell} currency={currency} onClose={() => setCell(null)} />
    </div>
  );
}

function BreakdownSheet({
  workspaceId,
  cell,
  currency,
  onClose,
}: {
  workspaceId: string | null;
  cell: { projectId: string; name: string; month: string } | null;
  currency: string;
  onClose: () => void;
}) {
  const laborQ = useQuery({
    queryKey: ["project-costs", "breakdown", workspaceId, cell?.projectId, cell?.month],
    queryFn: () => fetchCostBreakdown(workspaceId!, cell!.projectId, cell!.month),
    enabled: Boolean(workspaceId && cell),
  });
  const techQ = useQuery({
    queryKey: ["tech-costs", cell?.projectId],
    queryFn: () => fetchTechCosts(cell!.projectId),
    enabled: Boolean(cell),
  });
  const tech = (techQ.data ?? []).filter((t) => t.month === cell?.month);
  const label = cell ? new Date(Number(cell.month.slice(0, 4)), Number(cell.month.slice(5, 7)) - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : "";
  return (
    <Sheet open={cell !== null} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{cell?.name}</SheetTitle>
          <SheetDescription>{label} · cost breakdown ({currency})</SheetDescription>
        </SheetHeader>
        <div className="mt-4 space-y-4">
          <div>
            <div className="mb-1 text-[12px] font-medium">Labor</div>
            {laborQ.isLoading ? (
              <Skeleton className="h-16 w-full" />
            ) : (laborQ.data ?? []).length === 0 ? (
              <p className="text-[12px] text-muted-foreground">No tracked time on this project this month.</p>
            ) : (
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="border-b border-border text-[10px] uppercase text-muted-foreground">
                    <th className="py-1 text-left font-medium">Person</th>
                    <th className="py-1 text-right font-medium">Rate</th>
                    <th className="py-1 text-right font-medium">Hours here</th>
                    <th className="py-1 text-right font-medium">All hours</th>
                    <th className="py-1 text-right font-medium">Share</th>
                    <th className="py-1 text-right font-medium">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {(laborQ.data ?? []).map((l) => (
                    <tr key={l.membershipId} className="border-b border-border">
                      <td className="py-1">{l.memberName}</td>
                      <td className="num py-1 text-right">{l.monthlyRate === null ? "No rate" : money(l.monthlyRate)}</td>
                      <td className="num py-1 text-right">{l.projectHours.toFixed(2)}</td>
                      <td className="num py-1 text-right">{l.totalHours.toFixed(2)}</td>
                      <td className="num py-1 text-right">{(l.fraction * 100).toFixed(1)}%</td>
                      <td className="num py-1 text-right">{money(l.laborCost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div>
            <div className="mb-1 text-[12px] font-medium">Tech</div>
            {tech.length === 0 ? (
              <p className="text-[12px] text-muted-foreground">No tech costs this month.</p>
            ) : (
              <ul className="divide-y divide-border text-[12px]">
                {tech.map((t) => (
                  <li key={t.id} className="flex justify-between py-1">
                    <span>{t.vendor ?? "Tech cost"}{t.notes ? ` · ${t.notes}` : ""}</span>
                    <span className="num">{money(t.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
