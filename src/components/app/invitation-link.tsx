import { useState } from "react";
import { Check, Copy, Link2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { invitationUrl } from "@/lib/app-url";

/**
 * One-time invitation link. The raw token exists only in memory here — it is
 * never persisted, and never written to the console.
 */
export function InvitationLink({ token, email }: { token: string; email: string }) {
  const [copied, setCopied] = useState(false);
  const url = invitationUrl(token);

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
    <div className="rounded-md border border-warning/30 bg-warning-soft/40 p-3">
      <div className="flex items-center gap-1.5 text-[12px] font-medium">
        <Link2 className="h-3.5 w-3.5" /> Invitation link for {email}
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">
        Email delivery isn't set up yet, so share this link with them directly. It is shown once and
        stops working after 7 days or if you resend it.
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
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}
