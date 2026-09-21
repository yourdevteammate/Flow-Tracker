import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  fetchPlatformOrganizations,
  setOrganizationStatus,
  usePlatformPermissions,
} from "@/lib/platform";

export const Route = createFileRoute("/admin/organizations/$id")({
  head: () => ({
    meta: [
      { title: "Organization detail — Flowtracker internal" },
      { name: "robots", content: "noindex" },
      { name: "description", content: "Internal detail view for one customer organization." },
      { property: "og:title", content: "Organization detail — Flowtracker internal" },
      { property: "og:description", content: "Internal detail view for one organization." },
    ],
  }),
  component: AdminOrganizationDetail,
});

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function Field({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded border border-border bg-surface p-3">
      <div className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</div>
      <div className="mt-1 text-[14px] font-medium">{value}</div>
    </div>
  );
}

function AdminOrganizationDetail() {
  const { id } = Route.useParams();
  const platform = usePlatformPermissions();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["platform-organizations"],
    queryFn: fetchPlatformOrganizations,
  });
  const org = (data ?? []).find((o) => o.id === id) ?? null;

  const mutation = useMutation({
    mutationFn: (status: "active" | "suspended") => setOrganizationStatus(id, status),
    onSuccess: () => {
      toast.success("Organization status updated");
      void queryClient.invalidateQueries({ queryKey: ["platform-organizations"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <div className="p-6 text-[13px] text-muted-foreground">Loading…</div>;
  if (!org) {
    return (
      <div className="p-6">
        <p className="text-[13px] text-muted-foreground">This organization was not found.</p>
        <Link to="/admin/organizations" className="mt-2 inline-block text-[13px] underline">
          Back to organizations
        </Link>
      </div>
    );
  }

  const canSuspend = platform.has("platform.organizations.suspend");

  return (
    <div className="p-6">
      <Link to="/admin/organizations" className="text-[12px] underline">
        ← Organizations
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-[18px] font-semibold">{org.name}</h1>
        <span className="rounded bg-muted px-2 py-0.5 text-[11px] capitalize">{org.status}</span>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Owner" value={org.owner_name ?? "—"} />
        <Field label="Owner email" value={org.owner_email ?? "—"} />
        <Field label="Members" value={org.member_count} />
        <Field label="Workspaces" value={org.workspace_count} />
        <Field label="Plan" value={org.plan_key ?? "—"} />
        <Field label="Subscription status" value={org.subscription_status ?? "No subscription"} />
        <Field label="Billing type" value={org.billing_type ?? "—"} />
        <Field
          label="Billing period"
          value={
            org.current_period_start
              ? `${formatDate(org.current_period_start)} → ${formatDate(org.current_period_end)}`
              : "—"
          }
        />
        <Field label="Next renewal" value={formatDate(org.current_period_end)} />
        <Field label="Created" value={formatDate(org.created_at)} />
        <Field
          label="Last payment"
          value={
            org.last_payment_status
              ? `${org.last_payment_status} · ${formatDate(org.last_payment_at)}`
              : "Not connected"
          }
        />
        <Field label="Current seats" value={org.seat_quantity ?? org.member_count} />
      </div>

      <div className="mt-6 rounded border border-border p-4">
        <h2 className="text-[14px] font-semibold">Operational actions</h2>
        <p className="mt-1 text-[12px] text-muted-foreground">
          Suspending blocks the customer from using Flowtracker. Every change is recorded in the audit
          log. Signing in as a customer is not possible.
        </p>
        <div className="mt-3 flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!canSuspend || mutation.isPending || org.status === "suspended"}
            onClick={() => mutation.mutate("suspended")}
          >
            Suspend organization
          </Button>
          <Button
            size="sm"
            disabled={!canSuspend || mutation.isPending || org.status === "active"}
            onClick={() => mutation.mutate("active")}
          >
            Reactivate
          </Button>
        </div>
        {!canSuspend ? (
          <p className="mt-2 text-[11px] text-muted-foreground">
            Only a super admin can change an organization's status.
          </p>
        ) : null}
      </div>
    </div>
  );
}
