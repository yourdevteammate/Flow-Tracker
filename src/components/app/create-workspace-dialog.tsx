import { useEffect, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import { useIdentity } from "@/components/app/workspace";
import { setMemberWorkspaces } from "@/lib/members/api";
import {
  WorkspacePeopleList,
  alwaysHasAccess,
  useOrganizationMembers,
} from "@/components/app/workspace-people";

const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "PKR", "INR", "AED"];
const TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Dubai",
  "Asia/Karachi",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Australia/Sydney",
];

export function CreateWorkspaceDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { activeOrganization, activeWorkspace, createWorkspace } = useOrganization();
  const identity = useIdentity();
  const membersQuery = useOrganizationMembers(activeOrganization?.id ?? null, open);
  const members = membersQuery.data?.rows ?? [];
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [currency, setCurrency] = useState("USD");
  const [weekStart, setWeekStart] = useState("1");
  const [people, setPeople] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setDescription("");
    setPeople(new Set());
    setTimezone(activeWorkspace?.timezone || activeOrganization?.default_timezone || "UTC");
    setCurrency(activeWorkspace?.currency || activeOrganization?.default_currency || "USD");
    setWeekStart(String(activeWorkspace?.week_start ?? 1));
  }, [open, activeOrganization, activeWorkspace]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2) {
      toast.error("Workspace name must be at least 2 characters");
      return;
    }

    setBusy(true);
    try {
      const workspace = await createWorkspace({
        name,
        description,
        timezone,
        currency,
        weekStart: Number(weekStart),
      });

      // Grant the chosen people access, keeping the workspaces they already had.
      const chosen = members.filter(
        (member) =>
          people.has(member.id) && member.id !== identity.membershipId && !alwaysHasAccess(member),
      );
      let failed = 0;
      for (const member of chosen) {
        const ids = new Set(member.workspaces.map((w) => w.id));
        ids.add(workspace.id);
        try {
          await setMemberWorkspaces(member.id, [...ids]);
        } catch {
          failed += 1;
        }
      }
      if (failed) {
        toast.error(`${workspace.name} created, but ${failed} person could not be added.`);
      } else {
        toast.success(
          chosen.length
            ? `${workspace.name} created with ${chosen.length + 1} people`
            : `${workspace.name} created`,
        );
      }
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the workspace");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="text-[15px]">Add workspace</DialogTitle>
          <DialogDescription>
            Create another workspace in {activeOrganization?.name ?? "this organization"}.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="workspace-name" className="text-[12px]">Workspace name</Label>
            <Input
              id="workspace-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Product team"
              maxLength={120}
              autoFocus
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="workspace-description" className="text-[12px]">Description</Label>
            <Input
              id="workspace-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Optional"
              maxLength={500}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-[12px]">Timezone</Label>
              <Select value={timezone} onValueChange={setTimezone}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Array.from(new Set([timezone, ...TIMEZONES])).map((value) => (
                    <SelectItem key={value} value={value}>{value}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12px]">Currency</Label>
              <Select value={currency} onValueChange={setCurrency}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Array.from(new Set([currency, ...CURRENCIES])).map((value) => (
                    <SelectItem key={value} value={value}>{value}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[12px]">People in this workspace</Label>
            <WorkspacePeopleList
              members={members}
              selected={people}
              loading={membersQuery.isLoading}
              lockedIds={identity.membershipId ? [identity.membershipId] : []}
              onToggle={(id, next) =>
                setPeople((prev) => {
                  const copy = new Set(prev);
                  if (next) copy.add(id);
                  else copy.delete(id);
                  return copy;
                })
              }
            />
            <p className="text-[11px] text-muted-foreground">
              Only these people will see this workspace's projects, teams and time. You can change
              this later in Settings → Workspaces.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[12px]">Week starts on</Label>
            <Select value={weekStart} onValueChange={setWeekStart}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="1">Monday</SelectItem>
                <SelectItem value="0">Sunday</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : null}
              Create workspace
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}