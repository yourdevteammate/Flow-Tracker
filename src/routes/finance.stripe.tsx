import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, PageHeader, Panel, StatusBadge } from "@/components/app/common";
import { useOrganization } from "@/lib/auth/organization-context";
import { usePermissions } from "@/lib/permissions";
import { fetchTargets } from "@/lib/card-statements/api";
import { stripeKeyStatus, syncStripe } from "@/lib/stripe/sync.functions";
import {
  acceptStartSuggestion, fetchStartSuggestions, fetchStripeCustomers, fetchStripeState, mapCustomerToClient,
  setStartException, type StartSuggestion,
} from "@/lib/stripe/api";
import { suggestionState } from "@/lib/stripe/suggestions";

export const Route = createFileRoute("/finance/stripe")({
  head: () => ({ meta: [{ title: "Stripe payments · Flowtracker" }, { name: "description", content: "Read-only Stripe payments and suggested project start dates." }] }),
  component: StripeRoute,
});

function StripeRoute() {
  const perms = usePermissions();
  if (perms.role !== "owner") {
    return (
      <div className="p-6">
        <Panel><EmptyState title="Only owners can view Stripe payments" description="Stripe data is visible to the organization owner only." /></Panel>
      </div>
    );
  }
  return <StripePage />;
}

function StripePage() {
  const { activeWorkspace, activeOrganization } = useOrganization();
  const workspaceId = activeWorkspace?.id ?? null;
  const orgId = activeOrganization?.id ?? null;
  const enabled = Boolean(workspaceId && orgId);
  const qc = useQueryClient();
  const keyStatusFn = useServerFn(stripeKeyStatus);
  const syncFn = useServerFn(syncStripe);
  const keyStatus = useQuery({ queryKey: ["stripe-key", workspaceId], queryFn: () => keyStatusFn({ data: { workspaceId: workspaceId! } }), enabled });
  const state = useQuery({ queryKey: ["stripe-state", orgId], queryFn: () => fetchStripeState(orgId!), enabled });
  const customers = useQuery({ queryKey: ["stripe-customers", workspaceId], queryFn: () => fetchStripeCustomers(workspaceId!), enabled });
  const suggestions = useQuery({ queryKey: ["stripe-suggestions", workspaceId], queryFn: () => fetchStartSuggestions(workspaceId!), enabled });
  const targets = useQuery({ queryKey: ["card-targets", workspaceId], queryFn: () => fetchTargets(workspaceId!), enabled });
  const refresh = () => { for (const k of ["stripe-state", "stripe-customers", "stripe-suggestions", "projects", "project"]) qc.invalidateQueries({ queryKey: [k] }); };
  const [exception, setException] = useState<StartSuggestion | null>(null);
  const [reason, setReason] = useState("");

  const sync = useMutation({
    mutationFn: () => syncFn({ data: { workspaceId: workspaceId! } }),
    onSuccess: (r) => { toast.success(`Synced ${r.customers} customers and ${r.charges} charges`); refresh(); },
    onError: (e: Error) => { toast.error(e.message); refresh(); },
  });
  const map = useMutation({
    mutationFn: ({ id, clientId }: { id: string; clientId: string | null }) => mapCustomerToClient(id, clientId),
    onSuccess: refresh, onError: (e: Error) => toast.error(e.message),
  });
  const accept = useMutation({
    mutationFn: (projectId: string) => acceptStartSuggestion(projectId),
    onSuccess: () => { toast.success("Start date set from first payment"); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const setExc = useMutation({
    mutationFn: ({ p, excluded }: { p: StartSuggestion; excluded: boolean }) => setStartException(p.projectId, excluded, reason),
    onSuccess: () => { setException(null); setReason(""); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const configured = keyStatus.data?.configured ?? false;

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="Stripe payments" subtitle="Read-only view of Stripe charges. First payments suggest project start dates; nothing changes until you accept." />
      <Panel
        title="Connection"
        actions={configured ? (
          <Button size="sm" disabled={sync.isPending} onClick={() => sync.mutate()}>
            <RefreshCw className={`mr-1 h-3.5 w-3.5 ${sync.isPending ? "animate-spin" : ""}`} /> Sync now
          </Button>
        ) : null}
      >
        {keyStatus.isLoading ? <Skeleton className="h-10 w-full" /> : !configured ? (
          <EmptyState title="Stripe isn't connected" description="A restricted Stripe key with read access to Customers and Charges must be added as the STRIPE_READONLY_KEY secret. It stays on the server and is never shown in the app." />
        ) : (
          <p className="text-sm text-muted-foreground">
            {state.data?.lastSyncedAt ? `Last synced ${new Date(state.data.lastSyncedAt).toLocaleString()} · ${state.data.customerCount} customers · ${state.data.chargeCount} charges` : "Not synced yet."}
            {state.data?.lastError && <span className="block text-destructive">Last sync failed: {state.data.lastError}</span>}
          </p>
        )}
      </Panel>

      <Panel title="Customers → clients">
        {customers.isLoading ? <Skeleton className="h-24 w-full" /> : (customers.data ?? []).length === 0 ? (
          <EmptyState title="No Stripe customers yet" description="Sync Stripe to list customers, then match each one to a client." />
        ) : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1">Stripe customer</th><th>Client</th></tr></thead>
            <tbody>
              {(customers.data ?? []).map((c) => (
                <tr key={c.id} className="border-t border-border/50">
                  <td className="py-2"><div>{c.name ?? c.stripeCustomerId}</div>{c.email && <div className="text-xs text-muted-foreground">{c.email}</div>}</td>
                  <td className="py-2">
                    <Select value={c.clientId ?? "none"} onValueChange={(v) => map.mutate({ id: c.id, clientId: v === "none" ? null : v })}>
                      <SelectTrigger className="h-8 w-56" aria-label={`Client for ${c.name ?? c.stripeCustomerId}`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Not mapped</SelectItem>
                        {(targets.data?.clients ?? []).map((k) => <SelectItem key={k.id} value={k.id}>{k.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel title="Suggested project start dates">
        {suggestions.isLoading ? <Skeleton className="h-24 w-full" /> : suggestions.error ? (
          <EmptyState title="Could not load suggestions" description={(suggestions.error as Error).message} />
        ) : (suggestions.data ?? []).length === 0 ? (
          <EmptyState title="No client projects" description="Suggestions appear for client projects whose client is mapped to a Stripe customer." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1">Project</th><th>Current start</th><th>First payment</th><th>Status</th><th /></tr></thead>
              <tbody>
                {(suggestions.data ?? []).map((p) => {
                  const st = suggestionState({ excluded: p.excluded, source: p.source, suggested: p.suggested, current: p.current });
                  return (
                    <tr key={p.projectId} className="border-t border-border/50">
                      <td className="py-2"><div>{p.projectName}</div><div className="text-xs text-muted-foreground">{p.clientName}</div></td>
                      <td>{p.current ?? "—"}{p.source ? <span className="text-xs text-muted-foreground"> ({p.source === "manual" ? "manual" : "from Stripe"})</span> : null}</td>
                      <td>{p.suggested ?? "—"}</td>
                      <td>
                        {st === "excluded" && <StatusBadge tone="neutral">Exception{p.reason ? ` · ${p.reason}` : ""}</StatusBadge>}
                        {st === "manual" && <StatusBadge tone="primary">Manual date wins</StatusBadge>}
                        {st === "no_payment" && <StatusBadge tone="neutral">No payment found</StatusBadge>}
                        {st === "applied" && <StatusBadge tone="success">Applied</StatusBadge>}
                        {st === "suggest" && <StatusBadge tone="warning">Suggested</StatusBadge>}
                      </td>
                      <td className="whitespace-nowrap text-right">
                        {st === "suggest" && <Button size="sm" variant="ghost" disabled={accept.isPending} onClick={() => accept.mutate(p.projectId)}>Accept</Button>}
                        {p.excluded
                          ? <Button size="sm" variant="ghost" onClick={() => setExc.mutate({ p, excluded: false })}>Include again</Button>
                          : <Button size="sm" variant="ghost" onClick={() => { setReason(""); setException(p); }}>Mark exception</Button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Dialog open={exception !== null} onOpenChange={(o) => { if (!o) setException(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Exclude from Stripe suggestions</DialogTitle>
            <DialogDescription>{exception?.projectName} will never get a suggested start date from Stripe.</DialogDescription>
          </DialogHeader>
          <Input aria-label="Reason" placeholder="Reason, e.g. EOSV" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setException(null)}>Cancel</Button>
            <Button disabled={!reason.trim() || setExc.isPending} onClick={() => { if (exception) setExc.mutate({ p: exception, excluded: true }); }}>Mark exception</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
