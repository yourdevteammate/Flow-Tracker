import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Panel, StatusBadge, UserAvatar, EmptyState } from "@/components/app/common";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/lib/auth/auth-context";
import { useOrganization } from "@/lib/auth/organization-context";
import { ROLE_LABEL, usePermissions, type OrganizationRole } from "@/lib/permissions";

interface Row {
  id: string;
  user_id: string;
  role: OrganizationRole;
  status: string;
  job_title: string | null;
  full_name: string;
  email_hint: string;
}

/**
 * Real organization membership list backed by Supabase. Row visibility is
 * enforced by RLS; the role selector calls a SECURITY DEFINER RPC that
 * re-checks the actor server-side. The UI only hides what is unavailable.
 */
export function OrganizationMembersPanel() {
  const { user } = useAuth();
  const { activeOrganization, refresh } = useOrganization();
  const perms = usePermissions();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  const orgId = activeOrganization?.id ?? null;

  const load = useCallback(async () => {
    if (!orgId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from("organization_memberships")
      .select("id, user_id, role, status, job_title, profiles!inner(full_name, display_name)")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: true });
    if (error) {
      toast.error("Could not load members");
      setRows([]);
    } else {
      setRows(
        (data ?? []).map((m) => {
          const p = m.profiles as unknown as { full_name: string; display_name: string | null };
          return {
            id: m.id,
            user_id: m.user_id,
            role: m.role as OrganizationRole,
            status: m.status as string,
            job_title: m.job_title,
            full_name: p?.display_name || p?.full_name || "Member",
            email_hint: m.user_id === user?.id ? (user?.email ?? "") : "",
          };
        }),
      );
    }
    setLoading(false);
  }, [orgId, user?.id, user?.email]);

  useEffect(() => {
    void load();
  }, [load]);

  const changeRole = async (row: Row, next: OrganizationRole) => {
    setSavingId(row.id);
    const { error } = await supabase.rpc("change_organization_member_role", {
      membership_id: row.id,
      new_role: next,
    });
    setSavingId(null);
    if (error) {
      toast.error(error.message || "Role change was rejected");
      return;
    }
    toast.success(`${row.full_name} is now ${ROLE_LABEL[next]}`);
    await load();
    if (row.user_id === user?.id) await refresh();
  };

  if (!perms.has("members.view")) return null;

  return (
    <Panel title="Organization access" bodyClassName="p-0 overflow-x-auto">
      {loading ? (
        <div className="flex items-center gap-2 p-4 text-[12px] text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading members…
        </div>
      ) : rows.length === 0 ? (
        <EmptyState title="No members yet" />
      ) : (
        <table className="w-full min-w-[560px] text-[13px]">
          <thead>
            <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
              <th className="data-cell text-left font-medium">Member</th>
              <th className="data-cell text-left font-medium">Status</th>
              <th className="data-cell text-left font-medium">Role</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const isSelf = r.user_id === user?.id;
              const options = perms.assignableRoles({ targetRole: r.role, isSelf });
              const canEdit = perms.has("members.roles.manage") && options.length > 0;
              return (
                <tr key={r.id} className="border-b border-border last:border-0">
                  <td className="data-cell">
                    <div className="flex items-center gap-2">
                      <UserAvatar name={r.full_name} size={22} />
                      <div className="min-w-0">
                        <div className="truncate font-medium">
                          {r.full_name}
                          {isSelf ? <span className="text-muted-foreground"> (you)</span> : null}
                        </div>
                        {r.email_hint ? (
                          <div className="truncate text-[11px] text-muted-foreground">
                            {r.email_hint}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td className="data-cell">
                    <StatusBadge tone={r.status === "active" ? "success" : "neutral"}>
                      {r.status}
                    </StatusBadge>
                  </td>
                  <td className="data-cell">
                    {canEdit ? (
                      <Select
                        value={r.role}
                        disabled={savingId === r.id}
                        onValueChange={(v) => void changeRole(r, v as OrganizationRole)}
                      >
                        <SelectTrigger className="h-7 w-[150px] text-[11px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {options.map((o) => (
                            <SelectItem key={o} value={o}>
                              {ROLE_LABEL[o]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <span className="text-[12px]">{ROLE_LABEL[r.role]}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Panel>
  );
}
