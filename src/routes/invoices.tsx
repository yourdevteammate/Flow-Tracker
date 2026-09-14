import { useMemo, useState } from "react";
import { RequirePermission } from "@/components/app/permission";
import { createFileRoute } from "@tanstack/react-router";
import { addDays, format } from "date-fns";
import { Copy, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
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
import { useWorkspace } from "@/components/app/workspace";
import {
  addPayment,
  createInvoice,
  deleteInvoice,
  deleteInvoiceItem,
  duplicateInvoice,
  saveInvoiceItem,
  updateInvoice,
  voidInvoice,
} from "@/lib/data/actions";
import { invoiceDisplayStatus, invoiceTotals } from "@/lib/calc";
import { formatMoney, isoDate } from "@/lib/format";
import type { Invoice } from "@/lib/data/types";

export const Route = createFileRoute("/invoices")({
  head: () => ({
    meta: [
      { title: "Invoices — bill tracked time and expenses" },
      {
        name: "description",
        content:
          "Generate invoices from uninvoiced time and expenses, track payments, and see what is overdue.",
      },
      { property: "og:title", content: "Invoices — bill tracked time and expenses" },
      {
        property: "og:description",
        content: "Generate invoices from uninvoiced work and track payments and overdue balances.",
      },
    ],
  }),
  component: GuardedInvoicesPage,
});

const statusTone: Record<string, "neutral" | "primary" | "success" | "warning" | "danger"> = {
  draft: "neutral",
  sent: "primary",
  partially_paid: "warning",
  paid: "success",
  overdue: "danger",
  void: "neutral",
};

function InvoicesPage() {
  const { db, currency, me } = useWorkspace();
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Invoice | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");

  const rows = useMemo(() => {
    return db.invoices
      .map((i) => ({
        invoice: i,
        status: invoiceDisplayStatus(db, i),
        totals: invoiceTotals(db, i),
      }))
      .filter((r) => (statusFilter === "all" ? true : r.status === statusFilter))
      .sort((a, b) => b.invoice.issueDate.localeCompare(a.invoice.issueDate));
  }, [db, statusFilter]);

  const outstanding = rows.filter((r) => r.status !== "void").reduce((a, r) => a + r.totals.due, 0);
  const overdue = rows.filter((r) => r.status === "overdue").reduce((a, r) => a + r.totals.due, 0);
  const paid = rows.reduce((a, r) => a + r.totals.paid, 0);

  const current = db.invoices.find((i) => i.id === selected) ?? null;

  return (
    <div>
      <PageHeader
        title="Invoices"
        subtitle="Turn billable work into money owed — and money received."
        actions={
          <Button size="sm" className="h-7 gap-1 text-xs" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> New invoice
          </Button>
        }
      />

      <div className="space-y-3 p-4">
        <Panel bodyClassName="flex flex-wrap gap-6 p-3">
          <KeyValue label="Outstanding" value={formatMoney(outstanding, currency)} />
          <KeyValue label="Overdue" value={formatMoney(overdue, currency)} />
          <KeyValue label="Collected" value={formatMoney(paid, currency)} />
          <KeyValue label="Invoices" value={String(rows.length)} />
        </Panel>

        <Panel
          title="All invoices"
          bodyClassName="p-0"
          actions={
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-6 w-[140px] text-[11px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["all", "draft", "sent", "partially_paid", "paid", "overdue", "void"].map((s) => (
                  <SelectItem key={s} value={s}>
                    {s.replace("_", " ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
        >
          {rows.length === 0 ? (
            <EmptyState
              title="No invoices"
              description="Create one from uninvoiced time and expenses."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-[13px]">
                <thead>
                  <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                    <th className="data-cell text-left font-medium">Number</th>
                    <th className="data-cell text-left font-medium">Client</th>
                    <th className="data-cell text-left font-medium">Issued</th>
                    <th className="data-cell text-left font-medium">Due</th>
                    <th className="data-cell text-left font-medium">Status</th>
                    <th className="data-cell text-right font-medium">Total</th>
                    <th className="data-cell text-right font-medium">Balance</th>
                    <th className="data-cell" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ invoice, status, totals }) => (
                    <tr
                      key={invoice.id}
                      className="group cursor-pointer border-b border-border last:border-0 hover:bg-accent/50"
                      onClick={() => setSelected(invoice.id)}
                    >
                      <td className="data-cell font-medium">{invoice.number}</td>
                      <td className="data-cell text-muted-foreground">
                        {db.clients.find((c) => c.id === invoice.clientId)?.name ?? "—"}
                      </td>
                      <td className="data-cell text-muted-foreground">
                        {format(new Date(`${invoice.issueDate}T12:00`), "MMM d, yyyy")}
                      </td>
                      <td className="data-cell text-muted-foreground">
                        {format(new Date(`${invoice.dueDate}T12:00`), "MMM d, yyyy")}
                      </td>
                      <td className="data-cell">
                        <StatusBadge tone={statusTone[status] ?? "neutral"}>
                          {status.replace("_", " ")}
                        </StatusBadge>
                      </td>
                      <td className="data-cell num text-right">
                        {formatMoney(totals.total, currency)}
                      </td>
                      <td className="data-cell num text-right font-medium">
                        {formatMoney(totals.due, currency)}
                      </td>
                      <td
                        className="data-cell w-[70px] text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex justify-end gap-0.5 opacity-0 group-hover:opacity-100">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-6 w-6"
                            onClick={() => {
                              duplicateInvoice(invoice.id);
                              toast.success("Invoice duplicated");
                            }}
                          >
                            <Copy className="h-3 w-3" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-6 w-6"
                            onClick={() => setConfirm(invoice)}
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

      <CreateInvoiceDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        actorId={me.id}
        onCreated={setSelected}
      />
      <InvoiceDetail invoice={current} onClose={() => setSelected(null)} />
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(v) => !v && setConfirm(null)}
        title="Delete invoice?"
        description="Time entries and expenses on this invoice will be unlocked."
        onConfirm={() => {
          if (confirm) deleteInvoice(confirm.id);
          setConfirm(null);
          toast.success("Invoice deleted");
        }}
      />
    </div>
  );
}

function CreateInvoiceDialog({
  open,
  onOpenChange,
  actorId,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  actorId: string;
  onCreated: (id: string) => void;
}) {
  const { db } = useWorkspace();
  const [clientId, setClientId] = useState(db.clients[0]?.id ?? "");
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [start, setStart] = useState(isoDate(addDays(new Date(), -30)));
  const [end, setEnd] = useState(isoDate(new Date()));
  const [includeTime, setIncludeTime] = useState(true);
  const [includeExpenses, setIncludeExpenses] = useState(true);
  const [groupBy, setGroupBy] = useState<"project" | "member" | "task" | "date" | "category">(
    "project",
  );

  const clientProjects = db.projects.filter((p) => p.clientId === clientId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Create invoice</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Client</Label>
              <Select
                value={clientId}
                onValueChange={(v) => {
                  setClientId(v);
                  setProjectIds([]);
                }}
              >
                <SelectTrigger className="h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {db.clients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Group items by</Label>
              <Select value={groupBy} onValueChange={(v) => setGroupBy(v as typeof groupBy)}>
                <SelectTrigger className="h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["project", "member", "task", "date", "category"].map((g) => (
                    <SelectItem key={g} value={g}>
                      {g}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Period start</Label>
              <Input
                type="date"
                className="h-8"
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Period end</Label>
              <Input
                type="date"
                className="h-8"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Projects</Label>
            <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-border p-2">
              {clientProjects.length === 0 ? (
                <p className="text-xs text-muted-foreground">This client has no projects.</p>
              ) : (
                clientProjects.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-xs">
                    <Checkbox
                      checked={projectIds.includes(p.id)}
                      onCheckedChange={(v) =>
                        setProjectIds((prev) =>
                          v ? [...prev, p.id] : prev.filter((x) => x !== p.id),
                        )
                      }
                    />
                    {p.name}
                  </label>
                ))
              )}
            </div>
          </div>

          <div className="flex gap-4">
            <label className="flex items-center gap-2 text-xs">
              <Checkbox checked={includeTime} onCheckedChange={(v) => setIncludeTime(!!v)} />{" "}
              Include time
            </label>
            <label className="flex items-center gap-2 text-xs">
              <Checkbox
                checked={includeExpenses}
                onCheckedChange={(v) => setIncludeExpenses(!!v)}
              />{" "}
              Include expenses
            </label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={() => {
              if (!clientId) {
                toast.error("Add a client first, then invoice their projects");
                return;
              }
              if (projectIds.length === 0) {
                toast.error("Select at least one project");
                return;
              }
              const id = createInvoice(
                {
                  clientId,
                  projectIds,
                  periodStart: start,
                  periodEnd: end,
                  includeTime,
                  includeExpenses,
                  groupBy,
                },
                actorId,
              );
              toast.success("Invoice created — time entries locked");
              onOpenChange(false);
              onCreated(id);
            }}
          >
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function InvoiceDetail({ invoice, onClose }: { invoice: Invoice | null; onClose: () => void }) {
  const { db, currency } = useWorkspace();
  const [payment, setPayment] = useState("");

  if (!invoice) return null;
  const totals = invoiceTotals(db, invoice);
  const status = invoiceDisplayStatus(db, invoice);
  const payments = db.invoicePayments.filter((p) => p.invoiceId === invoice.id);

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-[720px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {invoice.number}
            <StatusBadge tone={statusTone[status] ?? "neutral"}>
              {status.replace("_", " ")}
            </StatusBadge>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-wrap gap-6 rounded-md border border-border p-3">
            <KeyValue
              label="Client"
              value={db.clients.find((c) => c.id === invoice.clientId)?.name ?? "—"}
            />
            <KeyValue label="Issued" value={invoice.issueDate} />
            <KeyValue label="Due" value={invoice.dueDate} />
            <KeyValue label="Balance" value={formatMoney(totals.due, currency)} />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Line items
              </h3>
              <Button
                size="sm"
                variant="outline"
                className="h-6 gap-1 text-[11px]"
                onClick={() =>
                  saveInvoiceItem(invoice.id, {
                    description: "New line item",
                    quantity: 1,
                    rate: 0,
                  })
                }
              >
                <Plus className="h-3 w-3" /> Add line
              </Button>
            </div>
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-border text-[11px] text-muted-foreground uppercase">
                  <th className="data-cell text-left font-medium">Description</th>
                  <th className="data-cell w-[90px] text-right font-medium">Qty</th>
                  <th className="data-cell w-[110px] text-right font-medium">Rate</th>
                  <th className="data-cell w-[110px] text-right font-medium">Amount</th>
                  <th className="data-cell w-[40px]" />
                </tr>
              </thead>
              <tbody>
                {totals.items.map((item) => (
                  <tr key={item.id} className="border-b border-border last:border-0">
                    <td className="data-cell">
                      <Input
                        className="h-7 border-transparent px-1 text-[13px] hover:border-border"
                        defaultValue={item.description}
                        onBlur={(e) =>
                          saveInvoiceItem(invoice.id, { id: item.id, description: e.target.value })
                        }
                      />
                    </td>
                    <td className="data-cell">
                      <Input
                        className="num h-7 border-transparent px-1 text-right text-[13px] hover:border-border"
                        defaultValue={item.quantity}
                        onBlur={(e) =>
                          saveInvoiceItem(invoice.id, {
                            id: item.id,
                            quantity: Number(e.target.value) || 0,
                          })
                        }
                      />
                    </td>
                    <td className="data-cell">
                      <Input
                        className="num h-7 border-transparent px-1 text-right text-[13px] hover:border-border"
                        defaultValue={item.rate}
                        onBlur={(e) =>
                          saveInvoiceItem(invoice.id, {
                            id: item.id,
                            rate: Number(e.target.value) || 0,
                          })
                        }
                      />
                    </td>
                    <td className="data-cell num text-right font-medium">
                      {formatMoney(item.quantity * item.rate, currency)}
                    </td>
                    <td className="data-cell text-right">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-6 w-6"
                        onClick={() => deleteInvoiceItem(item.id)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label className="text-xs">Tax %</Label>
                  <Input
                    className="h-8"
                    defaultValue={invoice.taxRate}
                    onBlur={(e) =>
                      updateInvoice(invoice.id, { taxRate: Number(e.target.value) || 0 })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Discount %</Label>
                  <Input
                    className="h-8"
                    defaultValue={invoice.discountRate}
                    onBlur={(e) =>
                      updateInvoice(invoice.id, { discountRate: Number(e.target.value) || 0 })
                    }
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Notes</Label>
                <Textarea
                  className="min-h-[64px] text-[13px]"
                  defaultValue={invoice.notes}
                  onBlur={(e) => updateInvoice(invoice.id, { notes: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-1 rounded-md border border-border p-3 text-[13px]">
              <Row label="Subtotal" value={formatMoney(totals.subtotal, currency)} />
              <Row label="Discount" value={`-${formatMoney(totals.discount, currency)}`} />
              <Row label="Tax" value={formatMoney(totals.tax, currency)} />
              <div className="my-1 border-t border-border" />
              <Row label="Total" value={formatMoney(totals.total, currency)} strong />
              <Row label="Paid" value={formatMoney(totals.paid, currency)} />
              <Row label="Balance due" value={formatMoney(totals.due, currency)} strong />
            </div>
          </div>

          <div>
            <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Payments
            </h3>
            <div className="space-y-1">
              {payments.map((p) => (
                <div key={p.id} className="flex justify-between text-[13px]">
                  <span className="text-muted-foreground">
                    {p.date} · {p.note || "Payment"}
                  </span>
                  <span className="num font-medium">{formatMoney(p.amount, currency)}</span>
                </div>
              ))}
              {payments.length === 0 ? (
                <p className="text-xs text-muted-foreground">No payments recorded.</p>
              ) : null}
            </div>
            <div className="mt-2 flex gap-2">
              <Input
                className="h-8 w-32"
                placeholder="Amount"
                value={payment}
                onChange={(e) => setPayment(e.target.value)}
              />
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const amount = Number(payment);
                  if (!amount) {
                    toast.error("Enter an amount");
                    return;
                  }
                  addPayment(invoice.id, amount, isoDate(new Date()), "Manual payment");
                  setPayment("");
                  toast.success("Payment recorded");
                }}
              >
                Record payment
              </Button>
            </div>
          </div>
        </div>

        <DialogFooter className="flex-wrap gap-2">
          {invoice.status === "draft" ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                updateInvoice(invoice.id, { status: "sent" });
                toast.success("Invoice marked as sent");
              }}
            >
              Mark as sent
            </Button>
          ) : null}
          {invoice.status !== "void" ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                voidInvoice(invoice.id);
                toast.success("Invoice voided — work unlocked");
              }}
            >
              Void
            </Button>
          ) : null}
          <Button size="sm" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className={strong ? "num font-semibold" : "num"}>{value}</span>
    </div>
  );
}

function GuardedInvoicesPage() {
  return (
    <RequirePermission capability="invoices.view">
      <InvoicesPage />
    </RequirePermission>
  );
}
