import { useMemo, useState } from "react";
import { FiltersMenu } from "@/components/app/filters-menu";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Sparkles, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/app/common";
import { useOrganization } from "@/lib/auth/organization-context";
import { usePermissions } from "@/lib/permissions";
import { fetchExpenseCategories } from "@/lib/expenses/api";
import {
  guessMapping, mapRows, parseCsv, validateAllocations,
  type Allocation, type ColumnMapping, type DateFormat, type SignMode,
} from "@/lib/card-statements/csv";
import {
  assignTransaction, deleteRule, fetchRules, fetchSuggestions, fetchTargets, fetchTransactions,
  importStatement, saveRule, setTransactionStatus,
  type CardRule, type CardTransaction, type Suggestion, type Target, type TxnStatus,
} from "@/lib/card-statements/api";

export const Route = createFileRoute("/finance/statements")({
  head: () => ({ meta: [{ title: "Card statements · Flowtracker" }, { name: "description", content: "Assign credit-card statement charges to clients and projects." }] }),
  component: StatementsRoute,
});

function StatementsRoute() {
  const perms = usePermissions();
  if (perms.role !== "owner") {
    return (
      <div className="p-6">
        <Panel>
          <EmptyState title="Only owners can manage card statements" description="Card statements and their assignments are visible to the organization owner only." />
        </Panel>
      </div>
    );
  }
  return <StatementsPage />;
}

type Tab = "review" | "import" | "rules";
const money = (n: number) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const STATUS_LABEL: Record<TxnStatus, string> = { pending: "To assign", assigned: "Assigned", non_project: "Non-project", ignored: "Ignored" };
const STATUS_TONE: Record<TxnStatus, "warning" | "success" | "neutral"> = { pending: "warning", assigned: "success", non_project: "neutral", ignored: "neutral" };

function useStatementData(workspaceId: string | null, organizationId: string | null) {
  const enabled = Boolean(workspaceId && organizationId);
  const txns = useQuery({ queryKey: ["card-txns", workspaceId], queryFn: () => fetchTransactions(workspaceId!), enabled });
  const suggestions = useQuery({ queryKey: ["card-suggestions", workspaceId], queryFn: () => fetchSuggestions(workspaceId!), enabled });
  const rules = useQuery({ queryKey: ["card-rules", workspaceId], queryFn: () => fetchRules(workspaceId!), enabled });
  const targets = useQuery({ queryKey: ["card-targets", workspaceId], queryFn: () => fetchTargets(workspaceId!), enabled });
  const categories = useQuery({
    queryKey: ["expense-categories", organizationId, workspaceId],
    queryFn: () => fetchExpenseCategories({ organizationId: organizationId!, workspaceId: workspaceId! }),
    enabled,
  });
  return { txns, suggestions, rules, targets, categories };
}

function StatementsPage() {
  const { activeWorkspace, activeOrganization } = useOrganization();
  const workspaceId = activeWorkspace?.id ?? null;
  const organizationId = activeOrganization?.id ?? null;
  const [tab, setTab] = useState<Tab>("review");
  const data = useStatementData(workspaceId, organizationId);
  const qc = useQueryClient();
  const refresh = () => {
    for (const k of ["card-txns", "card-suggestions", "card-rules", "project-costs", "expenses", "tech-costs"]) qc.invalidateQueries({ queryKey: [k] });
  };

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Card statements"
        subtitle="Import credit-card statements and assign each charge to clients and projects. Assigned charges become project tech costs."
        tabs={
          <div className="flex gap-1">
            {(["review", "import", "rules"] as Tab[]).map((t) => (
              <Button key={t} size="sm" variant={tab === t ? "secondary" : "ghost"} onClick={() => setTab(t)}>
                {t === "review" ? "Review" : t === "import" ? "Import CSV" : "Rules"}
              </Button>
            ))}
          </div>
        }
      />
      {workspaceId && tab === "import" && <ImportPanel workspaceId={workspaceId} onDone={() => { refresh(); setTab("review"); }} />}
      {workspaceId && tab === "review" && <ReviewPanel data={data} onChange={refresh} />}
      {workspaceId && tab === "rules" && <RulesPanel workspaceId={workspaceId} data={data} onChange={refresh} />}
    </div>
  );
}

