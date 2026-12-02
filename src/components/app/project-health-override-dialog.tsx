import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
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
import {
  HEALTH_LABEL,
  HEALTH_ORDER,
  clearProjectHealthOverride,
  isProjectHealth,
  setProjectHealthOverride,
  type ProjectHealth,
  type ProjectHealthRow,
} from "@/lib/projects/health";

export function ProjectHealthOverrideDialog({
  open,
  onOpenChange,
  projectId,
  current,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  projectId: string;
  current: ProjectHealthRow | undefined;
  onSaved: () => void;
}) {
  const [status, setStatus] = useState<ProjectHealth>(current?.health ?? "on_track");
  const [reason, setReason] = useState(current?.overrideReason ?? "");
  useEffect(() => {
    if (!open) return;
    setStatus(current?.health ?? "on_track");
    setReason(current?.overrideReason ?? "");
  }, [open, current?.health, current?.overrideReason]);

  const save = useMutation({
    mutationFn: () => setProjectHealthOverride(projectId, status, reason),
    onSuccess: () => {
      toast.success("Health override saved");
      onSaved();
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const clear = useMutation({
    mutationFn: () => clearProjectHealthOverride(projectId),
    onSuccess: () => {
      toast.success("Override removed; health is calculated again");
      onSaved();
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const trimmed = reason.trim();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Set project health</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          {current && !current.overridden ? (
            <p className="text-[12px] text-muted-foreground">
              Calculated: {HEALTH_LABEL[current.health]} — {current.reason}
            </p>
          ) : null}
          <div className="grid gap-1.5">
            <Label className="text-[12px]">Status</Label>
            <Select value={status} onValueChange={(v) => isProjectHealth(v) && setStatus(v)}>
              <SelectTrigger className="h-8 text-[12px]" aria-label="Health status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HEALTH_ORDER.filter((h) => h !== "no_due_date").map((h) => (
                  <SelectItem key={h} value={h}>
                    {HEALTH_LABEL[h]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="health-reason" className="text-[12px]">
              Reason
            </Label>
            <Textarea
              id="health-reason"
              value={reason}
              maxLength={200}
              rows={2}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Client moved the launch; new date agreed"
            />
            <span className="text-[11px] text-muted-foreground">{trimmed.length}/200</span>
          </div>
        </div>
        <DialogFooter className="gap-2">
          {current?.overridden ? (
            <Button
              variant="outline"
              size="sm"
              disabled={clear.isPending}
              onClick={() => clear.mutate()}
            >
              Remove override
            </Button>
          ) : null}
          <Button
            size="sm"
            disabled={!trimmed || save.isPending}
            onClick={() => save.mutate()}
          >
            Save override
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
