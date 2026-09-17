import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fetchMembers, setMemberWorkspaces, type MemberRow } from "@/lib/members/api";

/** Owners and admins reach every workspace by role, so their access is not editable here. */
export function alwaysHasAccess(member: MemberRow) {
  return member.role === "owner" || member.role === "admin";
}

export function useOrganizationMembers(organizationId: string | null, enabled = true) {
  return useQuery({
    queryKey: ["workspace-people-members", organizationId],
    queryFn: () =>
      fetchMembers({ organizationId: organizationId!, status: "active", pageSize: 200 }),
    enabled: Boolean(organizationId) && enabled,
  });
}

/**
 * Tick-box list of everyone in the company. `selected` holds the membership ids
 * that should have access to the workspace; owners/admins are shown locked.
 */
export function WorkspacePeopleList({
  members,
  selected,
  onToggle,
  lockedIds = [],
  loading,
}: {
  members: MemberRow[];
  selected: Set<string>;
  onToggle: (membershipId: string, next: boolean) => void;
  lockedIds?: string[];
  loading?: boolean;
}) {
  if (loading) {
    return (
      <div className="flex h-24 items-center justify-center text-[12px] text-muted-foreground">
        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> Loading people
      </div>
    );
  }
  if (!members.length) {
    return (
      <p className="px-1 py-3 text-[12px] text-muted-foreground">
        No other people in this company yet. Invite people first, then add them here.
      </p>
    );
  }
  return (
    <div className="max-h-[220px] space-y-1 overflow-y-auto rounded-md border border-border p-2">
      {members.map((member) => {
        const locked = lockedIds.includes(member.id) || alwaysHasAccess(member);
        const checked = locked || selected.has(member.id);
        return (
          <label
            key={member.id}
            className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-[13px] hover:bg-muted/60"
          >
            <Checkbox
              checked={checked}
              disabled={locked}
              onCheckedChange={(value) => onToggle(member.id, value === true)}
            />
            <span className="min-w-0 flex-1 truncate">{member.fullName}</span>
            <span className="text-[11px] text-muted-foreground">
              {locked ? "Always has access" : (member.email ?? member.role)}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** Add or remove workspace access for an existing workspace. */
export function WorkspacePeopleDialog({
  open,
  onOpenChange,
  organizationId,
  workspaceId,
  workspaceName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationId: string | null;
  workspaceId: string;
  workspaceName: string;
}) {
  const membersQuery = useOrganizationMembers(organizationId, open);
  const members = useMemo(() => membersQuery.data?.rows ?? [], [membersQuery.data]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSelected(
      new Set(
        members
          .filter((m) => m.workspaces.some((w) => w.id === workspaceId))
          .map((m) => m.id),
      ),
    );
  }, [open, members, workspaceId]);

  const save = async () => {
    setSaving(true);
    try {
      const changed = members.filter((member) => {
        if (alwaysHasAccess(member)) return false;
        const had = member.workspaces.some((w) => w.id === workspaceId);
        return had !== selected.has(member.id);
      });
      for (const member of changed) {
        const ids = new Set(member.workspaces.map((w) => w.id));
        if (selected.has(member.id)) ids.add(workspaceId);
        else ids.delete(workspaceId);
        await setMemberWorkspaces(member.id, [...ids]);
      }
      await membersQuery.refetch();
      toast.success(changed.length ? "Workspace access updated" : "No changes to save");
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update workspace access");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="text-[15px]">People in {workspaceName}</DialogTitle>
          <DialogDescription>
            Choose who can open this workspace and see its projects, teams and time.
          </DialogDescription>
        </DialogHeader>
        <WorkspacePeopleList
          members={members}
          selected={selected}
          loading={membersQuery.isLoading}
          onToggle={(id, next) =>
            setSelected((prev) => {
              const copy = new Set(prev);
              if (next) copy.add(id);
              else copy.delete(id);
              return copy;
            })
          }
        />
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving || membersQuery.isLoading}>
            {saving ? <Loader2 className="animate-spin" /> : null}
            Save access
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
