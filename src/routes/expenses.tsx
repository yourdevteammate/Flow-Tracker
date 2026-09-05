import { useMemo, useState } from "react";
import { RequirePermission } from "@/components/app/permission";
import { createFileRoute } from "@tanstack/react-router";
import { format } from "date-fns";
import { Pencil, Plus, Trash2 } from "lucide-react";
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
import { useWorkspace } from "@/components/app/workspace";
import { deleteExpense, saveExpense } from "@/lib/data/actions";
import { formatMoney, isoDate } from "@/lib/format";
import type { Expense } from "@/lib/data/types";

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
  const { db, currency, perms } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [confirm, setConfirm] = useState<Expense | null>(null);
  const [projectFilter, setProjectFilter] = useState("all");

  const rows = useMemo(
    () =>
      db.expenses
        .filter((e) => (projectFilter === "all" ? true : (e.projectId ?? "none") === projectFilter))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [db.expenses, projectFilter],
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
                {db.projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
        >
          {rows.length === 0 ? (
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
                        {db.expenseCategories.find((c) => c.id === e.categoryId)?.name ?? "—"}
                      </td>
                      <td className="data-cell text-muted-foreground">
                        {db.projects.find((p) => p.id === e.projectId)?.name ?? "—"}
                      </td>
                      <td className="data-cell text-muted-foreground">
                        {db.members.find((m) => m.id === e.memberId)?.name ?? "—"}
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

      <ExpenseDialog open={open} onOpenChange={setOpen} expense={editing} />
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(v) => !v && setConfirm(null)}
        title="Delete expense?"
        onConfirm={() => {
          if (confirm) deleteExpense(confirm.id);
          setConfirm(null);
          toast.success("Expense deleted");
        }}
      />
    </div>
  );
}

function ExpenseDialog({
  open,
  onOpenChange,
  expense,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  expense: Expense | null;
}) {
  const { db, me } = useWorkspace();
  const [form, setForm] = useState({
    date: isoDate(new Date()),
    categoryId: db.expenseCategories[0]!.id,
    projectId: "none",
    memberId: me.id,
    description: "",
    amount: "",
    billable: true,
    countAsCost: true,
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
                  memberId: expense.memberId ?? me.id,
                  description: expense.description,
                  amount: String(expense.amount),
                  billable: expense.billable,
                  countAsCost: expense.countAsCost,
                }
              : {
                  date: isoDate(new Date()),
                  categoryId: db.expenseCategories[0]!.id,
                  projectId: "none",
                  memberId: me.id,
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
                {db.expenseCategories.map((c) => (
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
                {db.projects
                  .filter((p) => !p.archived)
                  .map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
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
          <Button
            size="sm"
            onClick={() => {
              const amount = Number(form.amount);
              if (!amount) {
                toast.error("Enter an amount");
                return;
              }
              saveExpense(
                {
                  date: form.date,
                  categoryId: form.categoryId,
                  projectId: form.projectId === "none" ? null : form.projectId,
                  memberId: form.memberId,
                  description: form.description,
                  amount,
                  billable: form.billable,
                  countAsCost: form.countAsCost,
                },
                expense?.id,
              );
              toast.success(expense ? "Expense updated" : "Expense added");
              onOpenChange(false);
            }}
          >
            Save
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
