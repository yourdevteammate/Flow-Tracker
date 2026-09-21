import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { fetchPlatformAdmins, PLATFORM_ROLE_LABEL, usePlatformPermissions } from "@/lib/platform";

export const Route = createFileRoute("/admin/settings")({
  head: () => ({
    meta: [
      { title: "Platform settings — Flowtracker internal" },
      { name: "robots", content: "noindex" },
      { name: "description", content: "Flowtracker staff accounts and their access level." },
      { property: "og:title", content: "Platform settings — Flowtracker internal" },
      { property: "og:description", content: "Flowtracker staff accounts and access levels." },
    ],
  }),
  component: AdminSettings,
});

function AdminSettings() {
  const platform = usePlatformPermissions();
  const { data, isLoading } = useQuery({
    queryKey: ["platform-admins"],
    queryFn: fetchPlatformAdmins,
  });
  const rows = data ?? [];

  return (
    <div className="p-6">
      <h1 className="text-[18px] font-semibold">Platform settings</h1>
      <p className="mt-1 text-[13px] text-muted-foreground">
        Flowtracker staff accounts. This is entirely separate from customer organization roles — being
        an Owner inside a company never grants access here.
      </p>

      <h2 className="mt-5 text-[14px] font-semibold">Staff</h2>
      {isLoading ? <p className="mt-2 text-[13px] text-muted-foreground">Loading…</p> : null}
      <div className="mt-2 overflow-x-auto rounded border border-border">
        <table className="w-full text-[13px]">
          <thead className="bg-muted/50 text-left text-[11px] tracking-wide text-muted-foreground uppercase">
            <tr>
              <th className="px-3 py-2">Person</th>
              <th className="px-3 py-2">Email</th>
              <th className="px-3 py-2">Access level</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-border">
                <td className="px-3 py-2">{r.full_name ?? "—"}</td>
                <td className="px-3 py-2">{r.email ?? "—"}</td>
                <td className="px-3 py-2">{PLATFORM_ROLE_LABEL[r.role]}</td>
                <td className="px-3 py-2 capitalize">{r.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-4 text-[12px] text-muted-foreground">
        Your access level: {platform.platformRole ? PLATFORM_ROLE_LABEL[platform.platformRole] : "—"}
        . New staff are added by our team directly; someone can be marked as staff before they have
        an account and is promoted automatically when they sign up.
      </p>
    </div>
  );
}
