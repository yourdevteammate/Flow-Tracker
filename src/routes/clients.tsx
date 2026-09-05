import { useState } from "react";
import { RequirePermission } from "@/components/app/permission";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ConfirmDialog,
  EmptyState,
  KeyValue,
  PageHeader,
  Panel,
  StatusBadge,
} from "@/components/app/common";
import { useWorkspace } from "@/components/app/workspace";
import { createClient, deleteClient, updateClient } from "@/lib/data/actions";
import { clientStats } from "@/lib/calc";
import { formatDuration, formatMoney } from "@/lib/format";
import type { Client } from "@/lib/data/types";

export const Route = createFileRoute("/clients")({
  head: () => ({
    meta: [
      { title: "Clients — projects, hours and billing" },
      {
        name: "description",
        content:
          "Client directory with tracked hours, billable amounts, invoicing details and budgets.",
      },
      { property: "og:title", content: "Clients — projects, hours and billing" },
      {
        property: "og:description",
        content: "Client directory with tracked hours, billable amounts and invoicing details.",
      },
    ],
  }),
  component: GuardedClientsPage,
});

function ClientsPage() {
  const { db, currency, perms } = useWorkspace();
  const [editing, setEditing] = useState<Client | null>(null);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<Client | null>(null);
  const [selected, setSelected] = useState<string | null>(db.clients[0]?.id ?? null);

  const client = db.clients.find((c) => c.id === selected) ?? null;
  const stats = client ? clientStats(db, client.id) : null;

  return (
    <div>
      <PageHeader
        title="Clients"
        subtitle="Who you bill, what they owe, and how their projects are performing."
        actions={
          perms.canManageProjects ? (
            <Button
              size="sm"
              className="h-7 gap-1 text-xs"
              onClick={() => {
                setEditing(null);
                setOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" /> New client
            </Button>
          ) : null
        }
      />

      <div className="grid gap-4 p-4 lg:grid-cols-[minmax(280px,360px)_1fr]">
        <Panel title="All clients" bodyClassName="p-0">
          {db.clients.length === 0 ? (
            <EmptyState
              title="No clients yet"
              description="Add a client to group projects and invoices."
            />
          ) : (
            <ul className="divide-y divide-border">
              {db.clients.map((c) => {
                const s = clientStats(db, c.id);
                return (
                  <li key={c.id}>
                    <button
                      onClick={() => setSelected(c.id)}
                      className={`flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-accent/60 ${
                        selected === c.id ? "bg-primary-soft" : ""
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 truncate text-[13px] font-medium">
                          {c.name}
                          {c.favorite ? (
                            <Star className="h-3 w-3 fill-warning text-warning" />
                          ) : null}
                          {c.archived ? <StatusBadge tone="neutral">Archived</StatusBadge> : null}
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {s.projects.length} projects · {formatDuration(s.seconds)}
                        </div>
                      </div>
                      {perms.canSeeFinancials ? (
                        <span className="num text-xs">
                          {formatMoney(s.revenue, currency, true)}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        {client && stats ? (
          <div className="space-y-3">
            <Panel
              title={client.name}
              bodyClassName="grid grid-cols-2 gap-4 p-3 md:grid-cols-4"
              actions={
                perms.canManageProjects ? (
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => updateClient(client.id, { favorite: !client.favorite })}
                    >
                      {client.favorite ? "Unfavorite" : "Favorite"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => {
                        setEditing(client);
                        setOpen(true);
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[11px] text-destructive"
                      onClick={() => setConfirm(client)}
                    >
                      Delete
                    </Button>
                  </div>
                ) : null
              }
            >
              <KeyValue label="Tracked" value={formatDuration(stats.seconds)} />
              <KeyValue label="Billable" value={formatDuration(stats.billableSeconds)} />
              {perms.canSeeFinancials ? (
                <>
                  <KeyValue label="Amount" value={formatMoney(stats.revenue, currency)} />
                  <KeyValue label="Uninvoiced" value={formatMoney(stats.uninvoiced, currency)} />
                </>
              ) : null}
            </Panel>

            <Panel title="Contact & invoicing" bodyClassName="grid gap-3 p-3 md:grid-cols-2">
              <KeyValue label="Company" value={client.company || "—"} />
              <KeyValue label="Email" value={client.email || "—"} />
              <KeyValue label="Address" value={client.address || "—"} />
              <KeyValue label="Tax number" value={client.taxNumber || "—"} />
              <KeyValue label="Default discount" value={`${client.defaultDiscount}%`} />
              <KeyValue label="Default tax" value={`${client.defaultTax}%`} />
            </Panel>

            <Panel title="Projects" bodyClassName="p-0">
              <ul className="divide-y divide-border">
                {db.projects
                  .filter((p) => p.clientId === client.id)
                  .map((p) => (
                    <li key={p.id} className="flex items-center gap-2 px-3 py-2 text-[13px]">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} />
                      <Link
                        to="/projects/$id"
                        params={{ id: p.id }}
                        className="flex-1 truncate hover:underline"
                      >
                        {p.name}
                      </Link>
                      {p.archived ? <StatusBadge tone="neutral">Archived</StatusBadge> : null}
                    </li>
                  ))}
              </ul>
            </Panel>

            {client.notes ? (
              <Panel title="Notes" bodyClassName="p-3 text-[13px] whitespace-pre-wrap">
                {client.notes}
              </Panel>
            ) : null}
          </div>
        ) : (
          <Panel>
            <EmptyState
              title="Select a client"
              description="Pick a client to see their projects and billing."
            />
          </Panel>
        )}
      </div>

      <ClientDialog open={open} onOpenChange={setOpen} client={editing} />
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(v) => !v && setConfirm(null)}
        title="Delete client?"
        description="Projects stay but become internal."
        onConfirm={() => {
          if (confirm) deleteClient(confirm.id);
          setConfirm(null);
          setSelected(null);
          toast.success("Client deleted");
        }}
      />
    </div>
  );
}

function ClientDialog({
  open,
  onOpenChange,
  client,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  client: Client | null;
}) {
  const [form, setForm] = useState({
    name: "",
    company: "",
    email: "",
    address: "",
    taxNumber: "",
    defaultDiscount: "0",
    defaultTax: "0",
    notes: "",
  });

  const key = `${client?.id ?? "new"}-${open}`;

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (v && client) {
          setForm({
            name: client.name,
            company: client.company,
            email: client.email,
            address: client.address,
            taxNumber: client.taxNumber,
            defaultDiscount: String(client.defaultDiscount),
            defaultTax: String(client.defaultTax),
            notes: client.notes,
          });
        }
        onOpenChange(v);
      }}
    >
      <DialogContent className="sm:max-w-[480px]" key={key}>
        <DialogHeader>
          <DialogTitle>{client ? "Edit client" : "New client"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} />
          <Field
            label="Company"
            value={form.company}
            onChange={(v) => setForm({ ...form, company: v })}
          />
          <Field
            label="Email"
            value={form.email}
            onChange={(v) => setForm({ ...form, email: v })}
          />
          <Field
            label="Tax number"
            value={form.taxNumber}
            onChange={(v) => setForm({ ...form, taxNumber: v })}
          />
          <Field
            label="Address"
            value={form.address}
            onChange={(v) => setForm({ ...form, address: v })}
          />
          <div className="grid grid-cols-2 gap-2">
            <Field
              label="Discount %"
              value={form.defaultDiscount}
              onChange={(v) => setForm({ ...form, defaultDiscount: v })}
            />
            <Field
              label="Tax %"
              value={form.defaultTax}
              onChange={(v) => setForm({ ...form, defaultTax: v })}
            />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label className="text-xs">Notes</Label>
            <Textarea
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={() => {
              if (!form.name.trim()) {
                toast.error("Client name is required");
                return;
              }
              const payload = {
                name: form.name.trim(),
                company: form.company,
                email: form.email,
                address: form.address,
                taxNumber: form.taxNumber,
                notes: form.notes,
                defaultDiscount: Number(form.defaultDiscount) || 0,
                defaultTax: Number(form.defaultTax) || 0,
              };
              if (client) updateClient(client.id, payload);
              else createClient(payload);
              toast.success(client ? "Client updated" : "Client created");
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

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <Input className="h-8" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function GuardedClientsPage() {
  return (
    <RequirePermission capability="clients.manage">
      <ClientsPage />
    </RequirePermission>
  );
}
