import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useOrganization } from "@/lib/auth/organization-context";
import { ROLE_LABEL, usePermissions, type OrganizationRole } from "@/lib/permissions";
import {
  createInvitation,
  fetchTeams,
  type EmploymentType,
  type IssuedInvitation,
  type OrgTeam,
} from "@/lib/members/api";

// Only Manager / Member / Guest can ever be invited. "Admin" is not a client
// role any more — it means Timeflow platform staff.
const INVITABLE: OrganizationRole[] = ["manager", "member", "guest"];

/** Plain-language explanation shown under each role choice. */
export const ROLE_DESCRIPTION: Record<OrganizationRole, string> = {
  owner: "Full control of the organization.",
  admin: "Full control of the organization.",
  manager: "Manages work and reviews team time.",
  member: "Works on projects and tracks own time.",
  guest: "Limited external collaborator.",
};

export function InviteMemberDialog({
  onInvited,
}: {
  onInvited: (invitation: IssuedInvitation) => void;
}) {
  const { activeOrganization, activeWorkspace, workspaces } = useOrganization();
  const perms = usePermissions();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrganizationRole>("member");
  const [employment, setEmployment] = useState<EmploymentType>("employee");
  const [jobTitle, setJobTitle] = useState("");
  const [workspaceIds, setWorkspaceIds] = useState<string[]>([]);
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [teams, setTeams] = useState<OrgTeam[]>([]);
  const [advanced, setAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);

  const orgId = activeOrganization?.id ?? null;
  const roleOptions = useMemo(
    () => (perms.canManageMemberRoles ? INVITABLE : []),
    [perms.canManageMemberRoles],
  );

  useEffect(() => {
    if (!open || !orgId) return;
    // Default access is always the current workspace — never asked for up front.
    setWorkspaceIds(activeWorkspace ? [activeWorkspace.id] : []);
    void fetchTeams(orgId).then(setTeams);
  }, [open, orgId, activeWorkspace]);

  const availableTeams = teams.filter((t) => workspaceIds.includes(t.workspaceId));

  if (!perms.canManageMembers || roleOptions.length === 0) return null;

  const reset = () => {
    setEmail("");
    setRole("member");
    setEmployment("employee");
    setJobTitle("");
    setTeamIds([]);
    setAdvanced(false);
  };

  const submit = async () => {
    if (!orgId) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast.error("Enter a valid email address");
      return;
    }
    setBusy(true);
    try {
      const result = await createInvitation({
        organizationId: orgId,
        email,
        role,
        employmentType: employment,
        jobTitle,
        workspaceIds,
        teamIds: teamIds.filter((id) => availableTeams.some((t) => t.id === id)),
      });
      toast.success("Invitation created");
      // Close the form and hand the one-time link up so the page can show the
      // dedicated link popup — the token never lingers in this dialog.
      setOpen(false);
      reset();
      onInvited(result);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create the invitation");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" className="h-8">
          <Plus className="h-3.5 w-3.5" /> Invite people
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="text-[15px]">Invite people</DialogTitle>
        </DialogHeader>

        {issued ? (
          <div className="space-y-3">
            <InvitationLink token={issued.token} email={issued.email} />
            <Button
              variant="outline"
              size="sm"
              className="h-8"
              onClick={() => {
                reset();
              }}
            >
              Invite someone else
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-[12px]">Email</Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teammate@company.com"
                className="h-8"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-[12px]">Role</Label>
              <Select value={role} onValueChange={(v) => setRole(v as OrganizationRole)}>
                <SelectTrigger className="h-8 text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roleOptions.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">{ROLE_DESCRIPTION[role]}</p>
            </div>

            <button
              type="button"
              onClick={() => setAdvanced((v) => !v)}
              className="flex items-center gap-1 text-[12px] font-medium text-muted-foreground hover:text-foreground"
            >
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${advanced ? "rotate-180" : ""}`}
              />
              More options
            </button>

            {advanced ? (
              <div className="space-y-3 rounded-md border border-border p-3">
                <div className="space-y-1.5">
                  <Label className="text-[12px]">Employment type</Label>
                  <Select
                    value={employment}
                    onValueChange={(v) => setEmployment(v as EmploymentType)}
                  >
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
                  <Input
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="Optional"
                    className="h-8"
                  />
                </div>

                {workspaces.length > 1 ? (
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
                  </div>
                ) : null}

                {availableTeams.length > 0 ? (
                  <div className="space-y-1.5">
                    <Label className="text-[12px]">Teams (optional)</Label>
                    <div className="space-y-1.5 rounded-md border border-border p-2">
                      {availableTeams.map((t) => (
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
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        )}

        {issued ? null : (
          <DialogFooter>
            <Button variant="ghost" size="sm" className="h-8" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" className="h-8" disabled={busy} onClick={() => void submit()}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} Create invitation
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
