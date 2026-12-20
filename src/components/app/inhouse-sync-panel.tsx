import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Copy, RefreshCw, Send, Unplug } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog, EmptyState, Panel, StatusBadge } from "@/components/app/common";
import { disconnectConnection } from "@/lib/integrations/api";
import {
  fetchDeliveries, fetchInhouseConnection, fetchSyncedProjects, INHOUSE_KEYS, retryFailedDeliveries, type DeliveryRow,
} from "@/lib/inhouse-sync/api";
import { PUBLIC_SYNC_ENDPOINT, webhookUrlError } from "@/lib/inhouse-sync/contract";
import {
  connectInhouseSync, rotateInhouseSecret, sendInhouseTest, updateInhouseWebhookUrl,
} from "@/lib/inhouse-sync/inhouse-sync.functions";

const EVENT_LABEL: Record<string, string> = {
  "project.created": "Project created", "project.updated": "Project changed", "project.deleted": "Project deleted",
  "task.created": "Task created", "task.updated": "Task changed", "task.deleted": "Task deleted",
};
const STATUS_LABEL: Record<DeliveryRow["status"], string> = {
  pending: "Waiting", sending: "Sending", delivered: "Delivered", failed: "Failed", superseded: "Replaced",
};
const STATUS_TONE: Record<DeliveryRow["status"], "neutral" | "warning" | "success" | "danger"> = {
  pending: "warning", sending: "warning", delivered: "success", failed: "danger", superseded: "neutral",
};

