import { useEffect, useState } from "react";
import { FiltersMenu } from "@/components/app/filters-menu";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Loader2, Plus, Search } from "lucide-react";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MimasIdField } from "@/components/app/project-updates";
import { ConfirmDialog, EmptyState, PageHeader, Panel, StatusBadge } from "@/components/app/common";
import { RequirePermission } from "@/components/app/permission";
import { useOrganization } from "@/lib/auth/organization-context";
import { usePermissions } from "@/lib/permissions";
import {
  createClient,
  fetchClients,
  setClientStatus,
  updateClient,
  type ClientRow,
  type ClientStatus,
} from "@/lib/clients/api";

export const Route = createFileRoute("/clients/")({
  head: () => ({
    meta: [
      { title: "Clients — companies, contacts and projects" },
      {
        name: "description",
        content:
          "Client directory for your organization: contact details, workspaces and the projects each client owns.",
      },
      { property: "og:title", content: "Clients — companies, contacts and projects" },
      {
        property: "og:description",
        content: "Client directory with contact details and the projects each client owns.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: GuardedClientsPage,
});

function GuardedClientsPage() {
  return (
    <RequirePermission
      capability="clients.manage"
      message="Clients are available to managers and administrators."
    >
      <ClientsPage />
    </RequirePermission>
  );
}

function ClientsPage() {
  const perms = usePermissions();
  const queryClient = useQueryClient();
  const { activeOrganization, activeWorkspace, workspaces } = useOrganization();
  const orgId = activeOrganization?.id ?? null;

  const [search, setSearch] = useState("");
  // Clients belong to a workspace, so the list follows the active workspace.
  const [workspaceId, setWorkspaceId] = useState<string>(activeWorkspace?.id ?? "all");
  useEffect(() => {
    if (activeWorkspace?.id) setWorkspaceId(activeWorkspace.id);
  }, [activeWorkspace?.id]);
  const [status, setStatus] = useState<ClientStatus | "all">("active");
  const [editing, setEditing] = useState<ClientRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<ClientRow | null>(null);

  const query = useQuery({
    queryKey: ["clients", orgId, workspaceId, status, search],
    queryFn: () => fetchClients({ organizationId: orgId!, workspaceId, status, search }),
    enabled: Boolean(orgId),
  });

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ["clients", orgId] });

  const archive = useMutation({
    mutationFn: ({ id, next }: { id: string; next: ClientStatus }) => setClientStatus(id, next),
    onSuccess: (_d, v) => {
      toast.success(v.next === "archived" ? "Client archived" : "Client restored");
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = query.data ?? [];

  return (
    <div>
      <PageHeader
        title="Clients"
        actions={
          perms.canManageClients ? (
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus className="mr-1 h-3.5 w-3.5" /> New client
            </Button>
          ) : null
        }
      />
      <div className="p-4">
        <Panel
          title={rows.length ? `${rows.length} clients` : "Clients"}
          bodyClassName="p-0"
        >
          <div className="flex flex-wrap items-center gap-2 border-b border-border p-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="absolute top-2 left-2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search clients"
                className="h-8 pl-7 text-[13px]"
              />
            </div>
            <FiltersMenu
              activeCount={Number(workspaceId !== "all") + Number(status !== "active")}
              onReset={() => {
                setWorkspaceId("all");
                setStatus("active");
              }}
            >
            <Select value={workspaceId} onValueChange={setWorkspaceId}>
              <SelectTrigger className="h-8 w-[170px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All workspaces</SelectItem>
                {workspaces.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={(v) => setStatus(v as ClientStatus | "all")}>
              <SelectTrigger className="h-8 w-[140px] text-[12px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="archived">Archived</SelectItem>
                <SelectItem value="all">All</SelectItem>
              </SelectContent>
            </Select>
            </FiltersMenu>
          </div>

          {query.isLoading ? (
            <div className="flex items-center justify-center py-10 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              title="No clients yet"
              description="Add the companies you work for so projects and invoices can reference them."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] text-[13px]">
                <thead>
                  <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                    <th className="data-cell text-left font-medium">Client</th>
                    <th className="data-cell text-left font-medium">Company</th>
                    <th className="data-cell text-left font-medium">Email</th>
                    <th className="data-cell text-left font-medium">Phone</th>
                    <th className="data-cell text-left font-medium">Workspace</th>
                    <th className="data-cell text-left font-medium">Status</th>
                    <th className="data-cell" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id} className="border-b border-border last:border-0">
                      <td className="data-cell font-medium">
                        <Link to="/clients/$id" params={{ id: c.id }} className="hover:underline">
                          {c.name}
                        </Link>
                      </td>
                      <td className="data-cell text-muted-foreground">{c.companyName ?? "—"}</td>
                      <td className="data-cell text-muted-foreground">{c.email ?? "—"}</td>
                      <td className="data-cell text-muted-foreground">{c.phone ?? "—"}</td>
                      <td className="data-cell text-muted-foreground">
                        {workspaces.find((w) => w.id === c.workspaceId)?.name ?? "—"}
                      </td>
                      <td className="data-cell">
                        <StatusBadge tone={c.status === "active" ? "success" : "neutral"}>
                          {c.status === "active" ? "Active" : "Archived"}
                        </StatusBadge>
                      </td>
                      <td className="data-cell text-right whitespace-nowrap">
                        {perms.canManageClients ? (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7"
                              onClick={() => setEditing(c)}
                            >
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7"
                              disabled={archive.isPending}
                              aria-label={c.status === "active" ? `Archive ${c.name}` : `Restore ${c.name}`}
                              onClick={() => {
                                if (c.status === "active") setArchiveTarget(c);
                                else archive.mutate({ id: c.id, next: "active" });
                              }}
                            >
                              {c.status === "active" ? (
                                <Archive className="h-3.5 w-3.5" />
                              ) : (
                                <ArchiveRestore className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          </>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      <ConfirmDialog open={!!archiveTarget} onOpenChange={(open) => { if (!open) setArchiveTarget(null); }}
        title={`Archive ${archiveTarget?.name ?? "client"}?`} description="The client will leave the active directory. Existing projects and invoices are retained, and you can restore the client later."
        confirmLabel="Archive client" destructive pending={archive.isPending}
        onConfirm={() => { if (archiveTarget && !archive.isPending) archive.mutate({ id: archiveTarget.id, next: "archived" }); }} />
      <ClientDialog
        open={creating || Boolean(editing)}
        client={editing}
        workspaceId={editing?.workspaceId ?? activeWorkspace?.id ?? null}
        organizationId={orgId}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        onSaved={invalidate}
      />
    </div>
  );
}

function ClientDialog({
  open,
  client,
  organizationId,
  workspaceId,
  onClose,
  onSaved,
}: {
  open: boolean;
  client: ClientRow | null;
  organizationId: string | null;
  workspaceId: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    setName(client?.name ?? "");
    setCompany(client?.companyName ?? "");
    setEmail(client?.email ?? "");
    setPhone(client?.phone ?? "");
    setAddress(client?.address ?? "");
    setNotes(client?.notes ?? "");
  }, [open, client]);

  const save = useMutation({
    mutationFn: async () => {
      const input = {
        name,
        companyName: company,
        email,
        phone,
        address,
        notes,
      };
      if (client) return updateClient(client.id, input);
      if (!organizationId || !workspaceId) throw new Error("Pick a workspace first");
      return createClient(organizationId, workspaceId, input);
    },
    onSuccess: () => {
      toast.success(client ? "Client updated" : "Client added");
      onSaved();
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={(v) => (!v ? onClose() : null)}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>{client ? "Edit client" : "New client"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label className="text-[12px]">Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} className="h-8" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Company</Label>
              <Input
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className="h-8"
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Email</Label>
              <Input value={email} onChange={(e) => setEmail(e.target.value)} className="h-8" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Phone</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} className="h-8" />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-[12px]">Address</Label>
              <Input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="h-8"
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label className="text-[12px]">Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
          </div>
          {client ? <MimasIdField entity="client" id={client.id} value={client.mimasId} /> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={!name.trim() || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
            {client ? "Save" : "Add client"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
