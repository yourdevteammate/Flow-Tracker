import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { fetchPlatformOrganizations } from "@/lib/platform";

export const Route = createFileRoute("/admin/")({
  head: () => ({
    meta: [
      { title: "Platform overview — Flowtracker internal" },
      { name: "robots", content: "noindex" },
      { name: "description", content: "Counts of organizations by subscription state." },
      { property: "og:title", content: "Platform overview — Flowtracker internal" },
      { property: "og:description", content: "Counts of organizations by subscription state." },
    ],
  }),
  component: AdminOverview,
});

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded border border-border bg-surface p-4">
      <div className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
    </div>
  );
}

function AdminOverview() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["platform-organizations"],
    queryFn: fetchPlatformOrganizations,
  });
  const rows = data ?? [];
  const count = (fn: (r: (typeof rows)[number]) => boolean) => rows.filter(fn).length;

  return (
    <div className="p-6">
      <h1 className="text-[18px] font-semibold">Overview</h1>
      <p className="mt-1 text-[13px] text-muted-foreground">
        Every customer organization on Flowtracker. Payment data appears once Stripe is connected.
      </p>

      {error ? (
        <p className="mt-4 text-[13px] text-destructive">{(error as Error).message}</p>
      ) : null}

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label="Total organizations" value={isLoading ? "—" : rows.length} />
        <Stat label="Active" value={isLoading ? "—" : count((r) => r.status === "active")} />
        <Stat
          label="Trial"
          value={isLoading ? "—" : count((r) => r.subscription_status === "trialing")}
        />
        <Stat
          label="Paid"
          value={
            isLoading
              ? "—"
              : count((r) => r.subscription_status === "active" && r.billing_type === "stripe")
          }
        />
        <Stat
          label="Past due"
          value={isLoading ? "—" : count((r) => r.subscription_status === "past_due")}
        />
        <Stat
          label="Cancelled"
          value={
            isLoading
              ? "—"
              : count((r) => r.status === "cancelled" || r.subscription_status === "canceled")
          }
        />
        <Stat
          label="Internal / comped"
          value={
            isLoading
              ? "—"
              : count((r) => r.billing_type === "internal" || r.billing_type === "comped")
          }
        />
        <Stat
          label="No subscription yet"
          value={isLoading ? "—" : count((r) => !r.subscription_status)}
        />
        <Stat label="Suspended" value={isLoading ? "—" : count((r) => r.status === "suspended")} />
      </div>

      <Link to="/admin/organizations" className="mt-5 inline-block text-[13px] underline">
        View all organizations
      </Link>
    </div>
  );
}
