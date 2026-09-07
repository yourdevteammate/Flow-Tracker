import { useCallback, useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState, Panel, StatusBadge, UserAvatar } from "@/components/app/common";
import { InviteMemberDialog } from "@/components/app/invite-member-dialog";
import { MemberDetailSheet } from "@/components/app/member-detail";
import { PendingInvitationsPanel } from "@/components/app/pending-invitations";
import { useAuth } from "@/lib/auth/auth-context";
import { useOrganization } from "@/lib/auth/organization-context";
import { ROLE_LABEL, usePermissions, type OrganizationRole } from "@/lib/permissions";
import {
  fetchMembers,
  fetchTeams,
  type EmploymentType,
  type MemberRow,
  type MembershipStatus,
  type OrgTeam,
} from "@/lib/members/api";

const PAGE_SIZE = 25;

const STATUS_TONE: Record<MembershipStatus, "success" | "primary" | "warning" | "neutral"> = {
  active: "success",
  invited: "primary",
  suspended: "warning",
  removed: "neutral",
};

/**
 * Production organization member management. Row visibility and every action
 * are enforced by RLS and SECURITY DEFINER functions; the UI only hides what
 * the signed-in person cannot do.
 */
export function OrganizationMembersPanel() {
  const { user } = useAuth();
  const { activeOrganization, workspaces, refresh } = useOrganization();
  const perms = usePermissions();

  const [rows, setRows] = useState<MemberRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [role, setRole] = useState<OrganizationRole | "all">("all");
  const [employment, setEmployment] = useState<EmploymentType | "all">("all");
  const [status, setStatus] = useState<MembershipStatus | "all">("active");
  const [teamId, setTeamId] = useState<string>("all");
  const [workspaceId, setWorkspaceId] = useState<string>("all");
  const [teams, setTeams] = useState<OrgTeam[]>([]);
  const [selected, setSelected] = useState<MemberRow | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const orgId = activeOrganization?.id ?? null;

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(search), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (orgId) void fetchTeams(orgId).then(setTeams);
  }, [orgId]);

  const load = useCallback(async () => {
    if (!orgId) return;
    setLoading(true);
    try {
      const result = await fetchMembers({
        organizationId: orgId,
        search: debounced,
        role,
        employmentType: employment,
        status,
        teamId,
        workspaceId,
        page,
        pageSize: PAGE_SIZE,
      });
      setRows(result.rows);
      setTotal(result.total);
    } catch {
      toast.error("Could not load members");
      setRows([]);
      setTotal(0);
    }
    setLoading(false);
  }, [orgId, debounced, role, employment, status, teamId, workspaceId, page]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const activeCount = useMemo(() => total, [total]);

  const onChanged = () => {
    setReloadKey((k) => k + 1);
    void refresh();
  };

  if (!perms.has("members.view")) return null;

  return (
    <div className="space-y-4">
      <Panel
        title={`Members${status === "active" ? ` · ${activeCount}` : ""}`}
        actions={<InviteMemberDialog onInvited={onChanged} />}
        bodyClassName="p-0"
      >
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          <div className="relative">
            <Search className="absolute top-2 left-2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => {
                setPage(0);
                setSearch(e.target.value);
              }}
              placeholder="Search name or email"
              className="h-8 w-[220px] pl-7 text-[12px]"
            />
          </div>
          <FilterSelect
            value={role}
            onChange={(v) => {
              setPage(0);
              setRole(v as OrganizationRole | "all");
            }}
            label="Role"
            options={[
              ["all", "All roles"],
              ["owner", ROLE_LABEL.owner],
              ["admin", ROLE_LABEL.admin],
              ["manager", ROLE_LABEL.manager],
              ["member", ROLE_LABEL.member],
              ["guest", ROLE_LABEL.guest],
            ]}
          />
          <FilterSelect
            value={employment}
            onChange={(v) => {
              setPage(0);
              setEmployment(v as EmploymentType | "all");
            }}
            label="Type"
            options={[
              ["all", "All types"],
              ["employee", "Employee"],
              ["contractor", "Contractor"],
            ]}
          />
          <FilterSelect
            value={status}
            onChange={(v) => {
              setPage(0);
              setStatus(v as MembershipStatus | "all");
            }}
            label="Status"
            options={[
              ["all", "All statuses"],
              ["active", "Active"],
              ["invited", "Invited"],
              ["suspended", "Suspended"],
              ["removed", "Removed"],
            ]}
          />
          <FilterSelect
            value={teamId}
            onChange={(v) => {
              setPage(0);
              setTeamId(v);
            }}
            label="Team"
            options={[
              ["all", "All teams"],
              ["unassigned", "No team"],
              ...teams.map((t) => [t.id, t.name] as [string, string]),
            ]}
          />
          <FilterSelect
            value={workspaceId}
            onChange={(v) => {
              setPage(0);
              setWorkspaceId(v);
            }}
            label="Workspace"
            options={[
              ["all", "All workspaces"],
              ...workspaces.map((w) => [w.id, w.name] as [string, string]),
            ]}
          />
        </div>

        {loading ? (
          <div className="flex items-center gap-2 p-4 text-[12px] text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading members…
          </div>
        ) : rows.length === 0 ? (
          <EmptyState title="No members match these filters" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-[13px]">
              <thead>
                <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                  <th className="data-cell text-left font-medium">Member</th>
                  <th className="data-cell text-left font-medium">Role</th>
                  <th className="data-cell text-left font-medium">Type</th>
                  <th className="data-cell text-left font-medium">Job title</th>
                  <th className="data-cell text-left font-medium">Teams</th>
                  <th className="data-cell text-left font-medium">Workspaces</th>
                  <th className="data-cell text-left font-medium">Status</th>
                  <th className="data-cell text-left font-medium">Joined</th>
                  <th className="data-cell text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-border last:border-0">
                    <td className="data-cell">
                      <div className="flex items-center gap-2">
                        <UserAvatar name={r.fullName} size={22} />
                        <div className="min-w-0">
                          <div className="truncate font-medium">
                            {r.fullName}
                            {r.userId === user?.id ? (
                              <span className="text-muted-foreground"> (you)</span>
                            ) : null}
                          </div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            {r.email ?? "—"}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="data-cell">{ROLE_LABEL[r.role]}</td>
                    <td className="data-cell capitalize">{r.employmentType}</td>
                    <td className="data-cell text-muted-foreground">{r.jobTitle ?? "—"}</td>
                    <td className="data-cell text-muted-foreground">
                      {r.teams.map((t) => t.name).join(", ") || "—"}
                    </td>
                    <td className="data-cell text-muted-foreground">
                      {r.workspaces.map((w) => w.name).join(", ") || "—"}
                    </td>
                    <td className="data-cell">
                      <StatusBadge tone={STATUS_TONE[r.status]}>{r.status}</StatusBadge>
                    </td>
                    <td className="data-cell text-muted-foreground">
                      {r.joinedAt ? format(new Date(r.joinedAt), "d MMM yyyy") : "—"}
                    </td>
                    <td className="data-cell text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => setSelected(r)}
                      >
                        Details
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pages > 1 ? (
          <div className="flex items-center justify-between border-t border-border p-2 text-[12px]">
            <span className="text-muted-foreground">
              Page {page + 1} of {pages} · {total} members
            </span>
            <div className="flex gap-1">
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-[11px]"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-[11px]"
                disabled={page + 1 >= pages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </Panel>

      <PendingInvitationsPanel refreshKey={reloadKey} />

      <MemberDetailSheet
        member={selected}
        onClose={() => setSelected(null)}
        onChanged={() => {
          setSelected(null);
          onChanged();
        }}
      />
    </div>
  );
}

function FilterSelect({
  value,
  onChange,
  label,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  options: [string, string][];
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-8 w-[150px] text-[12px]" aria-label={label}>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        {options.map(([v, l]) => (
          <SelectItem key={v} value={v}>
            {l}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