/* ---------------- Import ---------------- */

function ImportPanel({ workspaceId, onDone }: { workspaceId: string; onDone: () => void }) {
  const [fileName, setFileName] = useState("");
  const [table, setTable] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({ date: 0, description: 1, amount: 2, vendor: null, currency: null, dateFormat: "YMD", sign: "positive_is_charge", hasHeader: true });
  const header = table[0] ?? [];
  const columns = header.map((h, i) => ({ value: String(i), label: mapping.hasHeader ? h || `Column ${i + 1}` : `Column ${i + 1}` }));
  const mapped = useMemo(() => (table.length ? mapRows(table, mapping) : null), [table, mapping]);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { toast.error("File is larger than 5 MB"); return; }
    const parsed = parseCsv(await f.text());
    if (parsed.length < 2) { toast.error("The file has no rows"); return; }
    setFileName(f.name);
    setTable(parsed);
    setMapping((m) => ({ ...m, ...guessMapping(parsed[0] ?? []) }));
  };

  const run = useMutation({
    mutationFn: () => importStatement(workspaceId, fileName, mapping, mapped?.rows ?? []),
    onSuccess: (r) => { toast.success(`Imported ${r.inserted} transactions${r.duplicates ? `, skipped ${r.duplicates} duplicates` : ""}`); onDone(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const colSelect = (label: string, value: number | null, set: (v: number | null) => void, optional = false) => (
    <div className="space-y-1">
      <Label className="text-[11px] text-muted-foreground">{label}</Label>
      <Select value={value === null ? "none" : String(value)} onValueChange={(v) => set(v === "none" ? null : Number(v))}>
        <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
        <SelectContent>
          {optional && <SelectItem value="none">Not in file</SelectItem>}
          {columns.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <Panel title="Import a statement (CSV)">
      <div className="space-y-4">
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <Upload className="h-4 w-4" />
          <span>{fileName || "Choose a CSV file"}</span>
          <input type="file" accept=".csv,text/csv" className="sr-only" aria-label="Statement CSV file" onChange={(e) => void onFile(e.target.files?.[0])} />
        </label>
        {table.length > 0 && (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {colSelect("Date", mapping.date, (v) => setMapping({ ...mapping, date: v ?? 0 }))}
              {colSelect("Description", mapping.description, (v) => setMapping({ ...mapping, description: v ?? 0 }))}
              {colSelect("Amount", mapping.amount, (v) => setMapping({ ...mapping, amount: v ?? 0 }))}
              {colSelect("Vendor / merchant", mapping.vendor, (v) => setMapping({ ...mapping, vendor: v }), true)}
              {colSelect("Currency", mapping.currency, (v) => setMapping({ ...mapping, currency: v }), true)}
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">Date format</Label>
                <Select value={mapping.dateFormat} onValueChange={(v) => setMapping({ ...mapping, dateFormat: v as DateFormat })}>
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="YMD">2026-03-31</SelectItem>
                    <SelectItem value="MDY">03/31/2026</SelectItem>
                    <SelectItem value="DMY">31/03/2026</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">Charges appear as</Label>
                <Select value={mapping.sign} onValueChange={(v) => setMapping({ ...mapping, sign: v as SignMode })}>
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="positive_is_charge">Positive amounts</SelectItem>
                    <SelectItem value="negative_is_charge">Negative amounts</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <label className="flex items-end gap-2 pb-1 text-sm">
                <Checkbox checked={mapping.hasHeader} onCheckedChange={(v) => setMapping({ ...mapping, hasHeader: v === true })} />
                First row is a header
              </label>
            </div>
            {mapped && (
              <>
                <p className="text-xs text-muted-foreground">
                  {mapped.rows.length} rows ready · {mapped.errors.length} unreadable
                  {mapped.inFileDuplicates ? ` · ${mapped.inFileDuplicates} repeated in this file (imported once)` : ""}. Rows already imported earlier are skipped automatically.
                </p>
                {mapped.errors.length > 0 && (
                  <p className="text-xs text-destructive">
                    {mapped.errors.slice(0, 5).map((e) => `Line ${e.line}: ${e.message}`).join(" · ")}
                  </p>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1">Date</th><th>Description</th><th>Vendor</th><th className="text-right">Amount</th></tr></thead>
                    <tbody>
                      {mapped.rows.slice(0, 10).map((r, i) => (
                        <tr key={i} className="border-t border-border/50">
                          <td className="py-1">{r.date}</td><td>{r.description}</td><td>{r.vendor ?? "—"}</td>
                          <td className="text-right tabular-nums">{money(r.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Button size="sm" disabled={!mapped.rows.length || run.isPending} onClick={() => run.mutate()}>
                  Import {mapped.rows.length} rows
                </Button>
              </>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}

/* ---------------- Review ---------------- */

type Data = ReturnType<typeof useStatementData>;

function targetLabel(a: Allocation, t: { clients: Target[]; projects: Target[] } | undefined) {
  if (a.projectId) return t?.projects.find((p) => p.id === a.projectId)?.name ?? "Project";
  return t?.clients.find((c) => c.id === a.clientId)?.name ?? "Client";
}

function ReviewPanel({ data, onChange }: { data: Data; onChange: () => void }) {
  const [filter, setFilter] = useState<TxnStatus | "all">("pending");
  const [assigning, setAssigning] = useState<{ txn: CardTransaction; suggestion: Suggestion | null } | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [unassign, setUnassign] = useState<CardTransaction | null>(null);
  const txns = data.txns.data ?? [];
  const sugg = new Map((data.suggestions.data ?? []).map((s) => [s.transactionId, s]));
  const shown = filter === "all" ? txns : txns.filter((t) => t.status === filter);
  const pendingSugg = txns.filter((t) => t.status === "pending" && sugg.has(t.id));

  const status = useMutation({
    mutationFn: ({ id, s }: { id: string; s: "pending" | "non_project" | "ignored" }) => setTransactionStatus(id, s),
    onSuccess: () => { onChange(); setUnassign(null); },
    onError: (e: Error) => toast.error(e.message),
  });
  const bulk = useMutation({
    mutationFn: async () => {
      let ok = 0;
      for (const t of pendingSugg) {
        const s = sugg.get(t.id)!;
        try {
          await assignTransaction({ transactionId: t.id, allocations: s.allocations, categoryId: s.categoryId, countAsCost: s.countAsCost, remember: false, ruleId: s.ruleId });
          ok++;
        } catch { /* counted below */ }
      }
      return ok;
    },
    onSuccess: (ok) => { toast.success(`Accepted ${ok} of ${pendingSugg.length} suggestions`); setBulkOpen(false); onChange(); },
  });

  if (data.txns.isLoading) return <Panel><Skeleton className="h-40 w-full" /></Panel>;
  if (data.txns.error) return <Panel><EmptyState title="Could not load transactions" description={(data.txns.error as Error).message} /></Panel>;

  return (
    <Panel
      title="Transactions"
      actions={
        <div className="flex items-center gap-2">
          {pendingSugg.length > 0 && (
            <Button size="sm" variant="secondary" onClick={() => setBulkOpen(true)}>
              <Sparkles className="mr-1 h-3.5 w-3.5" /> Accept {pendingSugg.length} suggestions
            </Button>
          )}
          <FiltersMenu activeCount={Number(filter !== "pending")} onReset={() => setFilter("pending")}>
          <Select value={filter} onValueChange={(v) => setFilter(v as TxnStatus | "all")}>
            <SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="pending">To assign</SelectItem>
              <SelectItem value="assigned">Assigned</SelectItem>
              <SelectItem value="non_project">Non-project</SelectItem>
              <SelectItem value="ignored">Ignored</SelectItem>
              <SelectItem value="all">All</SelectItem>
            </SelectContent>
          </Select>
          </FiltersMenu>
        </div>
      }
    >
      {shown.length === 0 ? (
        <EmptyState
          title={txns.length ? "Nothing in this view" : "No statements imported yet"}
          description={txns.length ? "Choose another filter to see other transactions." : "Use Import CSV to upload a credit-card statement."}
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1">Date</th><th>Description</th><th className="text-right">Amount</th><th>Status</th><th>Suggestion</th><th /></tr></thead>
            <tbody>
              {shown.map((t) => {
                const s = t.status === "pending" ? sugg.get(t.id) ?? null : null;
                return (
                  <tr key={t.id} className="border-t border-border/50 align-top">
                    <td className="whitespace-nowrap py-2">{t.date}</td>
                    <td className="min-w-0 py-2"><div>{t.description}</div>{t.vendor && <div className="text-xs text-muted-foreground">{t.vendor}</div>}</td>
                    <td className="whitespace-nowrap py-2 text-right tabular-nums">{money(t.amount)} {t.currency ?? ""}</td>
                    <td className="py-2"><StatusBadge tone={STATUS_TONE[t.status]}>{STATUS_LABEL[t.status]}</StatusBadge></td>
                    <td className="py-2 text-xs">
                      {s ? (
                        <button type="button" className="rounded border border-primary/40 px-1.5 py-0.5 text-primary" onClick={() => setAssigning({ txn: t, suggestion: s })}>
                          {s.allocations.map((a) => `${targetLabel(a, data.targets.data)} ${a.percent}%`).join(" · ")}
                        </button>
                      ) : "—"}
                    </td>
                    <td className="whitespace-nowrap py-2 text-right">
                      {t.status === "pending" && t.amount > 0 && <Button size="sm" variant="ghost" onClick={() => setAssigning({ txn: t, suggestion: null })}>Assign</Button>}
                      {t.status === "pending" && <Button size="sm" variant="ghost" onClick={() => status.mutate({ id: t.id, s: "non_project" })}>Non-project</Button>}
                      {t.status === "pending" && <Button size="sm" variant="ghost" onClick={() => status.mutate({ id: t.id, s: "ignored" })}>Ignore</Button>}
                      {t.status === "assigned" && <Button size="sm" variant="ghost" onClick={() => setUnassign(t)}>Unassign</Button>}
                      {(t.status === "non_project" || t.status === "ignored") && <Button size="sm" variant="ghost" onClick={() => status.mutate({ id: t.id, s: "pending" })}>Back to review</Button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {assigning && (
        <AssignDialog
          txn={assigning.txn}
          suggestion={assigning.suggestion}
          data={data}
          onClose={() => setAssigning(null)}
          onDone={() => { setAssigning(null); onChange(); }}
        />
      )}
      <ConfirmDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        title={`Accept ${pendingSugg.length} suggestions?`}
        description="Each charge will be assigned exactly as its rule suggests and become project tech costs."
        confirmLabel="Accept all"
        pending={bulk.isPending}
        onConfirm={() => bulk.mutate()}
      />
      <ConfirmDialog
        open={unassign !== null}
        onOpenChange={(o) => { if (!o) setUnassign(null); }}
        title="Unassign this charge?"
        description="The expenses created from it will be deleted and it returns to review."
        confirmLabel="Unassign"
        destructive
        pending={status.isPending}
        onConfirm={() => { if (unassign) status.mutate({ id: unassign.id, s: "pending" }); }}
      />
    </Panel>
  );
}

function encodeTarget(a: Allocation) { return a.projectId ? `p:${a.projectId}` : a.clientId ? `c:${a.clientId}` : ""; }
function decodeTarget(v: string): Pick<Allocation, "clientId" | "projectId"> {
  return v.startsWith("p:") ? { projectId: v.slice(2), clientId: null } : v.startsWith("c:") ? { clientId: v.slice(2), projectId: null } : { clientId: null, projectId: null };
}

function AllocationEditor({ allocs, setAllocs, targets }: { allocs: Allocation[]; setAllocs: (a: Allocation[]) => void; targets: { clients: Target[]; projects: Target[] } | undefined }) {
  return (
    <div className="space-y-2">
      {allocs.map((a, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_5rem_auto] items-center gap-2">
          <Select value={encodeTarget(a)} onValueChange={(v) => setAllocs(allocs.map((x, j) => (j === i ? { ...x, ...decodeTarget(v) } : x)))}>
            <SelectTrigger className="h-8" aria-label={`Split ${i + 1} target`}><SelectValue placeholder="Client or project" /></SelectTrigger>
            <SelectContent>
              {(targets?.clients ?? []).map((c) => <SelectItem key={c.id} value={`c:${c.id}`}>Client · {c.name}</SelectItem>)}
              {(targets?.projects ?? []).map((p) => <SelectItem key={p.id} value={`p:${p.id}`}>Project · {p.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Input aria-label={`Split ${i + 1} percent`} type="number" className="h-8" value={a.percent} onChange={(e) => setAllocs(allocs.map((x, j) => (j === i ? { ...x, percent: Number(e.target.value) } : x)))} />
          <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Remove split" disabled={allocs.length === 1} onClick={() => setAllocs(allocs.filter((_, j) => j !== i))}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ))}
      <Button size="sm" variant="ghost" onClick={() => setAllocs([...allocs, { clientId: null, projectId: null, percent: 0 }])}>
        <Plus className="mr-1 h-3.5 w-3.5" /> Add split
      </Button>
    </div>
  );
}

function AssignDialog({ txn, suggestion, data, onClose, onDone }: { txn: CardTransaction; suggestion: Suggestion | null; data: Data; onClose: () => void; onDone: () => void }) {
  const [allocs, setAllocs] = useState<Allocation[]>(suggestion?.allocations ?? [{ clientId: null, projectId: null, percent: 100 }]);
  const [categoryId, setCategoryId] = useState(suggestion?.categoryId ?? "");
  const [countAsCost, setCountAsCost] = useState(suggestion?.countAsCost ?? true);
  const [remember, setRemember] = useState(!suggestion);
  const error = validateAllocations(allocs) ?? (categoryId ? null : "Choose a category");
  const save = useMutation({
    mutationFn: () => assignTransaction({ transactionId: txn.id, allocations: allocs, categoryId, countAsCost, remember, ...(suggestion ? { ruleId: suggestion.ruleId } : {}) }),
    onSuccess: () => { toast.success("Charge assigned"); onDone(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Assign charge</DialogTitle>
          <DialogDescription>{txn.date} · {txn.description} · {money(txn.amount)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <AllocationEditor allocs={allocs} setAllocs={setAllocs} targets={data.targets.data} />
          <div className="space-y-1">
            <Label className="text-[11px] text-muted-foreground">Category</Label>
            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger className="h-8" aria-label="Category"><SelectValue placeholder="Choose a category" /></SelectTrigger>
              <SelectContent>{(data.categories.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
            {data.categories.data && data.categories.data.length === 0 && <p className="text-xs text-muted-foreground">Create an expense category in Expenses first.</p>}
          </div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={countAsCost} onCheckedChange={setCountAsCost} /> Count as project tech cost</label>
          {!suggestion && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={remember} onCheckedChange={(v) => setRemember(v === true)} />
              Remember for “{txn.vendor ?? txn.description}” (suggest next time)
            </label>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={Boolean(error) || save.isPending} onClick={() => save.mutate()}>{suggestion ? "Accept suggestion" : "Assign"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Rules ---------------- */

function RulesPanel({ workspaceId, data, onChange }: { workspaceId: string; data: Data; onChange: () => void }) {
  const empty = { id: null as string | null, matchType: "vendor_equals" as CardRule["matchType"], pattern: "", allocations: [{ clientId: null, projectId: null, percent: 100 }] as Allocation[], categoryId: "", countAsCost: true, priority: 0 };
  const [form, setForm] = useState(empty);
  const [toDelete, setToDelete] = useState<CardRule | null>(null);
  const error = form.pattern.trim().length < 2 ? "Enter at least 2 characters to match" : validateAllocations(form.allocations) ?? (form.categoryId ? null : "Choose a category");
  const save = useMutation({
    mutationFn: () => saveRule(workspaceId, form),
    onSuccess: () => { toast.success("Rule saved"); setForm(empty); onChange(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: (id: string) => deleteRule(id),
    onSuccess: () => { setToDelete(null); onChange(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const rules = data.rules.data ?? [];
  const catName = (id: string) => data.categories.data?.find((c) => c.id === id)?.name ?? "—";
  return (
    <div className="space-y-4">
      <Panel title="Rules">
        {data.rules.isLoading ? <Skeleton className="h-24 w-full" /> : rules.length === 0 ? (
          <EmptyState title="No rules yet" description="Assign a charge with “Remember” ticked, or add a rule below. Rules only suggest — you confirm every assignment." />
        ) : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1">Match</th><th>Assign to</th><th>Category</th><th>Used</th><th /></tr></thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.id} className="border-t border-border/50">
                  <td className="py-2">{r.matchType === "vendor_equals" ? "Vendor is" : "Description contains"} “{r.pattern}”</td>
                  <td>{r.allocations.map((a) => `${targetLabel(a, data.targets.data)} ${a.percent}%`).join(" · ")}</td>
                  <td>{catName(r.categoryId)}</td>
                  <td className="tabular-nums">{r.timesUsed}</td>
                  <td className="whitespace-nowrap text-right">
                    <Button size="sm" variant="ghost" onClick={() => setForm({ id: r.id, matchType: r.matchType, pattern: r.pattern, allocations: r.allocations, categoryId: r.categoryId, countAsCost: r.countAsCost, priority: r.priority })}>Edit</Button>
                    <Button size="sm" variant="ghost" onClick={() => setToDelete(r)}>Delete</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      <Panel title={form.id ? "Edit rule" : "Add rule"}>
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-[12rem_minmax(0,1fr)_6rem]">
            <Select value={form.matchType} onValueChange={(v) => setForm({ ...form, matchType: v as CardRule["matchType"] })}>
              <SelectTrigger className="h-8" aria-label="Match type"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="vendor_equals">Vendor is</SelectItem>
                <SelectItem value="description_contains">Description contains</SelectItem>
              </SelectContent>
            </Select>
            <Input aria-label="Text to match" className="h-8" placeholder="e.g. figma" value={form.pattern} onChange={(e) => setForm({ ...form, pattern: e.target.value })} />
            <Input aria-label="Priority" type="number" className="h-8" value={form.priority} onChange={(e) => setForm({ ...form, priority: Number(e.target.value) || 0 })} />
          </div>
          <AllocationEditor allocs={form.allocations} setAllocs={(a) => setForm({ ...form, allocations: a })} targets={data.targets.data} />
          <Select value={form.categoryId} onValueChange={(v) => setForm({ ...form, categoryId: v })}>
            <SelectTrigger className="h-8" aria-label="Rule category"><SelectValue placeholder="Choose a category" /></SelectTrigger>
            <SelectContent>{(data.categories.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
          <label className="flex items-center gap-2 text-sm"><Switch checked={form.countAsCost} onCheckedChange={(v) => setForm({ ...form, countAsCost: v })} /> Count as project tech cost</label>
          {error && form.pattern && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button size="sm" disabled={Boolean(error) || save.isPending} onClick={() => save.mutate()}>Save rule</Button>
            {form.id && <Button size="sm" variant="ghost" onClick={() => setForm(empty)}>Cancel</Button>}
          </div>
        </div>
      </Panel>
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => { if (!o) setToDelete(null); }}
        title="Delete this rule?"
        description="Past assignments stay; future charges just won't get this suggestion."
        confirmLabel="Delete"
        destructive
        pending={del.isPending}
        onConfirm={() => { if (toDelete) del.mutate(toDelete.id); }}
      />
    </div>
  );
}
