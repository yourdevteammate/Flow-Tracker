import { validateExpenseForm } from "@/lib/expenses/validation";
import { useEffect, useMemo, useState } from "react";
import { RequirePermission } from "@/components/app/permission";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ChevronDown, ChevronRight, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ConfirmDialog,
  EmptyState,
  KeyValue,
  LockBadge,
  PageHeader,
  Panel,
  StatusBadge,
} from "@/components/app/common";
import { useOrganization } from "@/lib/auth/organization-context";
import { usePermissions } from "@/lib/permissions";
import { fetchProjects, type ProjectRow } from "@/lib/projects/api";
import { fetchWorkspaceMembers, type TeamMemberInfo } from "@/lib/team-time/api";
import {
  createExpenseSplit,
  deleteExpenseSplit,
  fetchExpenseCategories,
  fetchExpenses,
  shareAmounts,
  updateExpenseSplit,
  type ExpenseCategoryRow,
  type ExpenseRow,
} from "@/lib/expenses/api";
import { formatMoney, isoDate } from "@/lib/format";

export const Route = createFileRoute("/expenses")({
  head: () => ({
    meta: [
      { title: "Expenses — costs split across projects | Flowtracker" },
      {
        name: "description",
        content:
          "Log expenses, split a single cost across several projects by percentage, and see spend per project.",
      },
      { property: "og:title", content: "Expenses — costs split across projects | Flowtracker" },
      {
        property: "og:description",
        content: "Split one cost across projects and see spend per project.",
      },
    ],
  }),
  component: GuardedExpensesPage,
});

/** All rows that make up one logical expense (a split has several). */
interface ExpenseGroup {
  key: string;
  rows: ExpenseRow[];
  title: string;
  date: string;
  total: number;
  categoryId: string;
  billable: boolean;
  invoiced: boolean;
}

