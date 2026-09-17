import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HandCoins, Loader2, Pencil, Plus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { RequirePermission } from "@/components/app/permission";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  PageHeader,
  Panel,
  StatusBadge,
} from "@/components/app/common";
import { useOrganization } from "@/lib/auth/organization-context";
import { usePermissions } from "@/lib/permissions";
import { fetchMembers, type MemberRow } from "@/lib/members/api";
import {
  computeBalances,
  createSettlement,
  deleteSettlement,
  deleteSharedExpense,
  equalShares,
  fetchSettlements,
  fetchSharedExpenses,
  overallBalances,
  percentShares,
  saveSharedExpense,
  type SettlementRow,
  type SharedExpenseRow,
  type SplitMethod,
} from "@/lib/splitwise/api";
import { formatMoney, isoDate } from "@/lib/format";

export const Route = createFileRoute("/splitwise")({
  head: () => ({
    meta: [
      { title: "Splitwise — split expenses between people | Chronoly" },
      {
        name: "description",
        content:
          "Split a shared cost between people, see exactly who owes whom, and record payments to settle up.",
      },
      { property: "og:title", content: "Splitwise — split expenses between people | Chronoly" },
      {
        property: "og:description",
        content: "See who owes whom and settle up in a few clicks.",
      },
    ],
  }),
  component: GuardedSplitwisePage,
});

const round2 = (n: number) => Math.round(n * 100) / 100;

interface Person {
  id: string;
  name: string;
}

