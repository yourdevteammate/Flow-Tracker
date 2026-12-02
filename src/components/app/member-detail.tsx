import { useEffect, useState } from "react";
import { format } from "date-fns";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ConfirmDialog, StatusBadge, UserAvatar } from "@/components/app/common";
import { useAuth } from "@/lib/auth/auth-context";
import { useOrganization } from "@/lib/auth/organization-context";
import { ROLE_LABEL, usePermissions, type OrganizationRole } from "@/lib/permissions";
import {
  fetchTeams,
  setMemberStatus,
  setMemberTeams,
  setMemberWorkspaces,
  updateMemberDetails,
  type EmploymentType,
  type MemberRow,
  type OrgTeam,
} from "@/lib/members/api";
import { supabase } from "@/integrations/supabase/client";
import { MemberRatesSection } from "@/components/app/member-rates";

/** Member details drawer. Every action is also re-checked server-side. */
export function MemberDetailSheet({
  member,
  onClose,
  onChanged,
}: {
  member: MemberRow | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { user } = useAuth();
  const { workspaces, refresh } = useOrganization();
  const perms = usePermissions();
  const [teams, setTeams] = useState<OrgTeam[]>([]);
  const [employment, setEmployment] = useState<EmploymentType>("employee");
  const [jobTitle, setJobTitle] = useState("");
  const [workspaceIds, setWorkspaceIds] = useState<string[]>([]);
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [role, setRole] = useState<OrganizationRole>("member");
  const [busy, setBusy] = useState(false);
  const [confirmTransfer, setConfirmTransfer] = useState(false);

  const { activeOrganization, activeWorkspace } = useOrganization();
  const orgId = activeOrganization?.id ?? null;

  useEffect(() => {
    if (!member) return;
    setEmployment(member.employmentType);
    setJobTitle(member.jobTitle ?? "");
    setWorkspaceIds(member.workspaces.map((w) => w.id));
    setTeamIds(member.teams.map((t) => t.id));
    setRole(member.role);
    if (orgId) void fetchTeams(orgId).then(setTeams);
  }, [member, orgId]);

  if (!member) return null;

  const isSelf = member.userId === user?.id;
  const roleOptions = perms.assignableRoles({ targetRole: member.role, isSelf });
  const manageable =
    perms.canManageMembers && !isSelf && member.role !== "owner" && !(perms.role === "admin" && member.role === "admin");

  const isOwner = perms.role === "owner" || perms.role === "admin";
  const canTransfer = isOwner && manageable && member.status === "active";

  const run = async (fn: () => Promise<void>, message: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(message);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That action could not be completed");
    }
    setBusy(false);
  };

  return (
    <Sheet open={!!member} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-[460px]">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2 text-[15px]">
            <UserAvatar name={member.fullName} size={26} />
            {member.fullName}
          </SheetTitle>
        </SheetHeader>

        <div className="space-y-4 px-4 pb-6 text-[13px]">
          <dl className="grid grid-cols-2 gap-y-2">
            <dt className="text-muted-foreground">Email</dt>
            <dd className="truncate">{member.email ?? "—"}</dd>
            <dt className="text-muted-foreground">Role</dt>
            <dd>{ROLE_LABEL[member.role]}</dd>
            <dt className="text-muted-foreground">Status</dt>
            <dd>
              <StatusBadge tone={member.status === "active" ? "success" : "neutral"}>
                {member.status}
              </StatusBadge>
            </dd>
            <dt className="text-muted-foreground">Joined</dt>
            <dd>{member.joinedAt ? format(new Date(member.joinedAt), "d MMM yyyy") : "—"}</dd>
          </dl>

          {manageable ? (
            <>
              {roleOptions.length > 0 && perms.canManageMemberRoles ? (
                <div className="space-y-1.5">
                  <Label className="text-[12px]">Organization role</Label>
                  <div className="flex gap-2">
                    <Select value={role} onValueChange={(v) => setRole(v as OrganizationRole)}>
                      <SelectTrigger className="h-8 text-[12px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[member.role, ...roleOptions.filter((r) => r !== member.role)].map((r) => (
                          <SelectItem key={r} value={r}>
                            {ROLE_LABEL[r]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      className="h-8"
                      disabled={busy || role === member.role}
                      onClick={() =>
                        void run(async () => {
                          const { error } = await supabase.rpc("change_organization_member_role", {
                            membership_id: member.id,
                            new_role: role,
                          });
                          if (error) throw new Error(error.message);
                        }, "Role updated")
                      }
                    >
                      Save
                    </Button>
                  </div>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <Label className="text-[12px]">Employment type</Label>
                <Select value={employment} onValueChange={(v) => setEmployment(v as EmploymentType)}>
                  <SelectTrigger className="h-8 text-[12px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="employee">Employee</SelectItem>
                    <SelectItem value="contractor">Contractor</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[12px]">Job title</Label>
                <div className="flex gap-2">
                  <Input
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    className="h-8"
                  />
                  <Button
                    size="sm"
                    className="h-8"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () =>
                          updateMemberDetails({
                            membershipId: member.id,
                            employmentType: employment,
                            jobTitle,
                          }),
                        "Member details updated",
                      )
                    }
                  >
                    Save
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[12px]">Workspace access</Label>
                <div className="space-y-1.5 rounded-md border border-border p-2">
                  {workspaces.map((w) => (
                    <label key={w.id} className="flex items-center gap-2 text-[12px]">
                      <Checkbox
                        checked={workspaceIds.includes(w.id)}
                        onCheckedChange={(v) =>
                          setWorkspaceIds((prev) =>
                            v ? [...prev, w.id] : prev.filter((id) => id !== w.id),
                          )
                        }
                      />
                      {w.name}
                    </label>
                  ))}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => setMemberWorkspaces(member.id, workspaceIds),
                      "Workspace access updated",
                    )
                  }
                >
                  Save workspace access
                </Button>
              </div>

              {teams.length > 0 ? (
                <div className="space-y-1.5">
                  <Label className="text-[12px]">Teams</Label>
                  <div className="space-y-1.5 rounded-md border border-border p-2">
                    {teams.map((t) => (
                      <label key={t.id} className="flex items-center gap-2 text-[12px]">
                        <Checkbox
                          checked={teamIds.includes(t.id)}
                          onCheckedChange={(v) =>
                            setTeamIds((prev) =>
                              v ? [...prev, t.id] : prev.filter((id) => id !== t.id),
                            )
                          }
                        />
                        {t.name}
                      </label>
                    ))}
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8"
                    disabled={busy}
                    onClick={() => void run(() => setMemberTeams(member.id, teamIds), "Teams updated")}
                  >
                    Save teams
                  </Button>
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                {member.status === "active" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8"
                    disabled={busy}
                    onClick={() =>
                      void run(() => setMemberStatus(member.id, "suspended"), "Member suspended")
                    }
                  >
                    Suspend
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8"
                    disabled={busy}
                    onClick={() =>
                      void run(() => setMemberStatus(member.id, "active"), "Member reactivated")
                    }
                  >
                    Reactivate
                  </Button>
                )}
                {member.status !== "removed" ? (
                  <Button
                    size="sm"
                    variant="destructive"
                    className="h-8"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () => setMemberStatus(member.id, "removed"),
                        "Member removed from the organization",
                      )
                    }
                  >
                    Remove
                  </Button>
                ) : null}
                {canTransfer ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8"
                    disabled={busy}
                    onClick={() => setConfirmTransfer(true)}
                  >
                    Transfer ownership
                  </Button>
                ) : null}
                {busy ? <Loader2 className="h-4 w-4 animate-spin self-center" /> : null}
              </div>
              {perms.role === "owner" && orgId ? (
                <MemberRatesSection
                  organizationId={orgId}
                  membershipId={member.id}
                  defaultCurrency={(activeWorkspace as { currency?: string | null } | null)?.currency ?? "USD"}
                />
              ) : null}
            </>
          ) : (
            <p className="rounded-md border border-border bg-muted/40 p-2 text-[12px] text-muted-foreground">
              {isSelf
                ? "You can update your name and personal details in Profile settings. Your role and access are managed by an owner or admin."
                : "You don't have permission to change this membership."}
            </p>
          )}
        </div>
        <ConfirmDialog
          open={confirmTransfer}
          onOpenChange={setConfirmTransfer}
          title={`Make ${member.fullName} the owner?`}
          description="They become the organization owner and you become a manager. You keep your workspaces, tasks and time, but can no longer change roles, delete workspaces or manage billing."
          confirmLabel="Transfer ownership"
          destructive
          pending={busy}
          onConfirm={() => {
            setConfirmTransfer(false);
            void run(async () => {
              const { error } = await supabase.rpc("transfer_organization_ownership", {
                target_membership_id: member.id,
              });
              if (error) throw new Error(error.message);
              await refresh();
            }, "Ownership transferred");
          }}
        />
      </SheetContent>
    </Sheet>
  );
}