function groupExpenses(rows: ExpenseRow[]): ExpenseGroup[] {
  const map = new Map<string, ExpenseRow[]>();
  for (const row of rows) {
    const key = row.splitGroupId ?? row.id;
    const list = map.get(key);
    if (list) list.push(row);
    else map.set(key, [row]);
  }
  return [...map.entries()]
    .map(([key, list]) => {
      const first = list[0]!;
      return {
        key,
        rows: list,
        title: first.name || first.description || "Expense",
        date: first.date,
        total: list.reduce((a, r) => a + r.amount, 0),
        categoryId: first.categoryId,
        billable: list.some((r) => r.billable),
        invoiced: list.some((r) => r.invoiced),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

function ExpensesPage() {
  const { activeOrganization, activeWorkspace, activeOrganizationMembership } = useOrganization();
  const perms = usePermissions();
  const queryClient = useQueryClient();

  const orgId = activeOrganization?.id ?? null;
  const workspaceId = activeWorkspace?.id ?? null;
  const currency = activeWorkspace?.currency ?? "USD";

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseRow[] | null>(null);
  const [confirm, setConfirm] = useState<ExpenseGroup | null>(null);
  const [projectFilter, setProjectFilter] = useState("all");
  const [view, setView] = useState<"projects" | "all">("projects");

  const expensesQuery = useQuery({
    queryKey: ["expenses", orgId, workspaceId],
    queryFn: () => fetchExpenses({ organizationId: orgId!, workspaceId: workspaceId ?? "all" }),
    enabled: Boolean(orgId),
  });

  const categoriesQuery = useQuery({
    queryKey: ["expense-categories", orgId, workspaceId],
    queryFn: () =>
      fetchExpenseCategories({ organizationId: orgId!, workspaceId: workspaceId! }),
    enabled: Boolean(orgId && workspaceId),
  });

  const projectsQuery = useQuery({
    queryKey: ["projects", orgId, workspaceId, "expenses"],
    queryFn: () =>
      fetchProjects({
        organizationId: orgId!,
        membershipId: activeOrganizationMembership?.id ?? null,
        workspaceId: workspaceId!,
        status: "all",
      }),
    enabled: Boolean(orgId && workspaceId),
  });

  const membersQuery = useQuery({
    queryKey: ["workspace-members", workspaceId, orgId],
    queryFn: () => fetchWorkspaceMembers(workspaceId!, orgId!),
    enabled: Boolean(workspaceId && orgId),
  });

  const isLoading =
    expensesQuery.isLoading ||
    categoriesQuery.isLoading ||
    projectsQuery.isLoading ||
    membersQuery.isLoading;
  const error = expensesQuery.error || categoriesQuery.error || projectsQuery.error;

  const expenses = expensesQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const projects = projectsQuery.data ?? [];
  const members = membersQuery.data ?? [];

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["expenses", orgId] });
  };

  const remove = useMutation({
    mutationFn: (group: ExpenseGroup) => deleteExpenseSplit(group.rows),
    onSuccess: () => {
      toast.success("Expense deleted");
      invalidate();
      setConfirm(null);
    },
    onError: (e: Error) => {
      toast.error(e.message);
      setConfirm(null);
    },
  });

  const rows = useMemo(
    () =>
      expenses.filter((e) =>
        projectFilter === "all" ? true : (e.projectId ?? "none") === projectFilter,
      ),
    [expenses, projectFilter],
  );

  const groups = useMemo(() => groupExpenses(rows), [rows]);

  const total = rows.reduce((a, e) => a + e.amount, 0);
  const billable = rows.filter((e) => e.billable).reduce((a, e) => a + e.amount, 0);
  const uninvoiced = rows
    .filter((e) => e.billable && !e.invoiced)
    .reduce((a, e) => a + e.amount, 0);

  const openNew = () => {
    setEditing(null);
    setOpen(true);
  };

  const openEdit = (group: ExpenseGroup) => {
    setEditing(group.rows);
    setOpen(true);
  };

  return (
    <div>
      <PageHeader
        title="Expenses"
        actions={
          <Button
            size="sm"
            className="h-7 gap-1 text-xs"
            disabled={!orgId || !workspaceId || categoriesQuery.isLoading}
            onClick={openNew}
          >
            <Plus className="h-3.5 w-3.5" /> Add expense
          </Button>
        }
      />

      <div className="space-y-3 p-4">
        <Panel bodyClassName="flex flex-wrap gap-6 p-3">
          <KeyValue label="Total" value={formatMoney(total, currency)} />
          <KeyValue label="Billable" value={formatMoney(billable, currency)} />
          <KeyValue label="Uninvoiced" value={formatMoney(uninvoiced, currency)} />
          <KeyValue label="Entries" value={String(groups.length)} />
        </Panel>

        <Tabs value={view} onValueChange={(v) => setView(v as "projects" | "all")}>
          <TabsList>
            <TabsTrigger value="projects">By project</TabsTrigger>
            <TabsTrigger value="all">All expenses</TabsTrigger>
          </TabsList>
        </Tabs>

        <Panel
          title={view === "projects" ? "Spend per project" : "All expenses"}
          bodyClassName="p-0"
          actions={
            view === "all" ? (
              <Select value={projectFilter} onValueChange={setProjectFilter}>
                <SelectTrigger className="h-6 w-[160px] text-[11px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All projects</SelectItem>
                  <SelectItem value="none">No project</SelectItem>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null
          }
        >
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading expenses…
            </div>
          ) : error ? (
            <EmptyState
              title="Couldn't load expenses"
              description={error instanceof Error ? error.message : "Something went wrong."}
            />
          ) : view === "projects" ? (
            <ByProjectView
              expenses={expenses}
              projects={projects}
              categories={categories}
              currency={currency}
              onEdit={openEdit}
            />
          ) : groups.length === 0 ? (
            <EmptyState
              title="No expenses yet"
              description="Add travel, software or subcontractor costs."
            />
          ) : (
            <AllExpensesView
              groups={groups}
              projects={projects}
              categories={categories}
              members={members}
              currency={currency}
              canOverrideLocks={perms.canOverrideLocks}
              onEdit={openEdit}
              onDelete={setConfirm}
            />
          )}
        </Panel>
      </div>

      <ExpenseDialog
        open={open}
        onOpenChange={setOpen}
        existing={editing}
        organizationId={orgId}
        workspaceId={workspaceId}
        categories={categories}
        projects={projects}
        members={members}
        currency={currency}
        currentMemberId={activeOrganizationMembership?.id ?? null}
        onSaved={invalidate}
      />
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(v) => !v && setConfirm(null)}
        title="Delete expense?"
        onConfirm={() => {
          if (confirm) remove.mutate(confirm);
        }}
      />
    </div>
  );
}