async function copy(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} copied`);
  } catch {
    toast.error("Could not copy — select the text and copy it manually");
  }
}

/** Owner/admin screen for the two-way sync with the company's in-house platform. */
export function InhouseSyncPanel({ organizationId, workspaceId }: { organizationId: string; workspaceId: string }) {
  const queryClient = useQueryClient();
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["inhouse-sync"] });
  const connectionQuery = useQuery({ queryKey: INHOUSE_KEYS.connection(workspaceId), queryFn: () => fetchInhouseConnection(workspaceId) });
  const connection = connectionQuery.data ?? null;
  const connected = connection?.status === "connected";
  const connectionId = connected ? connection.id : null;

  const deliveries = useQuery({
    queryKey: INHOUSE_KEYS.deliveries(connectionId), queryFn: () => fetchDeliveries(connectionId!), enabled: !!connectionId,
  });
  const projects = useQuery({
    queryKey: INHOUSE_KEYS.projects(workspaceId), queryFn: () => fetchSyncedProjects(workspaceId), enabled: connected,
  });

  const [url, setUrl] = useState("");
  const savedUrl = connection?.webhookUrl ?? "";
  useEffect(() => setUrl(savedUrl), [savedUrl]);
  const [secret, setSecret] = useState<string | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const urlError = url.trim() ? webhookUrlError(url) : null;

  const connectFn = useServerFn(connectInhouseSync);
  const updateUrlFn = useServerFn(updateInhouseWebhookUrl);
  const rotateFn = useServerFn(rotateInhouseSecret);
  const testFn = useServerFn(sendInhouseTest);

  const connect = useMutation({
    mutationFn: () => connectFn({ data: { organizationId, workspaceId, webhookUrl: url.trim() } }),
    onSuccess: (result) => {
      setSecret(result.signingSecret);
      toast.success("In-house platform connected");
      refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const saveUrl = useMutation({
    mutationFn: () => updateUrlFn({ data: { connectionId: connectionId!, webhookUrl: url.trim() } }),
    onSuccess: () => { toast.success("Webhook address saved"); refresh(); },
    onError: (error: Error) => toast.error(error.message),
  });
  const rotate = useMutation({
    mutationFn: () => rotateFn({ data: { connectionId: connectionId! } }),
    onSuccess: (result) => { setSecret(result.signingSecret); setConfirmRotate(false); toast.success("New signing secret created"); },
    onError: (error: Error) => toast.error(error.message),
  });
  const test = useMutation({
    mutationFn: () => testFn({ data: { connectionId: connectionId! } }),
    onSuccess: (result) => {
      if (result.ok) toast.success(`Your platform received the test (answered ${result.status})`);
      else toast.error(result.error ?? "The test did not get through");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const retry = useMutation({
    mutationFn: () => retryFailedDeliveries(connectionId!),
    onSuccess: (count) => { toast.success(count ? `${count} change${count === 1 ? "" : "s"} queued again` : "Nothing to retry"); refresh(); },
    onError: (error: Error) => toast.error(error.message),
  });
  const disconnect = useMutation({
    mutationFn: () => disconnectConnection(connection!.id),
    onSuccess: () => { setConfirmDisconnect(false); setSecret(null); toast.success("In-house platform disconnected"); refresh(); },
    onError: (error: Error) => toast.error(error.message),
  });

  if (connectionQuery.isLoading) return null;
  const rows = deliveries.data ?? [];
  const failedCount = rows.filter((row) => row.status === "failed").length;

  return (
    <div className="space-y-3">
      <ConfirmDialog open={confirmDisconnect} onOpenChange={setConfirmDisconnect} title="Disconnect the in-house platform?"
        description="Changes stop flowing in both directions. Projects and tasks stay in Flow Tracker exactly as they are."
        destructive confirmLabel="Disconnect" pending={disconnect.isPending}
        onConfirm={() => { if (!disconnect.isPending) disconnect.mutate(); }} />
      <ConfirmDialog open={confirmRotate} onOpenChange={setConfirmRotate} title="Create a new signing secret?"
        description="The current secret stops working immediately. Your platform must switch to the new one to keep verifying messages."
        confirmLabel="Create new secret" pending={rotate.isPending}
        onConfirm={() => { if (!rotate.isPending) rotate.mutate(); }} />

      <Panel
        title="In-house platform sync"
        actions={<StatusBadge tone={connected ? "success" : "neutral"}>{connected ? "Connected" : "Not connected"}</StatusBadge>}
        bodyClassName="space-y-4 p-3"
      >
        <p className="text-[13px] text-muted-foreground">
          Keeps projects and tasks the same here and in your company&apos;s own platform. You choose which projects sync,
          in each project&apos;s Settings.
        </p>

        <div className="space-y-1.5">
          <Label htmlFor="inhouse-webhook-url" className="text-[12px]">Where Flow Tracker sends changes (your platform&apos;s webhook address)</Label>
          <div className="flex flex-wrap gap-2">
            <Input id="inhouse-webhook-url" className="h-8 min-w-0 flex-1 basis-64" value={url} maxLength={500}
              placeholder="https://your-app.com/api/webhooks/flowtracker"
              disabled={connect.isPending || saveUrl.isPending} onChange={(event) => setUrl(event.target.value)} />
            {connected ? (
              <Button size="sm" variant="outline" disabled={saveUrl.isPending || !!webhookUrlError(url) || url.trim() === savedUrl}
                onClick={() => saveUrl.mutate()}>Save address</Button>
            ) : (
              <Button size="sm" disabled={connect.isPending || !!webhookUrlError(url)} onClick={() => connect.mutate()}>
                {connect.isPending ? "Connecting…" : "Connect"}
              </Button>
            )}
          </div>
          {urlError ? <p className="text-[12px] text-destructive">{urlError}</p> : null}
        </div>

        {secret ? (
          <div className="space-y-1.5 rounded border border-border bg-muted/40 p-3">
            <Label className="text-[12px]">Signing secret — shown only once</Label>
            <div className="flex gap-2">
              <Input readOnly className="h-8 min-w-0 flex-1 font-mono text-[12px]" value={secret} onFocus={(event) => event.target.select()} />
              <Button size="sm" variant="outline" onClick={() => void copy(secret, "Signing secret")}><Copy className="mr-1.5 h-3.5 w-3.5" />Copy</Button>
            </div>
            <p className="text-[12px] text-muted-foreground">
              Give this to the team that runs your platform. It lets them check that a message really came from Flow Tracker.
              It cannot be shown again; create a new one if it is lost.
            </p>
          </div>
        ) : null}

        {connected ? (
          <>
            <div className="space-y-1.5">
              <Label className="text-[12px]">Where your platform sends its changes</Label>
              <div className="flex gap-2">
                <Input readOnly className="h-8 min-w-0 flex-1 font-mono text-[12px]" value={PUBLIC_SYNC_ENDPOINT} onFocus={(event) => event.target.select()} />
                <Button size="sm" variant="outline" onClick={() => void copy(PUBLIC_SYNC_ENDPOINT, "Address")}><Copy className="mr-1.5 h-3.5 w-3.5" />Copy</Button>
              </div>
              <p className="text-[12px] text-muted-foreground">
                Your platform signs in with a workspace API key. The workspace owner creates one under &quot;API keys&quot; at the top of this page.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={test.isPending} onClick={() => test.mutate()}>
                <Send className="mr-1.5 h-3.5 w-3.5" />{test.isPending ? "Sending…" : "Send a test message"}
              </Button>
              <Button size="sm" variant="outline" disabled={rotate.isPending} onClick={() => setConfirmRotate(true)}>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />New signing secret
              </Button>
              <Button size="sm" variant="outline" className="text-destructive" onClick={() => setConfirmDisconnect(true)}>
                <Unplug className="mr-1.5 h-3.5 w-3.5" />Disconnect
              </Button>
            </div>
          </>
        ) : null}
      </Panel>

      {connected ? (
        <Panel title={`Synced projects · ${projects.data?.length ?? 0}`} bodyClassName="p-3">
          {(projects.data ?? []).length === 0 ? (
            <p className="text-[13px] text-muted-foreground">
              No projects are synced yet. Open a project, go to Settings and turn on &quot;Keep this project in sync&quot;.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {(projects.data ?? []).map((project) => (
                <li key={project.id}>
                  <Link to="/projects/$id" params={{ id: project.id }}
                    className="inline-flex rounded border border-border px-2 py-1 text-[12px] hover:bg-muted">{project.name}</Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      ) : null}

      {connected ? (
        <Panel
          title="Recent changes sent"
          actions={failedCount > 0 ? (
            <Button size="sm" variant="outline" disabled={retry.isPending} onClick={() => retry.mutate()}>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />Retry failed
            </Button>
          ) : undefined}
          bodyClassName="p-0"
        >
          {rows.length === 0 ? (
            <EmptyState title="Nothing sent yet" description="Changes to synced projects and tasks appear here." />
          ) : (
            <ul className="divide-y divide-border">
              {rows.map((row) => (
                <li key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-[12px]">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{EVENT_LABEL[row.event] ?? row.event}</div>
                    <div className="truncate text-muted-foreground">
                      {new Date(row.createdAt).toLocaleString()}
                      {row.status !== "delivered" && row.lastError ? ` · ${row.lastError}` : ""}
                      {row.status === "pending" && row.attempts > 0 ? ` · tried ${row.attempts}×` : ""}
                    </div>
                  </div>
                  <StatusBadge tone={STATUS_TONE[row.status]}>{STATUS_LABEL[row.status]}</StatusBadge>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      ) : null}
    </div>
  );
}
