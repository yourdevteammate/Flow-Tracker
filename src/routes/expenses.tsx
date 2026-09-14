import { useMemo, useState } from "react";
import { RequirePermission } from "@/components/app/permission";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
  createExpense,
  deleteExpense,
  fetchExpenseCategories,
  fetchExpenses,
  updateExpense,
  type ExpenseCategoryRow,
  type ExpenseRow,
} from "@/lib/expenses/api";
import { formatMoney, isoDate } from "@/lib/format";

export const Route = createFileRoute("/expenses")({
  head: () => ({
    meta: [
      { title: "Expenses — billable costs by project" },
      {
        name: "description",
        content:
          "Log expenses with categories, mark them billable, and roll them into project profitability.",
      },
      { property: "og:title", content: "Expenses — billable costs by project" },
      {
        property: "og:description",
        content: "Log expenses by category and project and roll them into profitability.",
      },
    ],
  }),
  component: GuardedExpensesPage,
});

function ExpensesPage() {
  const { activeOrganization, activeWorkspace, activeOrganizationMembership } = useOrganization();
  const perms = usePermissions();
  const queryClient = useQueryClient();

  const orgId = activeOrganization?.id ?? null;
  const workspaceId = activeWorkspace?.id ?? null;
  const currency = activeWorkspace?.currency ?? "USD";

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseRow | null>(null);
  const [confirm, setConfirm] = useState<ExpenseRow | null>(null);
  const [projectFilter, setProjectFilter] = useState("all");

  const expensesQuery = useQuery({
    queryKey: ["expenses", orgId, workspaceId],
    queryFn: () => fetchExpenses({ organizationId: orgId!, workspaceId: workspaceId ?? "all" }),
    enabled: Boolean(orgId),
  });

  const categoriesQuery = useQuery({
    queryKey: ["expense-categories", orgId, workspaceId],
    queryFn: () =>
      fetchExpenseCategories({ organizationId: orgId!, workspaceId: workspaceId ?? "all" }),
    enabled: Boolean(orgId),
  });

  const projectsQuery = useQuery({
    queryKey: ["projects", orgId, workspaceId, "expenses"],
    queryFn: () =>
      fetchProjects({
        organizationId: orgId!,
        membershipId: activeOrganizationMembership?.id ?? null,
        workspaceId: workspaceId ?? "all",
        status: "all",
      }),
    enabled: Boolean(orgId),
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
    mutationFn: (id: string) => deleteExpense(id),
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
      expenses
        .filter((e) => (projectFilter === "all" ? true : (e.projectId ?? "none") === projectFilter))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [expenses, projectFilter],
  );

  const total = rows.reduce((a, e) => a + e.amount, 0);
  const billable = rows.filter((e) => e.billable).reduce((a, e) => a + e.amount, 0);
  const uninvoiced = rows
    .filter((e) => e.billable && !e.invoiced)
    .reduce((a, e) => a + e.amount, 0);

  return (
    <div>
      <PageHeader
        title="Expenses"
        subtitle="Costs that belong on a project — and on the invoice."
        actions={
          <Button
            size="sm"
            className="h-7 gap-1 text-xs"
            disabled={!orgId || !workspaceId || categories.length === 0}
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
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
          <KeyValue label="Entries" value={String(rows.length)} />
        </Panel>

        <Panel
          title="All expenses"
          bodyClassName="p-0"
          actions={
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
          ) : rows.length === 0 ? (
            <EmptyState
              title="No expenses yet"
              description="Add travel, software or subcontractor costs."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-[13px]">
                <thead>
                  <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                    <th className="data-cell text-left font-medium">Date</th>
                    <th className="data-cell text-left font-medium">Description</th>
                    <th className="data-cell text-left font-medium">Category</th>
                    <th className="data-cell text-left font-medium">Project</th>
                    <th className="data-cell text-left font-medium">Member</th>
                    <th className="data-cell text-right font-medium">Amount</th>
                    <th className="data-cell" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((e) => (
                    <tr key={e.id} className="group border-b border-border last:border-0">
                      <td className="data-cell w-[100px] text-muted-foreground">
                        {format(new Date(`${e.date}T12:00`), "MMM d, yyyy")}
                      </td>
                      <td className="data-cell">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate">{e.description || "—"}</span>
                          {e.billable ? <StatusBadge tone="primary">Billable</StatusBadge> : null}
                          {e.invoiced ? <LockBadge reason="Invoiced" /> : null}
                        </div>
                      </td>
                      <td className="data-cell text-muted-foreground">
                        {categories.find((c) => c.id === e.categoryId)?.name ?? "—"}
                      </td>
                      <td className="data-cell text-muted-foreground">
                        {projects.find((p) => p.id === e.projectId)?.name ?? "—"}
                      </td>
                      <td className="data-cell text-muted-foreground">
                        {members.find((m) => m.membershipId === e.memberId)?.name ?? "—"}
                      </td>
                      <td className="data-cell num text-right font-medium">
                        {formatMoney(e.amount, currency)}
                      </td>
                      <td className="data-cell w-[70px] text-right">
                        <div className="flex justify-end gap-0.5 opacity-0 group-hover:opacity-100">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-6 w-6"
                            disabled={e.invoiced && !perms.canOverrideLocks}
                            onClick={() => {
                              setEditing(e);
                              setOpen(true);
                            }}
                          >
                            <Pencil className="h-3 w-3" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-6 w-6"
                            disabled={e.invoiced}
                            onClick={() => setConfirm(e)}
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      <ExpenseDialog
        open={open}
        onOpenChange={setOpen}
        expense={editing}
        organizationId={orgId}
        workspaceId={workspaceId}
        categories={categories}
        projects={projects}
        members={members}
        currentMemberId={activeOrganizationMembership?.id ?? null}
        onSaved={invalidate}
      />
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(v) => !v && setConfirm(null)}
        title="Delete expense?"
        onConfirm={() => {
          if (confirm) remove.mutate(confirm.id);
        }}
      />
    </div>
  );
}

function ExpenseDialog({
  open,
  onOpenChange,
  expense,
  organizationId,
  workspaceId,
  categories,
  projects,
  members,
  currentMemberId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  expense: ExpenseRow | null;
  organizationId: string | null;
  workspaceId: string | null;
  categories: ExpenseCategoryRow[];
  projects: ProjectRow[];
  members: TeamMemberInfo[];
  currentMemberId: string | null;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    date: isoDate(new Date()),
    categoryId: categories[0]?.id ?? "",
    projectId: "none",
    memberId: currentMemberId ?? "none",
    description: "",
    amount: "",
    billable: true,
    countAsCost: true,
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!organizationId || !workspaceId) throw new Error("Pick a workspace first");
      const amount = Number(form.amount);
      if (!amount) throw new Error("Enter an amount");
      const input = {
        date: form.date,
        categoryId: form.categoryId,
        projectId: form.projectId === "none" ? null : form.projectId,
        memberId: form.memberId === "none" ? null : form.memberId,
        description: form.description,
        amount,
        billable: form.billable,
        countAsCost: form.countAsCost,
      };
      if (expense) return updateExpense(expense.id, input);
      return createExpense(organizationId, workspaceId, input);
    },
    onSuccess: () => {
      toast.success(expense ? "Expense updated" : "Expense added");
      onSaved();
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (v) {
          setForm(
            expense
              ? {
                  date: expense.date,
                  categoryId: expense.categoryId,
                  projectId: expense.projectId ?? "none",
                  memberId: expense.memberId ?? currentMemberId ?? "none",
                  description: expense.description,
                  amount: String(expense.amount),
                  billable: expense.billable,
                  countAsCost: expense.countAsCost,
                }
              : {
                  date: isoDate(new Date()),
                  categoryId: categories[0]?.id ?? "",
                  projectId: "none",
                  memberId: currentMemberId ?? "none",
                  description: "",
                  amount: "",
                  billable: true,
                  countAsCost: true,
                },
          );
        }
        onOpenChange(v);
      }}
    >
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>{expense ? "Edit expense" : "Add expense"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Date</Label>
            <Input
              type="date"
              className="h-8"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Amount</Label>
            <Input
              className="h-8"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              placeholder="250"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Category</Label>
            <Select
              value={form.categoryId}
              onValueChange={(v) => setForm({ ...form, categoryId: v })}
            >
              <SelectTrigger className="h-8">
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
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Project</Label>
            <Select
              value={form.projectId}
              onValueChange={(v) => setForm({ ...form, projectId: v })}
            >
              <SelectTrigger className="h-8">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No project</SelectItem>
                {projects
                  .filter((p) => p.status !== "archived")
                  .map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label className="text-xs">Member</Label>
            <Select
              value={form.memberId}
              onValueChange={(v) => setForm({ ...form, memberId: v })}
            >
              <SelectTrigger className="h-8">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No member</SelectItem>
                {members.map((m) => (
                  <SelectItem key={m.membershipId} value={m.membershipId}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label className="text-xs">Description</Label>
            <Input
              className="h-8"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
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
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>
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
