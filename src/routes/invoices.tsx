import { useMemo, useState } from "react";
import { RequirePermission } from "@/components/app/permission";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, format } from "date-fns";
import { AlertTriangle, Copy, Loader2, Plus, Printer, Trash2 } from "lucide-react";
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
import { useOrganization } from "@/lib/auth/organization-context";
import { openInvoicePrintView } from "@/lib/invoices/print";
import { fetchClients, type ClientRow } from "@/lib/clients/api";
import { fetchProjects, type ProjectRow } from "@/lib/projects/api";
import {
  createInvoice,
  deleteInvoice,
  deleteInvoiceItem,
  duplicateInvoice,
  fetchInvoiceDetail,
  fetchInvoices,
  setInvoiceStatus,
  updateInvoice,
  upsertInvoiceItem,
  addInvoicePayment,
  type InvoiceListRow,
  type InvoiceRow,
  type InvoiceStatus,
} from "@/lib/invoices/api";
import { formatMoney, isoDate } from "@/lib/format";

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
  const { activeOrganization, activeWorkspace, activeOrganizationMembership } = useOrganization();
  const queryClient = useQueryClient();
  const orgId = activeOrganization?.id ?? null;
  const workspaceId = activeWorkspace?.id ?? null;
  const currency = activeWorkspace?.currency ?? "USD";

  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<InvoiceRow | null>(null);
  const [statusFilter, setStatusFilter] = useState<InvoiceStatus | "overdue" | "all">("all");

  const query = useQuery({
    queryKey: ["invoices", orgId, workspaceId],
    queryFn: () => fetchInvoices(orgId!, workspaceId ?? "all"),
    enabled: Boolean(orgId),
  });

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ["invoices", orgId] });

  const duplicate = useMutation({
    mutationFn: (id: string) => duplicateInvoice(id, activeOrganizationMembership?.id ?? null),
    onSuccess: () => {
      toast.success("Invoice duplicated");
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteInvoice(id),
    onSuccess: () => {
      toast.success("Invoice deleted");
      invalidate();
      setConfirm(null);
    },
    onError: (e: Error) => {
      toast.error(e.message);
      setConfirm(null);
    },
  });

  const allRows = query.data ?? [];
  const rows = useMemo(
    () =>
      allRows.filter((r) => (statusFilter === "all" ? true : r.displayStatus === statusFilter)),
    [allRows, statusFilter],
  );

  const outstanding = rows
    .filter((r) => r.displayStatus !== "void")
    .reduce((a, r) => a + r.totals.due, 0);
  const overdue = rows
    .filter((r) => r.displayStatus === "overdue")
    .reduce((a, r) => a + r.totals.due, 0);
  const paid = rows.reduce((a, r) => a + r.totals.paid, 0);

  const current = allRows.find((r) => r.invoice.id === selected)?.invoice ?? null;

  return (
    <div>
      <PageHeader
        title="Invoices"
        actions={
          <Button
            size="sm"
            className="h-7 gap-1 text-xs"
            onClick={() => setCreateOpen(true)}
            disabled={!orgId || !workspaceId}
          >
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
            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}
            >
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
          {query.isLoading ? (
            <div className="flex items-center justify-center py-10 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
          ) : query.isError ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
              <AlertTriangle className="h-5 w-5" />
              <p className="text-xs">
                {(query.error as Error)?.message ?? "Couldn't load invoices."}
              </p>
              <Button size="sm" variant="outline" onClick={() => query.refetch()}>
                Retry
              </Button>
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              title="No invoices"
              description="Create one from uninvoiced time and expenses."
              action={
                <Button size="sm" className="gap-1" onClick={() => setCreateOpen(true)}>
                  <Plus className="h-3.5 w-3.5" /> Create from unbilled work
                </Button>
              }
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
                  {rows.map(({ invoice, displayStatus, totals }) => (
                    <tr
                      key={invoice.id}
                      className={`group cursor-pointer border-b border-border last:border-0 hover:bg-accent/50 ${
                        displayStatus === "overdue" ? "bg-destructive/5" : ""
                      }`}
                      onClick={() => setSelected(invoice.id)}
                    >
                      <td className="data-cell font-medium">{invoice.number}</td>
                      <td className="data-cell text-muted-foreground">
                        {invoice.clientName ?? "—"}
                      </td>
                      <td className="data-cell text-muted-foreground">
                        {format(new Date(`${invoice.issueDate}T12:00`), "MMM d, yyyy")}
                      </td>
                      <td className="data-cell text-muted-foreground">
                        {format(new Date(`${invoice.dueDate}T12:00`), "MMM d, yyyy")}
                      </td>
                      <td className="data-cell">
                        <StatusBadge tone={statusTone[displayStatus] ?? "neutral"}>
                          {displayStatus.replace("_", " ")}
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
                            disabled={duplicate.isPending}
                            onClick={() => duplicate.mutate(invoice.id)}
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
        organizationId={orgId}
        workspaceId={workspaceId}
        membershipId={activeOrganizationMembership?.id ?? null}
        currency={currency}
        onCreated={(id) => {
          invalidate();
          setSelected(id);
        }}
      />
      <InvoiceDetail
        invoiceId={selected}
        currency={currency}
        onClose={() => setSelected(null)}
        onChanged={invalidate}
      />
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(v) => !v && setConfirm(null)}
        title="Delete invoice?"
        description="Time entries and expenses on this invoice will be unlocked."
        onConfirm={() => {
          if (confirm) remove.mutate(confirm.id);
        }}
      />
    </div>
  );
}

function CreateInvoiceDialog({
  open,
  onOpenChange,
  organizationId,
  workspaceId,
  membershipId,
  currency,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  organizationId: string | null;
  workspaceId: string | null;
  membershipId: string | null;
  currency: string;
  onCreated: (id: string) => void;
}) {
  const [clientId, setClientId] = useState<string>("");
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [start, setStart] = useState(isoDate(addDays(new Date(), -30)));
  const [end, setEnd] = useState(isoDate(new Date()));
  const [includeTime, setIncludeTime] = useState(true);
  const [includeExpenses, setIncludeExpenses] = useState(true);
  const [groupBy, setGroupBy] = useState<"project" | "member" | "task" | "date" | "category">(
    "project",
  );

  const clientsQuery = useQuery({
    queryKey: ["clients", organizationId, workspaceId, "active-for-invoice"],
    queryFn: () =>
      fetchClients({ organizationId: organizationId!, workspaceId: workspaceId ?? "all", status: "active" }),
    enabled: open && Boolean(organizationId),
  });
  const clients = clientsQuery.data ?? [];
  const effectiveClientId = clientId || clients[0]?.id || "";

  const projectsQuery = useQuery({
    queryKey: ["projects", organizationId, workspaceId, effectiveClientId, "for-invoice"],
    queryFn: () =>
      fetchProjects({
        organizationId: organizationId!,
        membershipId,
        workspaceId: workspaceId!,
        clientId: effectiveClientId,
      }),
    enabled: open && Boolean(organizationId) && Boolean(workspaceId) && Boolean(effectiveClientId),
  });
  const clientProjects: ProjectRow[] = projectsQuery.data ?? [];

  const create = useMutation({
    mutationFn: () => {
      if (!organizationId || !workspaceId) throw new Error("Pick a workspace first");
      return createInvoice({
        organizationId,
        workspaceId,
        clientId: effectiveClientId,
        projectIds,
        periodStart: start,
        periodEnd: end,
        includeTime,
        includeExpenses,
        groupBy,
        createdByMembershipId: membershipId,
        currency,
      });
    },
    onSuccess: (id) => {
      toast.success("Invoice created");
      onOpenChange(false);
      setProjectIds([]);
      onCreated(id);
    },
    onError: (e: Error) => toast.error(e.message),
  });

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
                value={effectiveClientId}
                onValueChange={(v) => {
                  setClientId(v);
                  setProjectIds([]);
                }}
              >
                <SelectTrigger className="h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {clients.map((c: ClientRow) => (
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
            disabled={create.isPending}
            onClick={() => {
              if (!effectiveClientId) {
                toast.error("Add a client first, then invoice their projects");
                return;
              }
              if (projectIds.length === 0) {
                toast.error("Select at least one project");
                return;
              }
              create.mutate();
            }}
          >
            {create.isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function InvoiceDetail({
  invoiceId,
  currency,
  onClose,
  onChanged,
}: {
  invoiceId: string | null;
  currency: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const { activeOrganization } = useOrganization();
  const organizationName = activeOrganization?.name ?? "";
  const [payment, setPayment] = useState("");
  const [removeTarget, setRemoveTarget] = useState<{ id: string; description: string } | null>(null);

  const detailQuery = useQuery({
    queryKey: ["invoice-detail", invoiceId],
    queryFn: () => fetchInvoiceDetail(invoiceId!),
    enabled: Boolean(invoiceId),
  });

  const invalidateDetail = () => {
    void queryClient.invalidateQueries({ queryKey: ["invoice-detail", invoiceId] });
    onChanged();
  };

  const saveItem = useMutation({
    mutationFn: (item: { id?: string; description?: string; quantity?: number; rate?: number }) => {
      const detail = detailQuery.data;
      const existing = item.id ? detail?.items.find((i) => i.id === item.id) : undefined;
      return upsertInvoiceItem(invoiceId!, {
        ...(item.id ? { id: item.id } : {}),
        description: item.description ?? existing?.description ?? "New line item",
        quantity: item.quantity ?? existing?.quantity ?? 1,
        rate: item.rate ?? existing?.rate ?? 0,
      });
    },
    onSuccess: invalidateDetail,
    onError: (e: Error) => toast.error(e.message),
  });

  const removeItem = useMutation({
    mutationFn: (itemId: string) => deleteInvoiceItem(itemId),
    onSuccess: invalidateDetail,
    onError: (e: Error) => toast.error(e.message),
  });

  const patchInvoice = useMutation({
    mutationFn: (patch: Parameters<typeof updateInvoice>[1]) => updateInvoice(invoiceId!, patch),
    onSuccess: invalidateDetail,
    onError: (e: Error) => toast.error(e.message),
  });

  const changeStatus = useMutation({
    mutationFn: (status: InvoiceStatus) => setInvoiceStatus(invoiceId!, status),
    onSuccess: (_d, status) => {
      toast.success(status === "void" ? "Invoice voided — work unlocked" : "Invoice marked as sent");
      invalidateDetail();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const recordPayment = useMutation({
    mutationFn: (amount: number) =>
      addInvoicePayment(
        invoiceId!,
        { amount, date: isoDate(new Date()), note: "Manual payment" },
        detailQuery.data!.invoice.status,
      ),
    onSuccess: () => {
      toast.success("Payment recorded");
      setPayment("");
      invalidateDetail();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!invoiceId) return null;

  const detail = detailQuery.data;
  const invoice = detail?.invoice;
  const items = detail?.items ?? [];
  const payments = detail?.payments ?? [];

  const subtotal = items.reduce((a, i) => a + i.quantity * i.rate, 0);
  const discount = invoice ? subtotal * (invoice.discountRate / 100) : 0;
  const taxed = subtotal - discount;
  const tax = invoice ? taxed * (invoice.taxRate / 100) : 0;
  const total = taxed + tax;
  const paid = payments.reduce((a, p) => a + p.amount, 0);
  const due = Math.max(0, total - paid);
  const status =
    invoice && (invoice.status === "draft" || invoice.status === "void" || invoice.status === "paid")
      ? invoice.status
      : due <= 0.01
        ? "paid"
        : paid > 0
          ? "partially_paid"
          : invoice && new Date(`${invoice.dueDate}T12:00:00`) < new Date()
            ? "overdue"
            : "sent";

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-[720px]">
        {detailQuery.isLoading || !invoice ? (
          <div className="flex items-center justify-center py-16 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : detailQuery.isError ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center text-muted-foreground">
            <AlertTriangle className="h-5 w-5" />
            <p className="text-xs">
              {(detailQuery.error as Error)?.message ?? "Couldn't load this invoice."}
            </p>
          </div>
        ) : (
          <>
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
                <KeyValue label="Client" value={invoice.clientName ?? "—"} />
                <KeyValue label="Issued" value={invoice.issueDate} />
                <KeyValue label="Due" value={invoice.dueDate} />
                <KeyValue label="Balance" value={formatMoney(due, currency)} />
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
                      saveItem.mutate({ description: "New line item", quantity: 1, rate: 0 })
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
                    {items.map((item) => (
                      <tr key={item.id} className="border-b border-border last:border-0">
                        <td className="data-cell">
                          <Input
                            className="h-7 border-transparent px-1 text-[13px] hover:border-border"
                            defaultValue={item.description}
                            onBlur={(e) =>
                              saveItem.mutate({ id: item.id, description: e.target.value })
                            }
                          />
                        </td>
                        <td className="data-cell">
                          <Input
                            className="num h-7 border-transparent px-1 text-right text-[13px] hover:border-border"
                            defaultValue={item.quantity}
                            onBlur={(e) =>
                              saveItem.mutate({ id: item.id, quantity: Number(e.target.value) || 0 })
                            }
                          />
                        </td>
                        <td className="data-cell">
                          <Input
                            className="num h-7 border-transparent px-1 text-right text-[13px] hover:border-border"
                            defaultValue={item.rate}
                            onBlur={(e) =>
                              saveItem.mutate({ id: item.id, rate: Number(e.target.value) || 0 })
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
                            disabled={removeItem.isPending}
                            aria-label={`Delete line item: ${item.description}`}
                            onClick={() => setRemoveTarget(item)}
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
                        onBlur={(e) => patchInvoice.mutate({ taxRate: Number(e.target.value) || 0 })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Discount %</Label>
                      <Input
                        className="h-8"
                        defaultValue={invoice.discountRate}
                        onBlur={(e) =>
                          patchInvoice.mutate({ discountRate: Number(e.target.value) || 0 })
                        }
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Notes</Label>
                    <Textarea
                      className="min-h-[64px] text-[13px]"
                      defaultValue={invoice.notes}
                      onBlur={(e) => patchInvoice.mutate({ notes: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-1 rounded-md border border-border p-3 text-[13px]">
                  <Row label="Subtotal" value={formatMoney(subtotal, currency)} />
                  <Row label="Discount" value={`-${formatMoney(discount, currency)}`} />
                  <Row label="Tax" value={formatMoney(tax, currency)} />
                  <div className="my-1 border-t border-border" />
                  <Row label="Total" value={formatMoney(total, currency)} strong />
                  <Row label="Paid" value={formatMoney(paid, currency)} />
                  <Row label="Balance due" value={formatMoney(due, currency)} strong />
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
                    disabled={recordPayment.isPending}
                    onClick={() => {
                      const amount = Number(payment);
                      if (!amount) {
                        toast.error("Enter an amount");
                        return;
                      }
                      recordPayment.mutate(amount);
                    }}
                  >
                    Record payment
                  </Button>
                </div>
              </div>
            </div>

            <DialogFooter className="flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                className="gap-1"
                onClick={() => {
                  const ok = openInvoicePrintView({
                    invoice,
                    items,
                    payments,
                    currency,
                    organizationName,
                  });
                  if (!ok) toast.error("Allow pop-ups to print this invoice");
                }}
              >
                <Printer className="h-3.5 w-3.5" /> Print / PDF
              </Button>
              {invoice.status === "draft" ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => changeStatus.mutate("sent")}
                  disabled={changeStatus.isPending}
                >
                  Mark as sent
                </Button>
              ) : null}
              {invoice.status !== "void" ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => changeStatus.mutate("void")}
                  disabled={changeStatus.isPending}
                >
                  Void
                </Button>
              ) : null}
              <Button size="sm" onClick={onClose}>
                Done
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
      <ConfirmDialog open={!!removeTarget} onOpenChange={(open) => { if (!open) setRemoveTarget(null); }} title="Delete invoice line item?"
        description={`“${removeTarget?.description ?? "This item"}” will be removed and the invoice total will change.`}
        destructive confirmLabel="Delete line item" pending={removeItem.isPending}
        onConfirm={() => { if (removeTarget && !removeItem.isPending) removeItem.mutate(removeTarget.id); }} />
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