function ByProjectView({
  expenses,
  projects,
  categories,
  currency,
  onEdit,
}: {
  expenses: ExpenseRow[];
  projects: ProjectRow[];
  categories: ExpenseCategoryRow[];
  currency: string;
  onEdit: (group: ExpenseGroup) => void;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const buckets = useMemo(() => {
    const list = projects
      .filter((p) => p.status !== "archived")
      .map((p) => ({ id: p.id, name: p.name }));
    const unassigned = expenses.some((e) => !e.projectId);
    const all = unassigned ? [...list, { id: "none", name: "No project" }] : list;
    return all.map((p) => {
      const rows = expenses.filter((e) => (e.projectId ?? "none") === p.id);
      return {
        ...p,
        rows,
        total: rows.reduce((a, e) => a + e.amount, 0),
        billable: rows.filter((e) => e.billable).reduce((a, e) => a + e.amount, 0),
        uninvoiced: rows.filter((e) => e.billable && !e.invoiced).reduce((a, e) => a + e.amount, 0),
      };
    });
  }, [expenses, projects]);

  if (buckets.length === 0)
    return <EmptyState title="No projects yet" description="Create a project to track costs against it." />;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-[13px]">
        <thead>
          <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
            <th className="data-cell text-left font-medium">Project</th>
            <th className="data-cell text-right font-medium">Entries</th>
            <th className="data-cell text-right font-medium">Billable</th>
            <th className="data-cell text-right font-medium">Uninvoiced</th>
            <th className="data-cell text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {buckets.map((b) => {
            const isOpen = expanded[b.id] ?? false;
            return (
              <>
                <tr
                  key={b.id}
                  className="cursor-pointer border-b border-border last:border-0 hover:bg-muted/40"
                  onClick={() => setExpanded((s) => ({ ...s, [b.id]: !isOpen }))}
                >
                  <td className="data-cell">
                    <span className="flex items-center gap-1.5">
                      {isOpen ? (
                        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                      )}
                      {b.name}
                    </span>
                  </td>
                  <td className="data-cell num text-right text-muted-foreground">{b.rows.length}</td>
                  <td className="data-cell num text-right text-muted-foreground">
                    {formatMoney(b.billable, currency)}
                  </td>
                  <td className="data-cell num text-right text-muted-foreground">
                    {formatMoney(b.uninvoiced, currency)}
                  </td>
                  <td className="data-cell num text-right font-medium">
                    {formatMoney(b.total, currency)}
                  </td>
                </tr>
                {isOpen
                  ? (b.rows.length === 0 ? (
                      <tr key={`${b.id}-empty`} className="border-b border-border last:border-0">
                        <td className="data-cell pl-8 text-muted-foreground" colSpan={5}>
                          No costs on this project yet.
                        </td>
                      </tr>
                    ) : (
                      b.rows.map((e) => (
                        <tr
                          key={e.id}
                          className="border-b border-border/60 last:border-0 bg-muted/20"
                        >
                          <td className="data-cell pl-8">
                            <span className="flex items-center gap-1.5">
                              <span className="truncate">{e.name || e.description || "Expense"}</span>
                              {e.splitPercent !== null ? (
                                <StatusBadge>{`${e.splitPercent}% share`}</StatusBadge>
                              ) : null}
                              {e.invoiced ? <LockBadge reason="Invoiced" /> : null}
                            </span>
                          </td>
                          <td className="data-cell text-right text-[11px] text-muted-foreground">
                            {format(new Date(`${e.date}T12:00`), "MMM d")}
                          </td>
                          <td className="data-cell text-right text-[11px] text-muted-foreground">
                            {categories.find((c) => c.id === e.categoryId)?.name ?? "—"}
                          </td>
                          <td className="data-cell text-right text-[11px] text-muted-foreground">
                            {e.billable ? "Billable" : "Internal"}
                          </td>
                          <td className="data-cell num text-right">
                            <button
                              className="hover:underline"
                              onClick={() =>
                                onEdit(groupExpenses([e])[0]!)
                              }
                            >
                              {formatMoney(e.amount, currency)}
                            </button>
                          </td>
                        </tr>
                      ))
                    ))
                  : null}
              </>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function AllExpensesView({
  groups,
  projects,
  categories,
  members,
  currency,
  canOverrideLocks,
  onEdit,
  onDelete,
}: {
  groups: ExpenseGroup[];
  projects: ProjectRow[];
  categories: ExpenseCategoryRow[];
  members: TeamMemberInfo[];
  currency: string;
  canOverrideLocks: boolean;
  onEdit: (group: ExpenseGroup) => void;
  onDelete: (group: ExpenseGroup) => void;
}) {
  const projectName = (id: string | null) =>
    id ? (projects.find((p) => p.id === id)?.name ?? "—") : "No project";

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] text-[13px]">
        <thead>
          <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
            <th className="data-cell text-left font-medium">Date</th>
            <th className="data-cell text-left font-medium">Expense</th>
            <th className="data-cell text-left font-medium">Category</th>
            <th className="data-cell text-left font-medium">Projects</th>
            <th className="data-cell text-left font-medium">Member</th>
            <th className="data-cell text-right font-medium">Amount</th>
            <th className="data-cell" />
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const first = g.rows[0]!;
            const split = g.rows.length > 1;
            return (
              <tr key={g.key} className="group border-b border-border last:border-0 align-top">
                <td className="data-cell w-[100px] text-muted-foreground">
                  {format(new Date(`${g.date}T12:00`), "MMM d, yyyy")}
                </td>
                <td className="data-cell">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate">{g.title}</span>
                    {g.billable ? <StatusBadge tone="primary">Billable</StatusBadge> : null}
                    {split ? <StatusBadge>{`${g.rows.length} projects`}</StatusBadge> : null}
                    {g.invoiced ? <LockBadge reason="Invoiced" /> : null}
                  </div>
                  {first.description && first.name ? (
                    <div className="truncate text-[11px] text-muted-foreground">
                      {first.description}
                    </div>
                  ) : null}
                </td>
                <td className="data-cell text-muted-foreground">
                  {categories.find((c) => c.id === g.categoryId)?.name ?? "—"}
                </td>
                <td className="data-cell text-muted-foreground">
                  <div className="space-y-0.5">
                    {g.rows.map((r) => (
                      <div key={r.id} className="flex gap-2 text-[12px]">
                        <span className="truncate">{projectName(r.projectId)}</span>
                        <span className="num text-[11px] text-muted-foreground">
                          {split
                            ? `${r.splitPercent ?? 0}% · ${formatMoney(r.amount, currency)}`
                            : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </td>
                <td className="data-cell text-muted-foreground">
                  {members.find((m) => m.membershipId === first.memberId)?.name ?? "—"}
                </td>
                <td className="data-cell num text-right font-medium">
                  {formatMoney(g.total, currency)}
                </td>
                <td className="data-cell w-[70px] text-right">
                  <div className="flex justify-end gap-0.5 opacity-0 group-hover:opacity-100">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6"
                      disabled={g.invoiced && !canOverrideLocks}
                      onClick={() => onEdit(g)}
                    >
                      <Pencil className="h-3 w-3" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6"
                      disabled={g.invoiced}
                      onClick={() => onDelete(g)}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

interface DialogForm {
  name: string;
  description: string;
  amount: string;
  date: string;
  categoryId: string;
  memberId: string;
  billable: boolean;
  countAsCost: boolean;
  projectIds: string[];
  mode: "equal" | "percent";
  percents: Record<string, string>;
}

function blankForm(categories: ExpenseCategoryRow[], currentMemberId: string | null): DialogForm {
  return {
    name: "",
    description: "",
    amount: "",
    date: isoDate(new Date()),
    categoryId: categories[0]?.id ?? "",
    memberId: currentMemberId ?? "none",
    billable: true,
    countAsCost: true,
    projectIds: [],
    mode: "equal",
    percents: {},
  };
}

function formFromRows(rows: ExpenseRow[], currentMemberId: string | null): DialogForm {
  const first = rows[0]!;
  const total = rows.reduce((a, r) => a + r.amount, 0);
  const projectIds = rows.map((r) => r.projectId ?? "none");
  const percents: Record<string, string> = {};
  for (const r of rows)
    percents[r.projectId ?? "none"] = String(
      r.splitPercent ?? (total > 0 ? Math.round((r.amount / total) * 1000) / 10 : 100),
    );
  const equalShare = rows.length > 0 ? 100 / rows.length : 100;
  const isEqual = rows.every(
    (r) => Math.abs((r.splitPercent ?? equalShare) - equalShare) < 0.05,
  );
  return {
    name: first.name,
    description: first.description,
    amount: String(total),
    date: first.date,
    categoryId: first.categoryId,
    memberId: first.memberId ?? currentMemberId ?? "none",
    billable: first.billable,
    countAsCost: first.countAsCost,
    projectIds,
    mode: isEqual ? "equal" : "percent",
    percents,
  };
}

function ExpenseDialog({
  open,
  onOpenChange,
  existing,
  organizationId,
  workspaceId,
  categories,
  projects,
  members,
  currency,
  currentMemberId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  existing: ExpenseRow[] | null;
  organizationId: string | null;
  workspaceId: string | null;
  categories: ExpenseCategoryRow[];
  projects: ProjectRow[];
  members: TeamMemberInfo[];
  currency: string;
  currentMemberId: string | null;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<DialogForm>(() => blankForm(categories, currentMemberId));

  useEffect(() => {
    if (!open) return;
    setForm(
      existing && existing.length > 0
        ? formFromRows(existing, currentMemberId)
        : blankForm(categories, currentMemberId),
    );
    // Reset only when the dialog opens for a (different) expense.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, existing]);

  const selected = form.projectIds;
  const amount = Number(form.amount) || 0;

  const percentFor = (id: string): number => {
    if (form.mode === "equal") return selected.length ? 100 / selected.length : 100;
    return Number(form.percents[id] ?? 0) || 0;
  };

  const shares = selected.length > 0 ? selected : ["none"];
  const percentTotal = shares.reduce((a, id) => a + percentFor(id), 0);
  const preview = shareAmounts(amount, shares.map((id) => percentFor(id)));
  const errors = validateExpenseForm({ ...form, percents: shares.map((id) => form.mode === "equal" ? percentFor(id) : Number(form.percents[id] ?? "")) }, {
    categoryIds: categories.map((c) => c.id), memberIds: members.map((m) => m.membershipId),
  });
  const percentsValid = !errors.splits;
  const formValid = Object.keys(errors).length === 0;

  const lockedRows = (existing ?? []).filter((r) => r.invoiced);

  const toggleProject = (id: string) =>
    setForm((f) => {
      const has = f.projectIds.includes(id);
      const projectIds = has ? f.projectIds.filter((p) => p !== id) : [...f.projectIds, id];
      return { ...f, projectIds };
    });

  const projectLabel = (id: string) =>
    id === "none" ? "No project" : (projects.find((p) => p.id === id)?.name ?? id);

  const save = useMutation({
    mutationFn: async () => {
      if (!organizationId || !workspaceId) throw new Error("Pick a workspace first");
      const firstError = Object.values(errors)[0];
      if (firstError) throw new Error(firstError);

      const input = {
        date: form.date,
        categoryId: form.categoryId,
        memberId: form.memberId === "none" ? null : form.memberId,
        name: form.name.trim(),
        description: form.description,
        amount,
        billable: form.billable,
        countAsCost: form.countAsCost,
        shares: shares.map((id) => ({
          projectId: id === "none" ? null : id,
          percent: percentFor(id),
        })),
      };

      if (existing && existing.length > 0)
        return updateExpenseSplit(existing, organizationId, workspaceId, input);
      return createExpenseSplit(organizationId, workspaceId, input);
    },
    onSuccess: () => {
      toast.success(existing ? "Expense updated" : "Expense added");
      onSaved();
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const activeProjects = projects.filter((p) => p.status !== "archived");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{existing ? "Edit expense" : "Add expense"}</DialogTitle>
        </DialogHeader>

        <div className="grid gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Name</Label>
            <Input
              className="h-8"
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? "expense-name-error" : undefined}
              value={form.name}
              placeholder="Team offsite"
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
              {errors.name && <p id="expense-name-error" className="text-xs text-destructive">{errors.name}</p>}
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Description</Label>
            <Input
              className="h-8"
              value={form.description}
              placeholder="Optional detail"
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Amount</Label>
              <Input
                className="h-8"
                aria-invalid={!!errors.amount}
              aria-describedby={errors.amount ? "expense-amount-error" : undefined}
              value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="250"
              />
              {errors.amount && <p id="expense-amount-error" className="text-xs text-destructive">{errors.amount}</p>}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Date</Label>
              <Input
                type="date"
                className="h-8"
                aria-invalid={!!errors.date}
              aria-describedby={errors.date ? "expense-date-error" : undefined}
              value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
              {errors.date && <p id="expense-date-error" className="text-xs text-destructive">{errors.date}</p>}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Category</Label>
              <Select
                value={form.categoryId}
                onValueChange={(v) => setForm({ ...form, categoryId: v })}
              >
                <SelectTrigger className="h-8" aria-invalid={!!errors.categoryId} aria-describedby={errors.categoryId ? "expense-categoryId-error" : undefined}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.categoryId && <p id="expense-categoryId-error" className="text-xs text-destructive">{errors.categoryId}</p>}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Paid by</Label>
              <Select value={form.memberId} onValueChange={(v) => setForm({ ...form, memberId: v })}>
                <SelectTrigger className="h-8" aria-invalid={!!errors.memberId} aria-describedby={errors.memberId ? "expense-memberId-error" : undefined}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  
                  {members.map((m) => (
                    <SelectItem key={m.membershipId} value={m.membershipId}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.memberId && <p id="expense-memberId-error" className="text-xs text-destructive">{errors.memberId}</p>}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Projects</Label>
            <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-border p-2">
              {activeProjects.length === 0 ? (
                <p className="text-xs text-muted-foreground">No projects in this workspace yet.</p>
              ) : (
                activeProjects.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-[13px]">
                    <Checkbox
                      checked={selected.includes(p.id)}
                      onCheckedChange={() => toggleProject(p.id)}
                    />
                    <span className="truncate">{p.name}</span>
                  </label>
                ))
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {selected.length === 0
                ? "No project selected — the cost stays unassigned."
                : selected.length === 1
                  ? "All of it goes to one project."
                  : `Shared across ${selected.length} projects.`}
            </p>
          </div>

          {selected.length > 1 ? (
            <div className="space-y-2 rounded-md border border-border p-2">
              <div className="flex items-center gap-3 text-xs">
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    checked={form.mode === "equal"}
                    onChange={() => setForm({ ...form, mode: "equal" })}
                  />
                  Split equally
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    checked={form.mode === "percent"}
                    onChange={() =>
                      setForm((f) => ({
                        ...f,
                        mode: "percent",
                        percents: Object.fromEntries(
                          f.projectIds.map((id) => [
                            id,
                            f.percents[id] ??
                              String(Math.round((100 / f.projectIds.length) * 10) / 10),
                          ]),
                        ),
                      }))
                    }
                  />
                  By percentage
                </label>
              </div>

              <div className="space-y-1">
                {shares.map((id, i) => (
                  <div key={id} className="flex items-center gap-2 text-[13px]">
                    <span className="flex-1 truncate">{projectLabel(id)}</span>
                    {form.mode === "percent" ? (
                      <Input
                        className="h-7 w-20 text-right"
                        value={form.percents[id] ?? ""}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            percents: { ...f.percents, [id]: e.target.value },
                          }))
                        }
                      />
                    ) : (
                      <span className="num w-20 text-right text-muted-foreground">
                        {(100 / shares.length).toFixed(1)}
                      </span>
                    )}
                    <span className="text-[11px] text-muted-foreground">%</span>
                    <span className="num w-24 text-right">
                      {formatMoney(preview[i] ?? 0, currency)}
                    </span>
                  </div>
                ))}
              </div>

              <div
                className={`text-[11px] ${percentsValid ? "text-muted-foreground" : "text-destructive"}`}
              >
                {errors.splits ?? `Splits total ${Number(percentTotal.toFixed(2))}%`}
              </div>
            </div>
          ) : null}

          {selected.length <= 1 && errors.splits && <p role="alert" className="text-xs text-destructive">{errors.splits}</p>}

          {lockedRows.length > 0 ? (
            <p className="text-[11px] text-muted-foreground">
              {lockedRows.length} share
              {lockedRows.length === 1 ? " is" : "s are"} already on an invoice and stays unchanged.
            </p>
          ) : null}

          <div className="grid gap-2 md:grid-cols-2">
            <label className="flex items-center justify-between text-xs">
              Billable to client
              <Switch
                checked={form.billable}
                onCheckedChange={(v) => setForm({ ...form, billable: v })}
              />
            </label>
            <label className="flex items-center justify-between text-xs">
              Count as project cost
              <Switch
                checked={form.countAsCost}
                onCheckedChange={(v) => setForm({ ...form, countAsCost: v })}
              />
            </label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button size="sm" disabled={save.isPending || !formValid || !percentsValid || !organizationId || !workspaceId} onClick={() => { if (formValid && !save.isPending) save.mutate(); }}>
            {save.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function GuardedExpensesPage() {
  return (
    <RequirePermission capability="expenses.view">
      <ExpensesPage />
    </RequirePermission>
  );
}
