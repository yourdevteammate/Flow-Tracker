import { useMemo, useState } from "react";
import { FiltersMenu } from "@/components/app/filters-menu";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  endOfMonth,
  endOfQuarter,
  endOfYear,
  format,
  startOfMonth,
  startOfQuarter,
  startOfYear,
  subMonths,
} from "date-fns";
import { ChevronDown, ChevronRight, Loader2, Pencil, Plus, Trash2, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { RequirePermission } from "@/components/app/permission";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog, EmptyState, KeyValue, PageHeader, Panel, StatusBadge } from "@/components/app/common";
import { useOrganization } from "@/lib/auth/organization-context";
import { fetchMembers } from "@/lib/members/api";
import { fetchProjects } from "@/lib/projects/api";
import { fetchClients } from "@/lib/clients/api";
import { deleteRevenue, fetchRevenue, saveRevenue, type PeopleMethod, type RevenueItem } from "@/lib/revenue/api";
import { allocateByPercent, equalPercents, percentTotal } from "@/lib/revenue/allocation";
import { formatMoney, isoDate } from "@/lib/format";

export const Route = createFileRoute("/revenue")({
  head: () => ({
    meta: [
      { title: "Revenue — income by project and person | Flowtracker" },
      { name: "description", content: "Track revenue from invoices and manual entries, shared across projects and people." },
      { property: "og:title", content: "Revenue — income by project and person | Flowtracker" },
      { property: "og:description", content: "See where revenue comes from and how it is shared." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: GuardedRevenuePage,
});

type Period = "this_month" | "last_month" | "this_quarter" | "this_year" | "custom";
type View = "projects" | "people" | "all";
type SplitMode = "single" | "equal" | "percent";

const SOURCES: { value: string; label: string }[] = [
  { value: "one_off", label: "One-off payment" },
  { value: "retainer", label: "Retainer" },
  { value: "milestone", label: "Milestone" },
  { value: "other", label: "Other" },
];
const sourceLabel = (s: string) =>
  s === "invoice" ? "Invoice payment" : (SOURCES.find((x) => x.value === s)?.label ?? s);

function periodRange(p: Period, custom: { start: string; end: string }) {
  const now = new Date();
  const f = (d: Date) => format(d, "yyyy-MM-dd");
  switch (p) {
    case "this_month": return { start: f(startOfMonth(now)), end: f(endOfMonth(now)) };
    case "last_month": { const d = subMonths(now, 1); return { start: f(startOfMonth(d)), end: f(endOfMonth(d)) }; }
    case "this_quarter": return { start: f(startOfQuarter(now)), end: f(endOfQuarter(now)) };
    case "this_year": return { start: f(startOfYear(now)), end: f(endOfYear(now)) };
    default: return custom;
  }
}

function RevenuePage() {
  const { activeOrganization, activeWorkspace, activeOrganizationMembership } = useOrganization();
  const queryClient = useQueryClient();
  const orgId = activeOrganization?.id ?? null;
  const workspaceId = activeWorkspace?.id ?? null;
  const currency = activeWorkspace?.currency ?? "USD";

  const [period, setPeriod] = useState<Period>("this_month");
  const [custom, setCustom] = useState({ start: isoDate(startOfMonth(new Date())), end: isoDate(endOfMonth(new Date())) });
  const range = periodRange(period, custom);
  const [view, setView] = useState<View>("projects");
  const [filterProject, setFilterProject] = useState("all");
  const [filterClient, setFilterClient] = useState("all");
  const [filterSource, setFilterSource] = useState("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<RevenueItem | null>(null);
  const [confirm, setConfirm] = useState<RevenueItem | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const revenueQuery = useQuery({
    queryKey: ["revenue", orgId, workspaceId, range.start, range.end],
    queryFn: () => fetchRevenue({ organizationId: orgId!, workspaceId: workspaceId!, ...range }),
    enabled: Boolean(orgId && workspaceId),
  });
  const projectsQuery = useQuery({
    queryKey: ["projects", orgId, workspaceId, "revenue"],
    queryFn: () => fetchProjects({ organizationId: orgId!, membershipId: activeOrganizationMembership?.id ?? null, workspaceId: workspaceId!, status: "all" }),
    enabled: Boolean(orgId && workspaceId),
  });
  const clientsQuery = useQuery({
    queryKey: ["clients", orgId, workspaceId, "revenue"],
    queryFn: () => fetchClients({ organizationId: orgId!, workspaceId: workspaceId!, status: "all" }),
    enabled: Boolean(orgId && workspaceId),
  });
  const membersQuery = useQuery({
    queryKey: ["revenue-members", orgId],
    queryFn: () => fetchMembers({ organizationId: orgId!, status: "active", pageSize: 200 }),
    enabled: Boolean(orgId),
  });

  const items = useMemo(() => revenueQuery.data ?? [], [revenueQuery.data]);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);
  const clients = useMemo(() => clientsQuery.data ?? [], [clientsQuery.data]);
  const members = useMemo(() => membersQuery.data?.rows ?? [], [membersQuery.data]);
  const projectName = (id: string | null) => (id ? (projects.find((p) => p.id === id)?.name ?? "Project") : "No project");
  const clientName = (id: string | null) => (id ? (clients.find((c) => c.id === id)?.name ?? "Client") : "—");
  const personName = (id: string) => {
    const m = members.find((x) => x.id === id);
    return m?.fullName || m?.email || "Teammate";
  };
  const money = (n: number) => formatMoney(n, currency);

  const filtered = items.filter(
    (i) =>
      (filterClient === "all" || i.clientId === filterClient) &&
      (filterSource === "all" || (filterSource === "invoice" ? i.kind === "invoice" : i.kind === "manual" && i.source === filterSource)) &&
      (filterProject === "all" || i.projects.some((p) => p.projectId === filterProject)),
  );

  const totals = useMemo(() => {
    const total = filtered.reduce((a, i) => a + i.amount, 0);
    const fromInvoices = filtered.filter((i) => i.kind === "invoice").reduce((a, i) => a + i.amount, 0);
    const byProject = new Map<string, { amount: number; rows: { item: RevenueItem; amount: number; percent: number }[] }>();
    const byPerson = new Map<string, { amount: number; rows: { item: RevenueItem; projectId: string | null; amount: number; method: PeopleMethod }[] }>();
    for (const i of filtered) {
      for (const s of i.projects) {
        const key = s.projectId ?? "none";
        const p = byProject.get(key) ?? { amount: 0, rows: [] };
        p.amount += s.amount;
        p.rows.push({ item: i, amount: s.amount, percent: s.percent });
        byProject.set(key, p);
        for (const ps of s.people) {
          const q = byPerson.get(ps.membershipId) ?? { amount: 0, rows: [] };
          q.amount += ps.amount;
          q.rows.push({ item: i, projectId: s.projectId, amount: ps.amount, method: s.peopleMethod });
          byPerson.set(ps.membershipId, q);
        }
      }
    }
    for (const p of projects) if (!byProject.has(p.id) && filterProject === "all") byProject.set(p.id, { amount: 0, rows: [] });
    let top: string | null = null;
    let topAmt = 0;
    for (const [k, v] of byProject) if (k !== "none" && v.amount > topAmt) { top = k; topAmt = v.amount; }
    return { total, fromInvoices, manual: total - fromInvoices, byProject, byPerson, top };
  }, [filtered, projects, filterProject]);

  const remove = useMutation({
    mutationFn: (i: RevenueItem) => deleteRevenue(i.id),
    onSuccess: () => {
      toast.success("Revenue deleted");
      void queryClient.invalidateQueries({ queryKey: ["revenue", orgId] });
      setConfirm(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggle = (k: string) =>
    setExpanded((prev) => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const loading = revenueQuery.isLoading || projectsQuery.isLoading;
  const error = revenueQuery.error || projectsQuery.error;

  return (
    <div>
      <PageHeader
        title="Revenue"
        actions={
          <Button size="sm" onClick={() => { setEditing(null); setFormOpen(true); }} disabled={!orgId || !workspaceId}>
            <Plus className="mr-1 h-4 w-4" /> Add revenue
          </Button>
        }
        tabs={
          <Tabs value={view} onValueChange={(v) => setView(v as View)}>
            <TabsList>
              <TabsTrigger value="projects">By project</TabsTrigger>
              <TabsTrigger value="people">By person</TabsTrigger>
              <TabsTrigger value="all">All revenue</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      />
      <div className="space-y-4 p-6">
        <div className="flex justify-end">
          <FiltersMenu
            activeCount={Number(period !== "this_month") + Number(filterProject !== "all") + Number(filterClient !== "all") + Number(filterSource !== "all")}
            onReset={() => {
              setPeriod("this_month");
              setFilterProject("all");
              setFilterClient("all");
              setFilterSource("all");
            }}
          >
          <Select value={period} onValueChange={(v) => setPeriod(v as Period)}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="this_month">This month</SelectItem>
              <SelectItem value="last_month">Last month</SelectItem>
              <SelectItem value="this_quarter">This quarter</SelectItem>
              <SelectItem value="this_year">This year</SelectItem>
              <SelectItem value="custom">Custom</SelectItem>
            </SelectContent>
          </Select>
          {period === "custom" && (
            <>
              <Input type="date" className="w-40" value={custom.start} onChange={(e) => setCustom({ ...custom, start: e.target.value })} />
              <Input type="date" className="w-40" value={custom.end} onChange={(e) => setCustom({ ...custom, end: e.target.value })} />
            </>
          )}
          <Select value={filterProject} onValueChange={setFilterProject}>
            <SelectTrigger className="w-44"><SelectValue placeholder="Project" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All projects</SelectItem>
              {projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filterClient} onValueChange={setFilterClient}>
            <SelectTrigger className="w-44"><SelectValue placeholder="Client" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All clients</SelectItem>
              {clients.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filterSource} onValueChange={setFilterSource}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sources</SelectItem>
              <SelectItem value="invoice">Invoice payments</SelectItem>
              {SOURCES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
            </SelectContent>
          </Select>
          </FiltersMenu>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <Panel><KeyValue label="Total revenue" value={money(totals.total)} /></Panel>
          <Panel><KeyValue label="From invoices" value={money(totals.fromInvoices)} /></Panel>
          <Panel><KeyValue label="Manual" value={money(totals.manual)} /></Panel>
          <Panel><KeyValue label="Top project" value={totals.top ? projectName(totals.top) : "—"} /></Panel>
        </div>

        {error ? (
          <Panel><div role="alert" className="text-sm text-destructive">{(error as Error).message}</div></Panel>
        ) : loading ? (
          <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : view === "projects" ? (
          <Panel bodyClassName="p-0">
            {totals.byProject.size === 0 ? (
              <EmptyState icon={<TrendingUp className="h-5 w-5" />} title="No revenue yet" />
            ) : (
              <div className="divide-y divide-border">
                {[...totals.byProject.entries()].sort((a, b) => b[1].amount - a[1].amount).map(([key, v]) => (
                  <div key={key}>
                    <button type="button" className="flex w-full items-center gap-2 px-4 py-3 text-left hover:bg-muted/40" onClick={() => toggle(`p-${key}`)}>
                      {expanded.has(`p-${key}`) ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      <span className="flex-1 truncate font-medium">{key === "none" ? "No project" : projectName(key)}</span>
                      <span className="text-xs text-muted-foreground">{v.rows.length} items</span>
                      <span className="num w-28 text-right font-medium">{money(v.amount)}</span>
                    </button>
                    {expanded.has(`p-${key}`) && v.rows.map((r, idx) => (
                      <div key={idx} className="flex items-center gap-2 py-2 pr-4 pl-10 text-sm">
                        <span className="flex-1 truncate">
                          {r.item.name}
                          {r.item.projects.length > 1 && <span className="text-muted-foreground"> — {Math.round(r.percent * 10) / 10}% of {money(r.item.amount)}</span>}
                        </span>
                        <span className="text-xs text-muted-foreground">{r.item.date}</span>
                        <span className="num w-28 text-right">{money(r.amount)}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </Panel>
        ) : view === "people" ? (
          <Panel bodyClassName="p-0">
            {totals.byPerson.size === 0 ? (
              <EmptyState title="No revenue credited to people" description="Share revenue with people by fixed shares or hours worked." />
            ) : (
              <div className="divide-y divide-border">
                {[...totals.byPerson.entries()].sort((a, b) => b[1].amount - a[1].amount).map(([key, v]) => (
                  <div key={key}>
                    <button type="button" className="flex w-full items-center gap-2 px-4 py-3 text-left hover:bg-muted/40" onClick={() => toggle(`m-${key}`)}>
                      {expanded.has(`m-${key}`) ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      <span className="flex-1 truncate font-medium">{personName(key)}</span>
                      <span className="num w-28 text-right font-medium">{money(v.amount)}</span>
                    </button>
                    {expanded.has(`m-${key}`) && v.rows.map((r, idx) => (
                      <div key={idx} className="flex items-center gap-2 py-2 pr-4 pl-10 text-sm">
                        <span className="flex-1 truncate">{r.item.name} <span className="text-muted-foreground">· {projectName(r.projectId)}</span></span>
                        <StatusBadge tone="neutral">{r.method === "hours" ? "By hours" : "Fixed share"}</StatusBadge>
                        <span className="num w-28 text-right">{money(r.amount)}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </Panel>
        ) : (
          <Panel bodyClassName="p-0">
            {filtered.length === 0 ? (
              <EmptyState icon={<TrendingUp className="h-5 w-5" />} title="No revenue in this period" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b border-border">
                      <th className="px-4 py-2">Date</th><th className="px-4 py-2">Name</th><th className="px-4 py-2">Source</th>
                      <th className="px-4 py-2">Client</th><th className="px-4 py-2">Projects</th><th className="px-4 py-2 text-right">Amount</th><th />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((i) => (
                      <tr key={i.id} className="border-b border-border last:border-0">
                        <td className="px-4 py-2 whitespace-nowrap">{i.date}</td>
                        <td className="px-4 py-2">{i.name}</td>
                        <td className="px-4 py-2">{sourceLabel(i.source)}</td>
                        <td className="px-4 py-2">{clientName(i.clientId)}</td>
                        <td className="px-4 py-2 text-muted-foreground">{i.projects.map((p) => projectName(p.projectId)).join(", ")}</td>
                        <td className="num px-4 py-2 text-right">{money(i.amount)}</td>
                        <td className="px-2 py-2 whitespace-nowrap text-right">
                          {i.kind === "manual" && (
                            <>
                              <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => { setEditing(i); setFormOpen(true); }}><Pencil className="h-4 w-4" /></Button>
                              <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => setConfirm(i)}><Trash2 className="h-4 w-4" /></Button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        )}
      </div>

      {formOpen && orgId && workspaceId && (
        <RevenueDialog
          key={editing?.id ?? "new"}
          open={formOpen}
          onOpenChange={setFormOpen}
          editing={editing}
          orgId={orgId}
          workspaceId={workspaceId}
          currency={currency}
          projects={projects.map((p) => ({ id: p.id, name: p.name }))}
          clients={clients.map((c) => ({ id: c.id, name: c.name }))}
          people={members.map((m) => ({ id: m.id, name: m.fullName || m.email || "Teammate" }))}
          onSaved={() => { void queryClient.invalidateQueries({ queryKey: ["revenue", orgId] }); setFormOpen(false); }}
        />
      )}
      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Delete this revenue?"
        description={confirm ? `${confirm.name} — ${money(confirm.amount)}` : ""}
        confirmLabel="Delete"
        onConfirm={() => confirm && remove.mutate(confirm)}
      />
    </div>
  );
}

interface Opt { id: string; name: string }

function RevenueDialog(props: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  editing: RevenueItem | null;
  orgId: string;
  workspaceId: string;
  currency: string;
  projects: Opt[];
  clients: Opt[];
  people: Opt[];
  onSaved: () => void;
}) {
  const e = props.editing;
  const first = e?.projects[0];
  const [name, setName] = useState(e?.name ?? "");
  const [description, setDescription] = useState(e?.description ?? "");
  const [amount, setAmount] = useState(e ? String(e.amount) : "");
  const [date, setDate] = useState(e?.date ?? isoDate(new Date()));
  const [clientId, setClientId] = useState(e?.clientId ?? "none");
  const [source, setSource] = useState(e?.source ?? "one_off");
  const [selected, setSelected] = useState<string[]>(e?.projects.map((p) => p.projectId!).filter(Boolean) ?? []);
  const [mode, setMode] = useState<SplitMode>(
    !e || e.projects.length <= 1 ? "single" : e.projects.every((p) => Math.abs(p.percent - 100 / e.projects.length) < 0.01) ? "equal" : "percent",
  );
  const [percents, setPercents] = useState<Record<string, string>>(
    Object.fromEntries((e?.projects ?? []).map((p) => [p.projectId!, String(p.percent)])),
  );
  const [method, setMethod] = useState<PeopleMethod>(first?.peopleMethod ?? "none");
  const [periodStart, setPeriodStart] = useState(first?.periodStart ?? isoDate(startOfMonth(new Date())));
  const [periodEnd, setPeriodEnd] = useState(first?.periodEnd ?? isoDate(endOfMonth(new Date())));
  const [peopleSel, setPeopleSel] = useState<Record<string, string>>(
    Object.fromEntries((first?.peopleMethod === "fixed" ? first.people : []).map((p) => [p.membershipId, String(p.percent)])),
  );

  const amt = Number(amount) || 0;
  const projectIds = mode === "single" ? selected.slice(0, 1) : selected;
  const projPercents =
    projectIds.length <= 1 ? (projectIds.length ? [100] : [])
    : mode === "equal" ? equalPercents(projectIds.length)
    : projectIds.map((id) => Number(percents[id]) || 0);
  const projTotal = percentTotal(projPercents);
  const preview = allocateByPercent(amt, projPercents);
  const peopleIds = Object.keys(peopleSel);
  const peopleTotal = percentTotal(peopleIds.map((id) => Number(peopleSel[id]) || 0));

  const valid =
    name.trim() && amt > 0 && projectIds.length > 0 && Math.abs(projTotal - 100) < 0.01 &&
    (method !== "fixed" || (peopleIds.length > 0 && Math.abs(peopleTotal - 100) < 0.01)) &&
    (method !== "hours" || (periodStart && periodEnd && periodStart <= periodEnd));

  const save = useMutation({
    mutationFn: () =>
      saveRevenue({
        id: e?.id ?? null,
        organizationId: props.orgId,
        workspaceId: props.workspaceId,
        name,
        description,
        amount: amt,
        currency: props.currency,
        date,
        clientId: clientId === "none" ? null : clientId,
        source,
        projects: projectIds.map((pid, i) => ({
          projectId: pid,
          percent: projPercents[i] ?? 0,
          peopleMethod: method,
          periodStart: method === "hours" ? periodStart : null,
          periodEnd: method === "hours" ? periodEnd : null,
          people: method === "fixed" ? peopleIds.map((id) => ({ membershipId: id, percent: Number(peopleSel[id]) || 0 })) : [],
        })),
      }),
    onSuccess: () => { toast.success(e ? "Revenue updated" : "Revenue added"); props.onSaved(); },
    onError: (err: Error) => toast.error(err.message),
  });

  const toggleProject = (id: string, on: boolean) => {
    if (mode === "single") setSelected(on ? [id] : []);
    else setSelected((s) => (on ? [...s, id] : s.filter((x) => x !== id)));
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader><DialogTitle>{e ? "Edit revenue" : "Add revenue"}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5"><Label>Name</Label><Input value={name} onChange={(x) => setName(x.target.value)} placeholder="e.g. March retainer" /></div>
          <div className="space-y-1.5"><Label>Description</Label><Textarea rows={2} value={description} onChange={(x) => setDescription(x.target.value)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label>Amount ({props.currency})</Label><Input type="number" min="0" step="0.01" value={amount} onChange={(x) => setAmount(x.target.value)} /></div>
            <div className="space-y-1.5"><Label>Date</Label><Input type="date" value={date} onChange={(x) => setDate(x.target.value)} /></div>
            <div className="space-y-1.5">
              <Label>Client</Label>
              <Select value={clientId} onValueChange={setClientId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No client</SelectItem>
                  {props.clients.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Source</Label>
              <Select value={source} onValueChange={setSource}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{SOURCES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Projects</Label>
            <Tabs value={mode} onValueChange={(v) => { setMode(v as SplitMode); if (v === "single") setSelected((s) => s.slice(0, 1)); }}>
              <TabsList>
                <TabsTrigger value="single">Single project</TabsTrigger>
                <TabsTrigger value="equal">Split equally</TabsTrigger>
                <TabsTrigger value="percent">By percentage</TabsTrigger>
              </TabsList>
            </Tabs>
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-border p-2">
              {props.projects.length === 0 && <div className="text-sm text-muted-foreground">No projects in this workspace.</div>}
              {props.projects.map((p) => {
                const on = selected.includes(p.id);
                const idx = projectIds.indexOf(p.id);
                return (
                  <div key={p.id} className="flex items-center gap-2 text-sm">
                    <Checkbox checked={on} onCheckedChange={(c) => toggleProject(p.id, Boolean(c))} />
                    <span className="flex-1 truncate">{p.name}</span>
                    {on && mode === "percent" && (
                      <Input className="h-7 w-20" type="number" value={percents[p.id] ?? ""} onChange={(x) => setPercents({ ...percents, [p.id]: x.target.value })} placeholder="%" />
                    )}
                    {on && idx >= 0 && <span className="num w-24 text-right text-muted-foreground">{formatMoney(preview[idx] ?? 0, props.currency)}</span>}
                  </div>
                );
              })}
            </div>
            {mode === "percent" && projectIds.length > 0 && (
              <div className={`text-xs ${Math.abs(projTotal - 100) < 0.01 ? "text-muted-foreground" : "text-destructive"}`}>Total {projTotal}% of 100%</div>
            )}
          </div>

          <div className="space-y-2">
            <Label>Share with people</Label>
            <Select value={method} onValueChange={(v) => setMethod(v as PeopleMethod)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Don't share with people</SelectItem>
                <SelectItem value="fixed">Fixed shares</SelectItem>
                <SelectItem value="hours">By hours worked</SelectItem>
              </SelectContent>
            </Select>
            {method === "hours" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5"><Label className="text-xs">Hours from</Label><Input type="date" value={periodStart} onChange={(x) => setPeriodStart(x.target.value)} /></div>
                <div className="space-y-1.5"><Label className="text-xs">Hours to</Label><Input type="date" value={periodEnd} onChange={(x) => setPeriodEnd(x.target.value)} /></div>
              </div>
            )}
            {method === "fixed" && (
              <>
                <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-border p-2">
                  {props.people.map((p) => {
                    const on = p.id in peopleSel;
                    return (
                      <div key={p.id} className="flex items-center gap-2 text-sm">
                        <Checkbox checked={on} onCheckedChange={(c) => setPeopleSel((s) => { const n = { ...s }; if (c) n[p.id] = ""; else delete n[p.id]; return n; })} />
                        <span className="flex-1 truncate">{p.name}</span>
                        {on && <Input className="h-7 w-20" type="number" value={peopleSel[p.id]} onChange={(x) => setPeopleSel({ ...peopleSel, [p.id]: x.target.value })} placeholder="%" />}
                        {on && <span className="num w-24 text-right text-muted-foreground">{formatMoney((amt * (Number(peopleSel[p.id]) || 0)) / 100, props.currency)}</span>}
                      </div>
                    );
                  })}
                </div>
                <div className={`text-xs ${Math.abs(peopleTotal - 100) < 0.01 ? "text-muted-foreground" : "text-destructive"}`}>Total {peopleTotal}% of 100%</div>
              </>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => props.onOpenChange(false)}>Cancel</Button>
          <Button disabled={!valid || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function GuardedRevenuePage() {
  return (
    <RequirePermission capability="revenue.view">
      <RevenuePage />
    </RequirePermission>
  );
}
