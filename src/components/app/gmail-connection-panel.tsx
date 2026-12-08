import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Panel, StatusBadge } from "@/components/app/common";
import { completeGmailConnection, disconnectGmail, getGmailStatus, startGmailConnect } from "@/lib/gmail/gmail.functions";

export const GMAIL_STATUS_KEY = ["gmail-status"] as const;

function waitForOAuthCompletion(popup: Window) {
  return new Promise<string | null>((resolve, reject) => {
    let poll: number | undefined;
    const cleanup = () => {
      window.removeEventListener("message", onMessage);
      if (poll !== undefined) window.clearInterval(poll);
    };
    const onMessage = (event: MessageEvent) => {
      const type = event.data?.type;
      if (
        event.origin !== window.location.origin ||
        event.source !== popup ||
        event.data?.connectorId !== "google_mail" ||
        (type !== "appUserConnectorOAuthComplete" && type !== "appUserConnectorOAuthFailed")
      ) return;
      cleanup();
      if (type === "appUserConnectorOAuthComplete") {
        resolve(typeof event.data?.code === "string" ? event.data.code : null);
        return;
      }
      popup.close();
      reject(new Error("Gmail connection failed."));
    };
    window.addEventListener("message", onMessage);
    poll = window.setInterval(() => {
      if (!popup.closed) return;
      cleanup();
      reject(new Error("The Gmail window closed before finishing."));
    }, 500);
  });
}

/** Lets each person connect their own Gmail so client emails on their projects can be read. */
export function GmailConnectionPanel() {
  const queryClient = useQueryClient();
  const status = useServerFn(getGmailStatus);
  const start = useServerFn(startGmailConnect);
  const complete = useServerFn(completeGmailConnection);
  const disconnect = useServerFn(disconnectGmail);
  const query = useQuery({ queryKey: GMAIL_STATUS_KEY, queryFn: () => status() });

  const connect = useMutation({
    mutationFn: async () => {
      const popup = window.open("", "lovable-oauth", "width=600,height=720");
      if (!popup) throw new Error("Popup blocked. Allow popups and try again.");
      let code: string | null;
      try {
        const { authorizationUrl } = await start();
        const completion = waitForOAuthCompletion(popup);
        popup.location.href = authorizationUrl;
        code = await completion;
      } catch (error) {
        popup.close();
        throw error;
      }
      if (code) await complete({ data: { code } });
    },
    onSuccess: () => {
      const wasConnected = query.data?.connected;
      void queryClient.invalidateQueries({ queryKey: GMAIL_STATUS_KEY });
      toast.success(wasConnected ? "Reconnected to Gmail" : "Gmail connected");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () => disconnect(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: GMAIL_STATUS_KEY });
      toast.success("Gmail disconnected");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const s = query.data;
  return (
    <Panel title="Connected email" bodyClassName="space-y-2 p-3">
      <p className="text-[12px] text-muted-foreground">
        Connect your Gmail so Flowtracker can pick up client requests on projects you own. Only emails from each
        project's client addresses are read.
      </p>
      {query.isLoading ? <p className="text-[12px] text-muted-foreground">Checking…</p> : null}
      {s && !s.configured ? <p className="text-[12px] text-muted-foreground">Gmail connection is not set up for this app yet.</p> : null}
      {s?.configured ? (
        <div className="flex flex-wrap items-center gap-2">
          <Mail className="h-4 w-4 text-muted-foreground" />
          {s.connected && !s.reconnectRequired ? (
            <>
              <span className="text-[13px]">{s.accountEmail ?? "Gmail account"}</span>
              <StatusBadge tone="success">Connected</StatusBadge>
              <Button size="sm" variant="outline" className="h-7" disabled={remove.isPending} onClick={() => remove.mutate()}>
                Disconnect
              </Button>
            </>
          ) : (
            <>
              {s.reconnectRequired ? <span className="text-[12px] text-muted-foreground">Your Gmail access needs to be renewed.</span> : null}
              <Button size="sm" className="h-7" disabled={connect.isPending} onClick={() => connect.mutate()}>
                {connect.isPending ? "Connecting…" : s.reconnectRequired ? "Reconnect Gmail" : "Connect Gmail"}
              </Button>
            </>
          )}
        </div>
      ) : null}
    </Panel>
  );
}
