import { useCallback, useEffect, useState } from "react";
import { format } from "date-fns";
import { Loader2, RotateCw, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel, StatusBadge } from "@/components/app/common";
import { InvitationLink } from "@/components/app/invitation-link";
import { useOrganization } from "@/lib/auth/organization-context";
import { ROLE_LABEL, usePermissions } from "@/lib/permissions";
import {
  fetchInvitations,
  resendInvitation,
  revokeInvitation,
  type InvitationRow,
  type IssuedInvitation,
} from "@/lib/members/api";

const TONE = {
  pending: "primary",
  accepted: "success",
  expired: "warning",
  revoked: "neutral",
} as const;

export function PendingInvitationsPanel({
  refreshKey,
  latestInvitation,
  onDismissLatest,
}: {
  refreshKey: number;
  latestInvitation?: IssuedInvitation | null;
  onDismissLatest?: () => void;
}) {
  const { activeOrganization } = useOrganization();
  const perms = usePermissions();
  const [rows, setRows] = useState<InvitationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reissued, setReissued] = useState<IssuedInvitation | null>(null);
  const issued = reissued ?? latestInvitation ?? null;

  const orgId = activeOrganization?.id ?? null;

  const load = useCallback(async () => {
    if (!orgId) return;
    setLoading(true);
    try {
      setRows(await fetchInvitations(orgId));
    } catch {
      setRows([]);
    }
    setLoading(false);
  }, [orgId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  if (!perms.canManageMembers) return null;

  const resend = async (row: InvitationRow) => {
    setBusyId(row.id);
    try {
      setReissued(await resendInvitation(row.id));
      toast.success("New invitation link issued — the previous one no longer works");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not resend the invitation");
    }
    setBusyId(null);
  };

  const revoke = async (row: InvitationRow) => {
    setBusyId(row.id);
    try {
      await revokeInvitation(row.id);
      toast.success("Invitation revoked");
      setReissued(null);
      onDismissLatest?.();
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not revoke the invitation");
    }
    setBusyId(null);
  };

  return (
    <Panel title="Invitations" bodyClassName="p-0">
      {issued ? (
        <div className="relative p-3">
          <InvitationLink token={issued.token} email={issued.email} />
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="absolute top-4 right-4 h-6 w-6"
            aria-label="Dismiss invitation link"
            onClick={() => {
              setReissued(null);
              onDismissLatest?.();
            }}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      ) : null}
      {loading ? (
        <div className="flex items-center gap-2 p-4 text-[12px] text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading invitations…
        </div>
      ) : rows.length === 0 ? (
        <EmptyState title="No invitations yet" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-[13px]">
            <thead>
              <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                <th className="data-cell text-left font-medium">Email</th>
                <th className="data-cell text-left font-medium">Role</th>
                <th className="data-cell text-left font-medium">Type</th>
                <th className="data-cell text-left font-medium">Workspaces</th>
                <th className="data-cell text-left font-medium">Invited by</th>
                <th className="data-cell text-left font-medium">Sent</th>
                <th className="data-cell text-left font-medium">Expires</th>
                <th className="data-cell text-left font-medium">Status</th>
                <th className="data-cell text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0">
                  <td className="data-cell font-medium">{r.email}</td>
                  <td className="data-cell">{ROLE_LABEL[r.role]}</td>
                  <td className="data-cell capitalize">{r.employmentType}</td>
                  <td className="data-cell text-muted-foreground">
                    {r.workspaces.join(", ") || "—"}
                  </td>
                  <td className="data-cell text-muted-foreground">{r.invitedBy ?? "—"}</td>
                  <td className="data-cell text-muted-foreground">
                    {format(new Date(r.createdAt), "d MMM yyyy")}
                  </td>
                  <td className="data-cell text-muted-foreground">
                    {r.expiresAt ? format(new Date(r.expiresAt), "d MMM yyyy") : "—"}
                  </td>
                  <td className="data-cell">
                    <StatusBadge tone={TONE[r.status]}>{r.status}</StatusBadge>
                  </td>
                  <td className="data-cell text-right">
                    {r.status === "pending" ? (
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          disabled={busyId === r.id}
                          onClick={() => void resend(r)}
                        >
                          <RotateCw className="h-3 w-3" /> Create new link
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-[11px]"
                          disabled={busyId === r.id}
                          onClick={() => void revoke(r)}
                        >
                          <X className="h-3 w-3" /> Revoke
                        </Button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-muted-foreground">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
