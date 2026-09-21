import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { fetchPlatformCustomers } from "@/lib/platform";
import { ROLE_LABEL } from "@/lib/permissions";
import type { OrganizationRole } from "@/lib/permissions";

export const Route = createFileRoute("/admin/customers")({
  head: () => ({
    meta: [
      { title: "Customers — Flowtracker internal" },
      { name: "robots", content: "noindex" },
      { name: "description", content: "People across all customer organizations." },
      { property: "og:title", content: "Customers — Flowtracker internal" },
      { property: "og:description", content: "People across all customer organizations." },
    ],
  }),
  component: AdminCustomers,
});

function AdminCustomers() {
  const [search, setSearch] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["platform-customers"],
    queryFn: fetchPlatformCustomers,
  });
  const q = search.trim().toLowerCase();
  const rows = (data ?? []).filter(
    (r) =>
      !q ||
      (r.full_name ?? "").toLowerCase().includes(q) ||
      (r.email ?? "").toLowerCase().includes(q) ||
      r.organization_name.toLowerCase().includes(q),
  );

  return (
    <div className="p-6">
      <h1 className="text-[18px] font-semibold">Customers</h1>
      <p className="mt-1 text-[13px] text-muted-foreground">
        Names, emails and roles only — no passwords or sign-in secrets are ever shown.
      </p>
      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search name, email or company"
        className="mt-3 h-8 max-w-sm text-[13px]"
      />

      {isLoading ? <p className="mt-4 text-[13px] text-muted-foreground">Loading…</p> : null}

      <div className="mt-4 overflow-x-auto rounded border border-border">
        <table className="w-full text-[13px]">
          <thead className="bg-muted/50 text-left text-[11px] tracking-wide text-muted-foreground uppercase">
            <tr>
              <th className="px-3 py-2">Person</th>
              <th className="px-3 py-2">Email</th>
              <th className="px-3 py-2">Company</th>
              <th className="px-3 py-2">Role</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.user_id}-${r.organization_id}`} className="border-t border-border">
                <td className="px-3 py-2">{r.full_name ?? "—"}</td>
                <td className="px-3 py-2">{r.email ?? "—"}</td>
                <td className="px-3 py-2">{r.organization_name}</td>
                <td className="px-3 py-2">{ROLE_LABEL[r.role as OrganizationRole] ?? r.role}</td>
                <td className="px-3 py-2 capitalize">{r.status}</td>
              </tr>
            ))}
            {!isLoading && rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                  No people match that search.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
