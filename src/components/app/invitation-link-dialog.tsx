import { Check, Copy, Link2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { invitationUrl } from "@/lib/app-url";
import type { IssuedInvitation } from "@/lib/members/api";

/**
 * One-time invitation link popup. Shown immediately after an invitation is
 * created (or re-issued). The raw token exists only in memory here — it is
 * never persisted and never written to the console. Closing clears it.
 */
export function InvitationLinkDialog({
  invitation,
  onClose,
  emailSent,
}: {
  invitation: IssuedInvitation | null;
  onClose: () => void;
  /** Reserved for when email delivery is configured — shows an "email sent" note. */
  emailSent?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const url = invitation ? invitationUrl(invitation.token) : "";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const input = document.createElement("textarea");
      input.value = url;
      input.style.position = "fixed";
      input.style.opacity = "0";
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      input.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Dialog
      open={invitation !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="sm:max-w-[480px]"
        // The link is shown only once — never let an outside click discard it.
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="text-[15px]">Invitation created</DialogTitle>
        </DialogHeader>

        {invitation ? (
          <div className="space-y-3">
            <div className="rounded-md border border-warning/30 bg-warning-soft/40 p-3">
              <div className="flex items-center gap-1.5 text-[12px] font-medium">
                <Link2 className="h-3.5 w-3.5" /> Invitation link for {invitation.email}
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {emailSent
                  ? "An email with this link is on its way. You can also share it directly."
                  : "Email delivery isn't set up yet, so copy this link and send it to them directly."}{" "}
                The link works for 7 days and stops working if you create a new one.
              </p>
              <div className="mt-2 flex gap-2">
                <Input readOnly value={url} className="h-8 font-mono text-[11px]" />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 shrink-0"
                  onClick={() => void copy()}
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy link"}
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button size="sm" className="h-8" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
