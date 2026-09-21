import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { RequirePermission } from "@/components/app/permission";
import { useOrganization } from "@/lib/auth/organization-context";
import { fetchSeatCount, fetchSubscription } from "@/lib/billing/api";

export const Route = createFileRoute("/billing")({
  head: () => ({
    meta: [
      { title: "Subscription — plan, seats and renewal" },
      {
        name: "description",
        content: "See your Flowtracker plan, subscription status, seats in use and renewal date.",
      },
      { property: "og:title", content: "Subscription — plan, seats and renewal" },
      {
        property: "og:description",
        content: "Your Flowtracker plan, subscription status, seats and renewal date.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BillingPage,
});

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function Field({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string | undefined;
}) {
  return (
    <div className="rounded border border-border bg-surface p-3">
      <div className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</div>
      <div className="mt-1 text-[14px] font-medium">{value}</div>
      {hint ? <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

function BillingPage() {
  return (
    <RequirePermission
      capability="billing.view"
      message="Only the organization owner can see the subscription."
    >
      <BillingContent />
    </RequirePermission>
  );
}

function BillingContent() {
  const { activeOrganization } = useOrganization();
  const orgId = activeOrganization?.id ?? null;

  const { data: subscription, isLoading } = useQuery({
    queryKey: ["subscription", orgId],
    queryFn: () => fetchSubscription(orgId!),
    enabled: Boolean(orgId),
  });
  const { data: seats } = useQuery({
    queryKey: ["seat-count", orgId],
    queryFn: () => fetchSeatCount(orgId!),
    enabled: Boolean(orgId),
  });

  const internal = subscription?.billingType === "internal" || subscription?.billingType === "comped";

  return (
    <div className="p-6">
      <h1 className="text-[18px] font-semibold">Subscription</h1>
      <p className="mt-1 text-[13px] text-muted-foreground">
        {activeOrganization?.name ?? "Your organization"} — plan, seats and renewal.
      </p>

      {isLoading ? <p className="mt-4 text-[13px] text-muted-foreground">Loading…</p> : null}

      {!isLoading && !subscription ? (
        <div className="mt-4 rounded border border-border bg-surface p-4 text-[13px]">
          <p className="font-medium">No plan attached yet</p>
          <p className="mt-1 text-muted-foreground">
            Your organization is running without a paid plan. Nothing is being charged, and
            everything keeps working.
          </p>
        </div>
      ) : null}

      {subscription ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Plan" value={subscription.planKey ?? "—"} />
          <Field
            label="Status"
            value={subscription.status ?? "—"}
            hint={internal ? "Internal account — no payment required" : undefined}
          />
          <Field label="Seats in use" value={String(seats ?? subscription.seatQuantity ?? "—")} />
          <Field
            label="Current period"
            value={
              subscription.currentPeriodStart
                ? `${formatDate(subscription.currentPeriodStart)} → ${formatDate(subscription.currentPeriodEnd)}`
                : "—"
            }
          />
          <Field
            label="Next renewal"
            value={
              subscription.cancelAtPeriodEnd
                ? `Ends ${formatDate(subscription.currentPeriodEnd)}`
                : formatDate(subscription.currentPeriodEnd)
            }
          />
          <Field label="Last payment" value={subscription.lastPaymentStatus ?? "Not connected"} />
        </div>
      ) : null}

      <section className="mt-6 rounded border border-border p-4">
        <h2 className="text-[14px] font-semibold">Payment history &amp; invoices</h2>
        <p className="mt-1 text-[13px] text-muted-foreground">
          Card payments are not switched on yet. Once they are, your invoices and payment history
          will appear here automatically.
        </p>
      </section>
    </div>
  );
}