function SplitwisePage() {
  const { activeOrganization, activeWorkspace, activeOrganizationMembership } = useOrganization();
  const perms = usePermissions();
  const queryClient = useQueryClient();

  const orgId = activeOrganization?.id ?? null;
  const workspaceId = activeWorkspace?.id ?? null;
  const meId = activeOrganizationMembership?.id ?? null;
  const currency = activeWorkspace?.currency ?? "USD";
  const manageAll = perms.has("splitwise.manage_all");

  const [view, setView] = useState<"activity" | "balances">("activity");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SharedExpenseRow | null>(null);
  const [settleOpen, setSettleOpen] = useState(false);
  const [settleWith, setSettleWith] = useState<{ id: string; amount: number } | null>(null);
  const [confirmExpense, setConfirmExpense] = useState<SharedExpenseRow | null>(null);
  const [confirmPayment, setConfirmPayment] = useState<SettlementRow | null>(null);

  const expensesQuery = useQuery({
    queryKey: ["shared-expenses", orgId, workspaceId],
    queryFn: () => fetchSharedExpenses({ organizationId: orgId!, workspaceId: workspaceId! }),
    enabled: Boolean(orgId && workspaceId),
  });

  const settlementsQuery = useQuery({
    queryKey: ["shared-settlements", orgId, workspaceId],
    queryFn: () => fetchSettlements({ organizationId: orgId!, workspaceId: workspaceId! }),
    enabled: Boolean(orgId && workspaceId),
  });

  const membersQuery = useQuery({
    queryKey: ["splitwise-members", orgId],
    queryFn: () => fetchMembers({ organizationId: orgId!, status: "active", pageSize: 200 }),
    enabled: Boolean(orgId),
  });

  const expenses = useMemo(() => expensesQuery.data ?? [], [expensesQuery.data]);
  const settlements = useMemo(() => settlementsQuery.data ?? [], [settlementsQuery.data]);
  const members: MemberRow[] = useMemo(() => membersQuery.data?.rows ?? [], [membersQuery.data]);

  const people: Person[] = useMemo(
    () => members.map((m) => ({ id: m.id, name: m.fullName || m.email || "Teammate" })),
    [members],
  );
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "Someone";

  const balances = useMemo(
    () => (meId ? computeBalances(meId, expenses, settlements) : null),
    [meId, expenses, settlements],
  );
  const everyone = useMemo(() => overallBalances(expenses, settlements), [expenses, settlements]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["shared-expenses", orgId] });
    void queryClient.invalidateQueries({ queryKey: ["shared-settlements", orgId] });
  };

  const removeExpense = useMutation({
    mutationFn: (row: SharedExpenseRow) => deleteSharedExpense(row.id),
    onSuccess: () => {
      toast.success("Expense removed");
      setConfirmExpense(null);
      invalidate();
    },
    onError: (e: Error) => {
      toast.error(e.message);
      setConfirmExpense(null);
    },
  });

  const removePayment = useMutation({
    mutationFn: (row: SettlementRow) => deleteSettlement(row.id),
    onSuccess: () => {
      toast.success("Payment removed");
      setConfirmPayment(null);
      invalidate();
    },
    onError: (e: Error) => {
      toast.error(e.message);
      setConfirmPayment(null);
    },
  });

  const canEdit = (row: SharedExpenseRow) =>
    manageAll || row.createdByMembershipId === meId || row.paidByMembershipId === meId;

  const isLoading =
    expensesQuery.isLoading || settlementsQuery.isLoading || membersQuery.isLoading;
  const error = expensesQuery.error || settlementsQuery.error || membersQuery.error;

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };

  if (!workspaceId) {
    return (
      <div className="flex flex-1 flex-col">
        <PageHeader title="Splitwise" subtitle="Split costs between people" />
        <EmptyState title="Pick a workspace first" />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <PageHeader
        title="Splitwise"
        subtitle="Split a cost between people and keep track of who owes whom"
        actions={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setSettleOpen(true)}>
              Settle up
            </Button>
            <Button size="sm" onClick={openNew}>
              <Plus className="mr-1 h-4 w-4" /> Add expense
            </Button>
          </div>
        }
        tabs={
          <Tabs value={view} onValueChange={(v) => setView(v as typeof view)}>
            <TabsList>
              <TabsTrigger value="activity">Activity</TabsTrigger>
              <TabsTrigger value="balances">Balances</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      />

      <div className="flex-1 space-y-4 overflow-auto p-5">
        {error ? (
          <Panel>
            <p className="p-4 text-sm text-destructive">{(error as Error).message}</p>
          </Panel>
        ) : null}

        {isLoading ? (
          <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Panel bodyClassName="p-4">
                <KeyValue
                  label="You are owed"
                  value={
                    <span className="text-emerald-500">
                      {formatMoney(balances?.totalOwedToMe ?? 0, currency)}
                    </span>
                  }
                />
              </Panel>
              <Panel bodyClassName="p-4">
                <KeyValue
                  label="You owe"
                  value={
                    <span className="text-destructive">
                      {formatMoney(balances?.totalOwedByMe ?? 0, currency)}
                    </span>
                  }
                />
              </Panel>
              <Panel bodyClassName="p-4">
                <KeyValue
                  label="Net balance"
                  value={
                    <span
                      className={
                        (balances?.net ?? 0) >= 0 ? "text-emerald-500" : "text-destructive"
                      }
                    >
                      {formatMoney(balances?.net ?? 0, currency)}
                    </span>
                  }
                />
              </Panel>
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              <Panel title="People who owe you">
                {balances && balances.owedToMe.length ? (
                  <ul className="divide-y divide-border">
                    {balances.owedToMe.map((p) => (
                      <li
                        key={p.membershipId}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                      >
                        <span>{nameOf(p.membershipId)}</span>
                        <span className="flex items-center gap-3">
                          <span className="num font-medium text-emerald-500">
                            {formatMoney(p.amount, currency)}
                          </span>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSettleWith({ id: p.membershipId, amount: p.amount });
                              setSettleOpen(true);
                            }}
                          >
                            Record payment
                          </Button>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="Nobody owes you anything" />
                )}
              </Panel>

              <Panel title="People you owe">
                {balances && balances.owedByMe.length ? (
                  <ul className="divide-y divide-border">
                    {balances.owedByMe.map((p) => (
                      <li
                        key={p.membershipId}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                      >
                        <span>{nameOf(p.membershipId)}</span>
                        <span className="flex items-center gap-3">
                          <span className="num font-medium text-destructive">
                            {formatMoney(p.amount, currency)}
                          </span>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSettleWith({ id: p.membershipId, amount: p.amount });
                              setSettleOpen(true);
                            }}
                          >
                            Settle up
                          </Button>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="You're all square" />
                )}
              </Panel>
            </div>

            {view === "activity" ? (
              <Panel title="Activity">
                {expenses.length === 0 && settlements.length === 0 ? (
                  <EmptyState
                    icon={<HandCoins className="h-6 w-6" />}
                    title="No shared expenses yet"
                    description="Add an expense and choose who it should be split between."
                    action={
                      <Button size="sm" onClick={openNew}>
                        Add expense
                      </Button>
                    }
                  />
                ) : (
                  <ul className="divide-y divide-border">
                    {expenses.map((e) => {
                      const myShare = e.shares.find((s) => s.membershipId === meId)?.amount ?? 0;
                      const iPaid = e.paidByMembershipId === meId;
                      const delta = iPaid ? round2(e.amount - myShare) : -myShare;
                      return (
                        <li key={e.id} className="px-4 py-3">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-medium">{e.title}</span>
                                <StatusBadge tone="neutral">
                                  {e.splitMethod === "equal"
                                    ? "Equally"
                                    : e.splitMethod === "percent"
                                      ? "By percentage"
                                      : "By amount"}
                                </StatusBadge>
                              </div>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {nameOf(e.paidByMembershipId)} paid{" "}
                                {formatMoney(e.amount, e.currency || currency)} · {e.date} ·{" "}
                                {e.shares.length} {e.shares.length === 1 ? "person" : "people"}
                              </p>
                              {e.note ? (
                                <p className="mt-1 text-xs text-muted-foreground">{e.note}</p>
                              ) : null}
                              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                                {e.shares.map((s) => (
                                  <li key={s.id}>
                                    {nameOf(s.membershipId)}:{" "}
                                    <span className="num">
                                      {formatMoney(s.amount, e.currency || currency)}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                            <div className="flex items-center gap-2">
                              {delta === 0 ? (
                                <span className="text-xs text-muted-foreground">Not involved</span>
                              ) : (
                                <span
                                  className={`num text-sm font-medium ${
                                    delta > 0 ? "text-emerald-500" : "text-destructive"
                                  }`}
                                >
                                  {delta > 0 ? "you get back " : "you owe "}
                                  {formatMoney(Math.abs(delta), e.currency || currency)}
                                </span>
                              )}
                              {canEdit(e) ? (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Edit expense"
                                    onClick={() => {
                                      setEditing(e);
                                      setFormOpen(true);
                                    }}
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    aria-label="Delete expense"
                                    onClick={() => setConfirmExpense(e)}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </>
                              ) : null}
                            </div>
                          </div>
                        </li>
                      );
                    })}

                    {settlements.map((s) => (
                      <li
                        key={s.id}
                        className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium">Payment</span>
                            <StatusBadge tone="success">Settled</StatusBadge>
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {nameOf(s.fromMembershipId)} paid {nameOf(s.toMembershipId)}{" "}
                            {formatMoney(s.amount, currency)} · {s.date}
                            {s.note ? ` · ${s.note}` : ""}
                          </p>
                        </div>
                        {manageAll || s.createdByMembershipId === meId ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Delete payment"
                            onClick={() => setConfirmPayment(s)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            ) : (
              <Panel title="Everyone's balance">
                {people.length === 0 ? (
                  <EmptyState icon={<Users className="h-6 w-6" />} title="No people yet" />
                ) : (
                  <ul className="divide-y divide-border">
                    {people.map((p) => {
                      const net = round2(everyone.get(p.id) ?? 0);
                      return (
                        <li
                          key={p.id}
                          className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                        >
                          <span>
                            {p.name}
                            {p.id === meId ? (
                              <span className="ml-2 text-xs text-muted-foreground">you</span>
                            ) : null}
                          </span>
                          <span
                            className={`num font-medium ${
                              Math.abs(net) < 0.01
                                ? "text-muted-foreground"
                                : net > 0
                                  ? "text-emerald-500"
                                  : "text-destructive"
                            }`}
                          >
                            {Math.abs(net) < 0.01
                              ? "Settled"
                              : net > 0
                                ? `gets back ${formatMoney(net, currency)}`
                                : `owes ${formatMoney(-net, currency)}`}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Panel>
            )}
          </>
        )}
      </div>

      {formOpen && orgId && workspaceId && meId ? (
        <ExpenseDialog
          open={formOpen}
          onOpenChange={(v) => {
            setFormOpen(v);
            if (!v) setEditing(null);
          }}
          organizationId={orgId}
          workspaceId={workspaceId}
          meId={meId}
          currency={currency}
          people={people}
          existing={editing}
          onSaved={() => {
            setFormOpen(false);
            setEditing(null);
            invalidate();
          }}
        />
      ) : null}

      {settleOpen && orgId && workspaceId && meId ? (
        <SettleDialog
          open={settleOpen}
          onOpenChange={(v) => {
            setSettleOpen(v);
            if (!v) setSettleWith(null);
          }}
          organizationId={orgId}
          workspaceId={workspaceId}
          meId={meId}
          currency={currency}
          people={people}
          preset={settleWith}
          balances={balances}
          onSaved={() => {
            setSettleOpen(false);
            setSettleWith(null);
            invalidate();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(confirmExpense)}
        onOpenChange={(v) => !v && setConfirmExpense(null)}
        title="Delete this shared expense?"
        description="Everyone's balance will be recalculated without it."
        onConfirm={() => confirmExpense && removeExpense.mutate(confirmExpense)}
      />

      <ConfirmDialog
        open={Boolean(confirmPayment)}
        onOpenChange={(v) => !v && setConfirmPayment(null)}
        title="Delete this payment?"
        description="The balance between the two people goes back up by this amount."
        onConfirm={() => confirmPayment && removePayment.mutate(confirmPayment)}
      />
    </div>
  );
}

/* --------------------------------------------------------------- dialogs --- */

function ExpenseDialog({
  open,
  onOpenChange,
  organizationId,
  workspaceId,
  meId,
  currency,
  people,
  existing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  organizationId: string;
  workspaceId: string;
  meId: string;
  currency: string;
  people: Person[];
  existing: SharedExpenseRow | null;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(existing?.title ?? "");
  const [note, setNote] = useState(existing?.note ?? "");
  const [amount, setAmount] = useState(existing ? String(existing.amount) : "");
  const [date, setDate] = useState(existing?.date ?? isoDate(new Date()));
  const [paidBy, setPaidBy] = useState(existing?.paidByMembershipId ?? meId);
  const [method, setMethod] = useState<SplitMethod>(existing?.splitMethod ?? "equal");
  const [selected, setSelected] = useState<string[]>(
    existing ? existing.shares.map((s) => s.membershipId) : [meId],
  );
  const [custom, setCustom] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const s of existing?.shares ?? []) {
      map[s.membershipId] =
        existing?.splitMethod === "percent" ? String(s.percent ?? "") : String(s.amount);
    }
    return map;
  });

  const total = Number(amount) || 0;

  // Keep the custom inputs in step with who is selected.
  useEffect(() => {
    setCustom((prev) => {
      const next: Record<string, string> = {};
      for (const id of selected) next[id] = prev[id] ?? "";
      return next;
    });
  }, [selected]);

  const preview = useMemo(() => {
    if (method === "equal") {
      const parts = equalShares(total, selected.length);
      return selected.map((id, i) => ({ id, amount: parts[i] ?? 0, percent: null as number | null }));
    }
    if (method === "percent") {
      const percents = selected.map((id) => Number(custom[id]) || 0);
      const parts = percentShares(total, percents);
      return selected.map((id, i) => ({
        id,
        amount: parts[i] ?? 0,
        percent: percents[i] ?? 0,
      }));
    }
    return selected.map((id) => ({
      id,
      amount: round2(Number(custom[id]) || 0),
      percent: null as number | null,
    }));
  }, [method, selected, custom, total]);

  const sharesTotal = round2(preview.reduce((a, p) => a + p.amount, 0));
  const percentTotal = round2(
    selected.reduce((a, id) => a + (Number(custom[id]) || 0), 0),
  );

  let problem: string | null = null;
  if (!title.trim()) problem = "Give the expense a name";
  else if (total <= 0) problem = "Enter an amount greater than zero";
  else if (selected.length === 0) problem = "Choose at least one person";
  else if (method === "percent" && Math.abs(percentTotal - 100) > 0.01)
    problem = `Percentages add up to ${percentTotal}% — they must add up to 100%`;
  else if (Math.abs(sharesTotal - total) > 0.01)
    problem = `Shares add up to ${formatMoney(sharesTotal, currency)} — they must add up to ${formatMoney(total, currency)}`;

  const save = useMutation({
    mutationFn: () =>
      saveSharedExpense({
        id: existing?.id ?? null,
        organizationId,
        workspaceId,
        title: title.trim(),
        note: note.trim() || null,
        amount: round2(total),
        currency,
        date,
        paidByMembershipId: paidBy,
        splitMethod: method,
        shares: preview.map((p) => ({
          membershipId: p.id,
          amount: p.amount,
          percent: method === "percent" ? p.percent : null,
        })),
      }),
    onSuccess: () => {
      toast.success(existing ? "Expense updated" : "Expense added");
      onSaved();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{existing ? "Edit shared expense" : "Add shared expense"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="sw-title">Name</Label>
            <Input
              id="sw-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Team dinner"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sw-note">Note (optional)</Label>
            <Input id="sw-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sw-amount">Amount</Label>
              <Input
                id="sw-amount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sw-date">Date</Label>
              <Input
                id="sw-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Paid by</Label>
            <Select value={paidBy} onValueChange={setPaidBy}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {people.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                    {p.id === meId ? " (you)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Split between</Label>
            <div className="max-h-52 space-y-1 overflow-auto rounded border border-border p-2">
              {people.map((p) => {
                const on = selected.includes(p.id);
                const row = preview.find((x) => x.id === p.id);
                return (
                  <div key={p.id} className="flex items-center gap-2 py-1">
                    <Checkbox
                      id={`sw-p-${p.id}`}
                      checked={on}
                      onCheckedChange={() => toggle(p.id)}
                    />
                    <Label htmlFor={`sw-p-${p.id}`} className="flex-1 cursor-pointer font-normal">
                      {p.name}
                      {p.id === meId ? " (you)" : ""}
                    </Label>
                    {on && method !== "equal" ? (
                      <Input
                        className="h-8 w-28"
                        type="number"
                        min="0"
                        step="0.01"
                        aria-label={method === "percent" ? "Percentage" : "Amount"}
                        value={custom[p.id] ?? ""}
                        onChange={(e) =>
                          setCustom((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        placeholder={method === "percent" ? "%" : "0.00"}
                      />
                    ) : null}
                    {on ? (
                      <span className="num w-24 text-right text-xs text-muted-foreground">
                        {formatMoney(row?.amount ?? 0, currency)}
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>How to split</Label>
            <Select value={method} onValueChange={(v) => setMethod(v as SplitMethod)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="equal">Equally</SelectItem>
                <SelectItem value="amount">By amount</SelectItem>
                <SelectItem value="percent">By percentage</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {problem ? <p className="text-xs text-destructive">{problem}</p> : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={Boolean(problem) || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
            {existing ? "Save changes" : "Add expense"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SettleDialog({
  open,
  onOpenChange,
  organizationId,
  workspaceId,
  meId,
  currency,
  people,
  preset,
  balances,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  organizationId: string;
  workspaceId: string;
  meId: string;
  currency: string;
  people: Person[];
  preset: { id: string; amount: number } | null;
  balances: ReturnType<typeof computeBalances> | null;
  onSaved: () => void;
}) {
  const presetOwedToMe = preset
    ? Boolean(balances?.owedToMe.some((p) => p.membershipId === preset.id))
    : false;

  const [from, setFrom] = useState(preset && presetOwedToMe ? preset.id : meId);
  const [to, setTo] = useState(preset ? (presetOwedToMe ? meId : preset.id) : "");
  const [amount, setAmount] = useState(preset ? String(preset.amount) : "");
  const [date, setDate] = useState(isoDate(new Date()));
  const [note, setNote] = useState("");

  const value = Number(amount) || 0;
  let problem: string | null = null;
  if (!from || !to) problem = "Choose both people";
  else if (from === to) problem = "Choose two different people";
  else if (value <= 0) problem = "Enter an amount greater than zero";

  const save = useMutation({
    mutationFn: () =>
      createSettlement({
        organizationId,
        workspaceId,
        fromMembershipId: from,
        toMembershipId: to,
        amount: round2(value),
        date,
        note: note.trim() || null,
        createdByMembershipId: meId,
      }),
    onSuccess: () => {
      toast.success("Payment recorded");
      onSaved();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record a payment</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Who paid</Label>
            <Select value={from} onValueChange={setFrom}>
              <SelectTrigger>
                <SelectValue placeholder="Select a person" />
              </SelectTrigger>
              <SelectContent>
                {people.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                    {p.id === meId ? " (you)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Who received it</Label>
            <Select value={to} onValueChange={setTo}>
              <SelectTrigger>
                <SelectValue placeholder="Select a person" />
              </SelectTrigger>
              <SelectContent>
                {people.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                    {p.id === meId ? " (you)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sw-pay-amount">Amount ({currency})</Label>
              <Input
                id="sw-pay-amount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sw-pay-date">Date</Label>
              <Input
                id="sw-pay-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sw-pay-note">Note (optional)</Label>
            <Input id="sw-pay-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>

          {problem ? <p className="text-xs text-destructive">{problem}</p> : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={Boolean(problem) || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
            Record payment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function GuardedSplitwisePage() {
  return (
    <RequirePermission capability="splitwise.view">
      <SplitwisePage />
    </RequirePermission>
  );
}
