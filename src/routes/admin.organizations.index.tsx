import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { fetchPlatformOrganizations } from "@/lib/platform";

export const Route = createFileRoute("/admin/organizations/")({
  head: () => ({
    meta: [
      { title: "Organizations — Flowtracker internal" },
      { name: "robots", content: "noindex" },
      { name: "description", content: "All customer organizations with plan and seat details." },
      { property: "og:title", content: "Organizations — Flowtracker internal" },
      { property: "og:description", content: "All customer organizations on Flowtracker." },
    ],
  }),
  component: AdminOrganizations,
});

export function formatDate(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function AdminOrganizations() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["platform-organizations"],
    queryFn: fetchPlatformOrganizations,
  });
  const rows = data ?? [];

  return (
    <div className="p-6">
      <h1 className="text-[18px] font-semibold">Organizations</h1>
      <p className="mt-1 text-[13px] text-muted-foreground">
        {isLoading ? "Loading…" : `${rows.length} organization${rows.length === 1 ? "" : "s"}`}
      </p>
      {error ? <p className="mt-4 text-[13px] text-destructive">{(error as Error).message}</p> : null}

      <div className="mt-4 overflow-x-auto rounded border border-border">
        <table className="w-full text-[13px]">
          <thead className="bg-muted/50 text-left text-[11px] tracking-wide text-muted-foreground uppercase">
            <tr>
              <th className="px-3 py-2">Company</th>
              <th className="px-3 py-2">Owner</th>
              <th className="px-3 py-2">Plan</th>
              <th className="px-3 py-2">Subscription</th>
              <th className="px-3 py-2">Seats</th>
              <th className="px-3 py-2">Created</th>
              <th className="px-3 py-2">Next billing</th>
              <th className="px-3 py-2">Last payment</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-border">
                <td className="px-3 py-2">
                  <Link
                    to="/admin/organizations/$id"
                    params={{ id: r.id }}
                    className="font-medium underline"
                  >
                    {r.name}
                  </Link>
                </td>
                <td className="px-3 py-2">
                  {r.owner_name ?? "—"}
                  <span className="block text-[11px] text-muted-foreground">
                    {r.owner_email ?? ""}
                  </span>
                </td>
                <td className="px-3 py-2">{r.plan_key ?? "—"}</td>
                <td className="px-3 py-2">
                  {r.subscription_status ?? "No subscription"}
                  {r.billing_type && r.billing_type !== "stripe" ? (
                    <span className="block text-[11px] text-muted-foreground capitalize">
                      {r.billing_type}
                    </span>
                  ) : null}
                </td>
                <td className="px-3 py-2">{r.seat_quantity ?? r.member_count}</td>
                <td className="px-3 py-2">{formatDate(r.created_at)}</td>
                <td className="px-3 py-2">{formatDate(r.current_period_end)}</td>
                <td className="px-3 py-2">{r.last_payment_status ?? "Not connected"}</td>
                <td className="px-3 py-2 capitalize">{r.status}</td>
              </tr>
            ))}
            {!isLoading && rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-muted-foreground">
                  No organizations yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
