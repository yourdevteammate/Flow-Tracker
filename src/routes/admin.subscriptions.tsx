import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { fetchPlatformOrganizations } from "@/lib/platform";

export const Route = createFileRoute("/admin/subscriptions")({
  head: () => ({
    meta: [
      { title: "Subscriptions — Flowtracker internal" },
      { name: "robots", content: "noindex" },
      { name: "description", content: "Subscription state for every customer organization." },
      { property: "og:title", content: "Subscriptions — Flowtracker internal" },
      { property: "og:description", content: "Subscription state across all organizations." },
    ],
  }),
  component: AdminSubscriptions,
});

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function AdminSubscriptions() {
  const { data, isLoading } = useQuery({
    queryKey: ["platform-organizations"],
    queryFn: fetchPlatformOrganizations,
  });
  const rows = data ?? [];
  const groups = rows.reduce<Record<string, typeof rows>>((acc, row) => {
    const key = row.subscription_status ?? "No subscription";
    (acc[key] ??= []).push(row);
    return acc;
  }, {});

  return (
    <div className="p-6">
      <h1 className="text-[18px] font-semibold">Subscriptions</h1>
      <p className="mt-1 text-[13px] text-muted-foreground">
        Stripe is not connected yet, so payment details stay empty until it is. Internal and comped
        organizations never require a payment method.
      </p>

      {isLoading ? <p className="mt-4 text-[13px] text-muted-foreground">Loading…</p> : null}

      {Object.entries(groups).map(([status, list]) => (
        <section key={status} className="mt-5">
          <h2 className="text-[14px] font-semibold capitalize">
            {status} <span className="text-muted-foreground">({list.length})</span>
          </h2>
          <div className="mt-2 overflow-x-auto rounded border border-border">
            <table className="w-full text-[13px]">
              <thead className="bg-muted/50 text-left text-[11px] tracking-wide text-muted-foreground uppercase">
                <tr>
                  <th className="px-3 py-2">Company</th>
                  <th className="px-3 py-2">Plan</th>
                  <th className="px-3 py-2">Billing type</th>
                  <th className="px-3 py-2">Seats</th>
                  <th className="px-3 py-2">Period ends</th>
                  <th className="px-3 py-2">Last payment</th>
                </tr>
              </thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.id} className="border-t border-border">
                    <td className="px-3 py-2">
                      <Link
                        to="/admin/organizations/$id"
                        params={{ id: r.id }}
                        className="underline"
                      >
                        {r.name}
                      </Link>
                    </td>
                    <td className="px-3 py-2">{r.plan_key ?? "—"}</td>
                    <td className="px-3 py-2 capitalize">{r.billing_type ?? "—"}</td>
                    <td className="px-3 py-2">{r.seat_quantity ?? r.member_count}</td>
                    <td className="px-3 py-2">{formatDate(r.current_period_end)}</td>
                    <td className="px-3 py-2">{r.last_payment_status ?? "Not connected"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
