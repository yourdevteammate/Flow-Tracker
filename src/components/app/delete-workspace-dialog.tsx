import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useOrganization } from "@/lib/auth/organization-context";
import { deleteWorkspace } from "@/lib/settings/api";

/**
 * Deletes a workspace after moving everything it holds into another workspace
 * of the same company. Nothing is lost — only the workspace itself goes away.
 */
export function DeleteWorkspaceDialog({
  open,
  onOpenChange,
  workspaceId,
  workspaceName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  workspaceName: string;
}) {
  const { workspaces, refresh, switchWorkspace } = useOrganization();
  const queryClient = useQueryClient();
  const others = useMemo(
    () => workspaces.filter((w) => w.id !== workspaceId),
    [workspaces, workspaceId],
  );
  const [target, setTarget] = useState<string>(others[0]?.id ?? "");
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setTarget(others[0]?.id ?? "");
      setConfirmText("");
    }
  }, [open, others]);

  const canDelete =
    others.length > 0 && !!target && confirmText.trim() === workspaceName.trim() && !busy;

  async function run() {
    setBusy(true);
    try {
      await deleteWorkspace(workspaceId, target);
      switchWorkspace(target);
      await refresh();
      await queryClient.invalidateQueries();
      toast.success(`${workspaceName} deleted. Everything moved across.`);
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete the workspace");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="text-[15px]">Delete {workspaceName}</DialogTitle>
          <DialogDescription>
            Everything in this workspace moves to the workspace you choose: projects and their
            tasks, clients, teams, tracked time and timesheets, planner entries, time off,
            expenses, invoices, tags, and people's access.
          </DialogDescription>
        </DialogHeader>

        {others.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            This is your only workspace, so it can't be deleted. Create another one first.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-[12px]">Move everything to</Label>
              <Select value={target} onValueChange={setTarget}>
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Choose a workspace" />
                </SelectTrigger>
                <SelectContent>
                  {others.map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[12px]">
                Type <span className="font-semibold">{workspaceName}</span> to confirm
              </Label>
              <Input
                className="h-9"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder={workspaceName}
              />
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={run} disabled={!canDelete}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            Delete workspace
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
